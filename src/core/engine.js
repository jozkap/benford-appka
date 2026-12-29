// BF.createEngine: ten istý engine vo Workeri aj v hlavnom vlákne (U-7).
// API: docs/SPEC.md, časť 6. Drží načítané súbory a datasety; von vracia len malé, prenositeľné objekty.
// Volá ho session.js, návrhy ho priamo nepoužívajú. Volania sa nesmú prekrývať, stráži to session.
//
//   await open({id, kind, name, bytes | text})   Source; kind je 'file' alebo 'paste'
//   await select(sourceId, patch)                Source; pri chybe platí pôvodný výber
//   commit(sourceId, datasetId)                  Dataset
//   rows(datasetId, {testId, digit, offset})     {total, offset, items}
//   release(id)                                  uvoľní dataset alebo zdroj
//
// Obsah súboru zostáva v pamäti, kým je zdroj v importe alebo má aspoň jeden dataset.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const PREVIEW_ROWS = 8;
  const ROW_COLUMNS = 8;
  const PAGE = 50;
  const MIN_TO_PREFER = 3;
  const MAX_TEXT = 1000;     // dlhší text by zahltil stránku; číslice sa vždy berú z celého
  const EMPTY = Object.freeze({ t: '', v: '' });

  const clip = (text) => (text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text);
  // Bunka na zobrazenie: číslo z XLSX ako Number, aby ho BF.fmt.cell zapísalo podľa jazyka, ostatné ako text.
  const shown = (cell) => (cell.t === 'n' ? Number(cell.v) : clip(cell.v));
  const isFilled = (cell) => cell !== undefined && cell.t !== '' && cell.v.trim() !== '';

  // 0 -> A, 26 -> AA
  function columnLetter(index) {
    let letters = '';
    for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
    return letters;
  }

  // ---- čítanie súboru ----

  const startsWith = (bytes, ...signature) => signature.every((b, i) => bytes[i] === b);
  // ZIP sa pozná podľa štyroch bajtov: na „PK“ môže začínať aj CSV.
  const isWorkbook = (bytes) => startsWith(bytes, 0x50, 0x4b, 3, 4) || startsWith(bytes, 0x50, 0x4b, 5, 6)
    || startsWith(bytes, 0xd0, 0xcf, 0x11, 0xe0);

  // Obrázok, PDF či webová stránka by sa inak ponúkli ako stĺpec nezmyselného textu.
  const isForeign = (text) => text.slice(0, 4096).includes('\0')
    || /^\s*(?:%PDF-|\{\\rtf|<(?:\?xml|!doctype|html|table|svg)\b)/i.test(text.slice(0, 200));

  async function readInput({ kind, name, bytes, text }) {
    if (kind === 'paste') {
      if (text.trim() === '') throw new BF.Err('empty_paste');
      return { kind, text, encoding: null };
    }
    if (bytes.length === 0) throw new BF.Err('empty_file');
    if (isWorkbook(bytes)) return { kind: 'xlsx', encoding: null, book: await BF.xlsx.open(bytes) };
    const decoded = BF.table.decode(bytes);
    if (isForeign(decoded.text)) throw new BF.Err('type_unsupported');
    if (decoded.text.trim() === '') throw new BF.Err('empty_file');
    return { kind: /\.csv$/i.test(name) ? 'csv' : 'txt', ...decoded };
  }

  // ---- tabuľka ----

  // Koniec dát: poradie za posledným neprázdnym riadkom.
  function dataEnd(rows) {
    let end = rows.length;
    while (end > 0 && !rows[end - 1].some(isFilled)) end--;
    return end;
  }

  // Neprázdne stĺpce s počtom čísel. Prechádza sa po riadkoch, lebo jeden široký riadok
  // v dlhom hárku by pri prechode po stĺpcoch znamenal miliardy krokov.
  function describeColumns(rows, start, end, labels, delimiter) {
    const stats = [];
    const stat = (c) => (stats[c] ||= { filled: 0, numbers: 0, texts: [] });
    labels.forEach((cell, c) => { if (isFilled(cell)) stat(c); });
    for (let r = start; r < end; r++) {
      const row = rows[r];
      for (let c = 0; c < row.length; c++) {
        const cell = row[c];
        if (!isFilled(cell)) continue;
        const s = stat(c);
        s.filled++;
        // Celé číslo bez oddeľovačov je číslom v oboch formátoch a na výber formátu nemá vplyv.
        if (cell.t === 's' && !/^[1-9]\d*$/.test(cell.v)) s.texts.push(cell.v);
        else if (cell.t === 's' || (cell.t === 'n' && Number(cell.v) !== 0)) s.numbers++;
      }
    }
    const columns = [];
    stats.forEach((s, index) => {
      const format = BF.numbers.detectFormat(s.texts, delimiter);
      columns.push({
        index,
        letter: columnLetter(index),
        label: labels[index] ? clip(labels[index].v.replace(/\s+/g, ' ').trim()) : '',
        numericCount: s.numbers + s.texts.filter((text) => BF.numbers.parse(text, format.used).ok).length,
        nonEmptyCount: s.filled,
        format,
      });
    });
    return columns;
  }

  // Bunky vybraného stĺpca bez hlavičky.
  function selectedCells({ rows, start, end, column }) {
    const cells = [];
    if (column) for (let r = start; r < end; r++) cells.push(rows[r][column.index] || EMPTY);
    return cells;
  }

  // Predvoľba: stĺpec s najviac číslami okrem poradových čísel a letopočtov (ID, rok). Taký stĺpec sa preskočí,
  // len ak má iný aspoň polovicu jeho čísel a aspoň tri; z menej sa nedá usúdiť, čím je. Skúša sa od najplnšieho a končí pri prvom vhodnom.
  function defaultColumn({ rows, start, end, columns }) {
    const byCount = [...columns].sort((a, b) => b.numericCount - a.numericCount);
    const fullest = byCount[0] || null;
    if (!fullest || fullest.numericCount === 0) return fullest;
    const candidates = byCount.filter((c) => c === fullest
      || (c.numericCount >= MIN_TO_PREFER && c.numericCount * 2 >= fullest.numericCount));
    if (candidates.length === 1) return fullest;
    return candidates.find((column) =>
      !BF.analyze.isOrdinal(selectedCells({ rows, start, end, column }), column.format.used)) || fullest;
  }

  const isOffset = (x) => Number.isSafeInteger(x) && x >= 0;

  // Riadky pre zvolený hárok a oddeľovač; ak sa nezmenili, použijú sa tie doterajšie.
  async function readTable(source, { sheet, delimiter }) {
    const old = source.view;
    if (source.book) {
      const visible = source.book.sheets.findIndex((s) => !s.hidden);
      const wanted = sheet ?? (old ? old.sheet : Math.max(0, visible));
      if (old && old.sheet === wanted) return old;
      return { sheet: wanted, rows: await source.book.readSheet(wanted), delimiter: null, transposed: false };
    }
    if (sheet) throw new RangeError(`Hárok ${sheet} neexistuje`);
    if (old && (delimiter === undefined || delimiter === old.delimiter)) return old;
    return { sheet: 0, ...BF.table.parse(source.text, delimiter ?? 'auto') };
  }

  // Zmena hárka alebo oddeľovača zruší výber hlavičky, stĺpca aj formátu, zmena stĺpca výber formátu.
  async function createView(source, patch) {
    const table = await readTable(source, patch);
    const same = table === source.view ? table : null;
    const { rows, sheet, delimiter, transposed } = table;
    const end = same ? same.end : dataEnd(rows);

    const header = patch.header ?? (same ? same.header : BF.table.detectHeader(rows));
    let { start, columns } = table;
    if (!same || header !== same.header) {
      const first = BF.table.headerRow(rows);
      start = header && first !== -1 ? first + 1 : 0;
      columns = describeColumns(rows, start, end, header && first !== -1 ? rows[first] : [], delimiter);
    }

    let column;
    if (patch.column !== undefined) {
      column = columns.find((c) => c.index === patch.column);
      if (!column) throw new RangeError(`Stĺpec ${patch.column} neexistuje`);
    } else if (same && same.column) {
      column = columns.find((c) => c.index === same.column.index);
    }
    column ||= defaultColumn({ rows, start, end, columns });

    const sameColumn = same && same.column && column && same.column.index === column.index;
    const chosen = patch.numberFormat ?? (sameColumn ? same.chosenFormat : null);
    if (![null, 'comma', 'dot'].includes(chosen)) throw new RangeError(`Neznámy formát čísla: ${chosen}`);
    return {
      sheet, rows, delimiter, transposed, header, start, end, columns, column,
      chosenFormat: chosen,
      numberFormat: chosen || (column ? column.format.used : 'comma'),
    };
  }

  // ---- výstup ----

  function preview({ rows, start, end, columns, column, numberFormat }) {
    const out = [];
    for (let r = 0; r < end && out.length < PREVIEW_ROWS; r++) {
      if (!rows[r].some(isFilled)) continue;
      const read = column && r >= start ? BF.analyze.readCell(rows[r][column.index], numberFormat) : null;
      const value = read && read.ok
        ? read.sign * Number(`${read.sig[0]}.${read.sig.slice(1) || 0}e${read.exp10}`) : null;
      out.push({
        row: r + 1,
        cells: columns.map(({ index }) => shown(rows[r][index] || EMPTY)),
        value: Number.isFinite(value) ? value : null,
        reason: read && !read.ok ? read.reason : null,
      });
    }
    return out;
  }

  function describe(source) {
    const view = source.view;
    const cells = selectedCells(view);
    let used = 0;
    let withoutValue = false;
    for (const cell of cells) {
      if (BF.analyze.readCell(cell, view.numberFormat).ok) used++;
      else if (cell.t === 'f') withoutValue = true;
    }
    const ambiguous = view.column ? view.column.format.ambiguous : false;
    const warnings = [];
    if (ambiguous) warnings.push({ code: 'ambiguous_number_format', params: {} });
    if (withoutValue) warnings.push({ code: 'formulas_without_values', params: {} });
    return {
      id: source.id,
      name: source.name,
      kind: source.kind,
      encoding: source.encoding,
      delimiter: view.delimiter,
      sheets: source.book ? source.book.sheets.map((s) => ({ ...s })) : [{ name: '', hidden: false }],
      selection: {
        sheet: view.sheet,
        column: view.column ? view.column.index : null,
        header: view.header,
        delimiter: view.delimiter,
        numberFormat: view.numberFormat,
      },
      columns: view.columns.map(({ format, ...column }) => column),
      preview: preview(view),
      numberFormat: { used: view.numberFormat, ambiguous },
      counts: { total: cells.length, used, excluded: cells.length - used },
      transposed: view.transposed,
      warnings,
      error: used === 0 ? { code: noNumbers(view.columns, source.book ? source.book.sheets.length : 1), params: {} } : null,
    };
  }

  // Iný stĺpec má zmysel odporučiť, len keď v niektorom čísla sú.
  function noNumbers(columns, sheets) {
    if (columns.some((c) => c.numericCount > 0)) return 'no_numbers';
    return sheets > 1 ? 'no_numbers_sheet' : 'no_numbers_file';
  }

  BF.createEngine = function createEngine() {
    const sources = new Map();     // id -> {id, name, kind, encoding, text | book, view, pending, datasets}
    const datasets = new Map();    // id -> {source, rows, start, column, others, index}

    function find(map, id) {
      const item = map.get(id);
      if (!item) throw new RangeError(`Engine nepozná ${id}`);
      return item;
    }

    function dropIfUnused(source) {
      if (!source.pending && source.datasets === 0) sources.delete(source.id);
    }

    return {
      async open(input) {
        const source = { id: input.id, name: input.name, ...await readInput(input), pending: true, datasets: 0 };
        source.view = await createView(source, {});
        sources.set(source.id, source);
        return describe(source);
      },

      async select(sourceId, patch = {}) {
        const source = find(sources, sourceId);
        source.view = await createView(source, patch);
        source.pending = true;
        return describe(source);
      },

      commit(sourceId, datasetId) {
        const source = find(sources, sourceId);
        const { rows, start, columns, column, sheet, numberFormat, delimiter } = source.view;
        const cells = selectedCells(source.view);
        const { index, ...result } = BF.analyze(cells, { firstRow: start + 1, numberFormat, delimiter });
        if (result.counts.used === 0) throw new BF.Err('no_numbers');
        for (const group of result.excluded) for (const example of group.examples) example.raw = clip(example.raw);

        const others = columns.filter((c) => c !== column).slice(0, ROW_COLUMNS);
        datasets.set(datasetId, { source, rows, start, column: column.index, others: others.map((c) => c.index), index });
        source.datasets++;
        source.pending = false;
        return {
          id: datasetId,
          sourceId,
          name: source.name,
          sheetName: source.book ? source.book.sheets[sheet].name : '',
          columnLabel: column.label,
          columnLetter: column.letter,
          sampleId: null,
          columns: others.map((c) => c.label || c.letter),
          ...result,
        };
      },

      rows(datasetId, { testId, digit, offset = 0 }) {
        const { rows, start, column, others, index } = find(datasets, datasetId);
        const matches = BF.analyze.digitMatcher(index, testId, digit);
        if (!isOffset(offset)) throw new RangeError(`Neplatné poradie riadka: ${offset}`);
        const found = [];
        for (let i = 0; i < index.first.length; i++) if (matches(i)) found.push(start + i);
        const total = found.length;
        const from = offset < total ? offset : Math.max(0, Math.ceil(total / PAGE) - 1) * PAGE;
        return {
          total,
          offset: from,
          items: found.slice(from, from + PAGE).map((r) => ({
            row: r + 1,
            raw: shown(rows[r][column]),
            cells: others.map((c) => shown(rows[r][c] || EMPTY)),
          })),
        };
      },

      // Neznáme id sa ignoruje, uvoľniť sa dá aj dvakrát.
      release(id) {
        const dataset = datasets.get(id);
        if (dataset) {
          datasets.delete(id);
          dataset.source.datasets--;
          dropIfUnused(dataset.source);
        }
        const source = sources.get(id);
        if (source) {
          source.pending = false;
          dropIfUnused(source);
        }
      },

      // Pre testy: koľko súborov a datasetov je v pamäti.
      size: () => ({ sources: sources.size, datasets: datasets.size }),
    };
  };
})();
