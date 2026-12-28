// Kódovanie, oddeľovač a rozdelenie textových tabuliek (U-3).
// API: docs/SPEC.md, časť 6. Čo je číslo, rozhoduje výhradne BF.numbers.parse.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const DELIMITERS = ['\t', ';', '|', ',']; // poradie skúšania
  const SAMPLE_ROWS = 50;
  const STABLE_SHARE = 0.9;
  const MIN_TRANSPOSED = 3;
  const MAX_CELLS = 5000000; // rovnaký strop ako hárok XLSX
  const YEAR_MIN = 1800, YEAR_MAX = 2100;

  const EMPTY = Object.freeze({ t: '', v: '' });
  const LF = 10, CR = 13, SPACE = 32, QUOTE = 34;

  // ---- Kódovanie ----

  function decode(bytes) {
    const as = (encoding) => ({ text: new TextDecoder(encoding).decode(bytes), encoding }); // BOM odstráni TextDecoder
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return as('utf-8');
    if (bytes[0] === 0xff && bytes[1] === 0xfe) return as('utf-16le');
    if (bytes[0] === 0xfe && bytes[1] === 0xff) return as('utf-16be');
    try {
      return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes), encoding: 'utf-8' };
    } catch {
      return as('windows-1250');
    }
  }

  // ---- Čísla ----

  // Celý text je jedno číslo v danom formáte; nula je tiež číslo.
  function isNumberIn(raw, format) {
    const r = BF.numbers.parse(raw, format);
    return r.ok || r.reason === 'zero';
  }

  // Číslo v ktoromkoľvek z oboch formátov.
  const isNumber = (raw) => isNumberIn(raw, 'comma') || isNumberIn(raw, 'dot');

  const isNumericCell = (cell) => cell.t === 'n' || (cell.t === 's' && isNumber(cell.v));

  // ---- Rozdelenie na bunky ----

  // Stráži strop počas čítania, skôr než sa zaplní pamäť. Aj prázdny riadok sa ráta ako jedna bunka.
  function cellCounter() {
    let count = 0;
    return () => {
      if (++count > MAX_CELLS) throw new BF.Err('sheet_too_large');
    };
  }

  const toCell = (v) => (v.trim() === '' ? EMPTY : { t: 's', v });

  // Bunka v úvodzovkách od pozície `open`; vráti jej text a pozíciu za ňou.
  // Ak úvodzovka nemá pár alebo za ňou nestojí koniec bunky, je to obyčajný znak a výsledok je null:
  // jedna zatúlaná úvodzovka tak nezhltne zvyšok súboru.
  function readQuoted(text, open, delimiterCode) {
    let close = text.indexOf('"', open + 1);
    let escaped = false;
    while (close !== -1 && text.charCodeAt(close + 1) === QUOTE) {
      escaped = true;
      close = text.indexOf('"', close + 2);
    }
    if (close === -1) return null;
    let end = close + 1;
    while (text.charCodeAt(end) === SPACE) end++;
    const next = text.charCodeAt(end); // za koncom textu NaN
    if (end < text.length && next !== delimiterCode && next !== LF && next !== CR) return null;
    const value = text.slice(open + 1, close);
    return { value: escaped ? value.replaceAll('""', '"') : value, end };
  }

  // `delimiter` je jeden znak alebo '' (riadok je jedna bunka). Prázdny riadok je [].
  // Skončí po `maxRows` neprázdnych riadkoch.
  function split(text, delimiter, maxRows = Infinity) {
    const delimiterCode = delimiter ? delimiter.charCodeAt(0) : -1;
    const length = text.length;
    const rows = [];
    const row = []; // spoločný zásobník; slice() nižšie dá pole presnej veľkosti a šetrí pamäť
    const count = cellCounter();
    let filled = 0;
    let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    while (i < length && filled < maxRows) {
      row.length = 0;
      for (;;) {
        count();
        let start = i;
        while (text.charCodeAt(start) === SPACE) start++;
        const quoted = text.charCodeAt(start) === QUOTE ? readQuoted(text, start, delimiterCode) : null;
        if (quoted) {
          row.push(toCell(quoted.value));
          i = quoted.end;
        } else {
          let end = start;
          for (; end < length; end++) {
            const c = text.charCodeAt(end);
            if (c === delimiterCode || c === LF || c === CR) break;
          }
          row.push(toCell(text.slice(i, end)));
          i = end;
        }
        if (i >= length || text.charCodeAt(i) !== delimiterCode) break;
        i++;
      }
      if (text.charCodeAt(i) === CR && text.charCodeAt(i + 1) === LF) i++;
      i++;
      if (row.length === 1 && row[0] === EMPTY) row.length = 0;
      else filled++;
      rows.push(row.slice());
    }
    return rows;
  }

  // Delí sa len obyčajnou medzerou a tabulátorom; pevná medzera vnútri čísla (1 234) zostáva.
  function* words(line) {
    for (const match of line.matchAll(/[^ \t]+/g)) yield match[0];
  }

  function splitBySpaces(rows) {
    const count = cellCounter();
    return rows.map((row) => {
      if (!row.length) {
        count();
        return row;
      }
      const cells = [];
      for (const word of words(row[0].v)) {
        count();
        cells.push(toCell(word));
      }
      return cells;
    });
  }

  // ---- Rozpoznanie oddeľovača ----

  const isNumberList = (line) => {
    const count = cellCounter();
    let parts = 0;
    for (const word of words(line)) {
      if (!isNumber(word)) return false;
      count();
      parts++;
    }
    return parts > 1;
  };

  // Čiarka patrí do čísla, ak je v každom riadku s čiarkou jediné číslo (12,5 alebo 1,234.56)
  // alebo čísla oddelené medzerami (12,5 13,7). `100,200,300` sú tri stĺpce.
  function commaBelongsToNumbers(lines) {
    return lines.filter((line) => line.includes(',')).every((line) =>
      isNumberIn(line, 'comma') || (line.includes('.') && isNumberIn(line, 'dot')) || isNumberList(line));
  }

  function isStable(rows) {
    const byWidth = new Map();
    for (const row of rows) if (row.length > 1) byWidth.set(row.length, (byWidth.get(row.length) || 0) + 1);
    return Math.max(0, ...byWidth.values()) >= STABLE_SHARE * rows.length;
  }

  // Rozhoduje sa za celý súbor: `1 234` môže byť jedno číslo aj dvojica a riadky sa nesmú čítať rôzne.
  function isSpaceSeparated(lines) {
    if (lines.length === 1) return isNumberList(lines[0]);
    const numeric = (line) => isNumber(line) || isNumberList(line);
    const body = numeric(lines[0]) ? lines : lines.slice(1);
    let lists = 0, grouped = 0, other = 0;
    for (const line of body) {
      if (isNumber(line)) {
        if (isNumberList(line)) grouped++;
      } else if (isNumberList(line)) lists++;
      else other++;
    }
    return lists > 0 && lists >= grouped && body.length - other >= STABLE_SHARE * body.length;
  }

  function detectDelimiter(text) {
    const lines = split(text, '', SAMPLE_ROWS).filter((row) => row.length).map((row) => row[0].v);
    if (!lines.length) return 'none';
    for (const delimiter of DELIMITERS) {
      if (delimiter === ',' && commaBelongsToNumbers(lines)) continue;
      if (isStable(split(text, delimiter, SAMPLE_ROWS).filter((row) => row.length))) return delimiter;
    }
    return isSpaceSeparated(lines) ? 'space' : 'none';
  }

  // ---- Verejné funkcie ----

  // delimiter: 'auto' | '\t' | ';' | '|' | ',' | 'space' | 'none'.
  // Opakované volanie s vráteným oddeľovačom dá ten istý výsledok.
  function parse(text, delimiter = 'auto') {
    const used = delimiter === 'auto' ? detectDelimiter(text) : delimiter;
    let rows;
    if (used === 'none') rows = split(text, '');
    else if (used === 'space') rows = splitBySpaces(split(text, ''));
    else if (DELIMITERS.includes(used)) rows = split(text, used);
    else throw new TypeError(`Neznámy oddeľovač: ${delimiter}`);

    const filled = rows.filter((row) => row.some((cell) => cell.t !== ''));
    const transposed = filled.length === 1 && filled[0].filter(isNumericCell).length >= MIN_TRANSPOSED;
    if (transposed) rows = filled[0].map((cell) => [cell]);
    return { rows, delimiter: used, transposed };
  }

  const isYear = (cell) => {
    const v = cell.v.trim();
    return /^\d{4}$/.test(v) && Number(v) >= YEAR_MIN && Number(v) <= YEAR_MAX;
  };

  // V hlavičke smie byť popri texte aj rok (Krajina;2022;2023), ak stĺpec pod ním roky prevažne neobsahuje.
  // Inak ide o dátový riadok (Slovensko;2022;5400).
  function detectHeader(rows) {
    const first = rows.findIndex((row) => row.some((cell) => cell && cell.t !== ''));
    if (first === -1) return false;
    const yearColumns = [];
    let hasText = false;
    for (const [column, cell] of rows[first].entries()) {
      if (!cell || cell.t === '') continue;
      if (!isNumericCell(cell)) hasText = hasText || cell.t === 's';
      else if (isYear(cell)) yearColumns.push(column);
      else return false;
    }
    if (!hasText) return false;

    const hasNumber = (row) => row.some((cell) => cell && isNumericCell(cell));
    let i = first + 1;
    while (i < rows.length && !hasNumber(rows[i])) i++;
    if (i === rows.length) return false;

    return yearColumns.every((column) => {
      let filled = 0, years = 0;
      for (let r = first + 1; r < rows.length; r++) {
        const cell = rows[r][column];
        if (!cell || cell.t === '') continue;
        filled++;
        if (isYear(cell)) years++;
      }
      return filled === 0 || years * 2 < filled;
    });
  }

  BF.table = { decode, parse, detectHeader };
})();
