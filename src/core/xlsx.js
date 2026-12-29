// Čítač XLSX (U-4). Bez DOM a bez DOMParser, beží vo Workeri aj v Node.
// API: docs/SPEC.md, časť 6.
//
// Obsah Cell.v:
//   s  text bunky                 n  číslo na 15 platných číslic (Excel ukladá napísané 36,3 ako 36.299999999999997)
//   d  dátum v ISO tvare          b  'TRUE' | 'FALSE'
//   e  kód chyby, napr. #DIV/0!   f  '=' a text vzorca (pri zdieľanom vzorci môže byť len '=')
(function () {
  'use strict';
  const BF = globalThis.BF;

  const MAX_ENTRY_BYTES = 300 * 1024 * 1024;
  const MAX_CELLS = 5000000;          // vrátane prázdnych miest pred poslednou vyplnenou bunkou riadka
  const MAX_SHEETS = 1000;
  const MAX_ROWS = 1048576;           // rozmery hárka v Exceli
  const MAX_COLUMNS = 16384;
  const MAX_TOKEN = 1 << 20;          // bunka má najviac 32 767 znakov; dlhší kus XML nevytvorí žiadna tabuľka
  const INPUT_STEP = 16 * 1024;       // malé dávky, aby jedna nerozbalila gigabajt skôr, než sa skontroluje strop

  const corrupt = () => new BF.Err('xlsx_corrupt');
  const tooLarge = () => new BF.Err('sheet_too_large');

  // ---------- typ súboru ----------

  // Zložený dokument (OLE): adresárové záznamy majú 128 bajtov a začínajú názvom prúdu v UTF-16LE.
  function hasOleStream(bytes, name) {
    const nameBytes = (name.length + 1) * 2;
    for (let at = 512; at + 128 <= bytes.length; at += 128) {
      if (bytes[at + 64] !== nameBytes || bytes[at + 65] !== 0) continue;
      let i = 0;
      while (i < name.length && bytes[at + 2 * i] === name.charCodeAt(i) && bytes[at + 2 * i + 1] === 0) i++;
      if (i === name.length) return true;
    }
    return false;
  }

  function checkSignature(bytes) {
    if (bytes.length === 0) throw new BF.Err('empty_file');
    const starts = (...sig) => sig.every((b, i) => bytes[i] === b);
    if (starts(0xd0, 0xcf, 0x11, 0xe0)) {
      throw new BF.Err(hasOleStream(bytes, 'EncryptedPackage') ? 'password_protected' : 'xls_unsupported');
    }
    // Celý podpis, nie iba „PK“: tak môže začínať aj hlavička CSV.
    if (!starts(0x50, 0x4b, 3, 4) && !starts(0x50, 0x4b, 5, 6)) throw new BF.Err('type_unsupported');
  }

  // ---------- ZIP ----------

  const partKey = (name) => name.replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();

  // Centrálny adresár: Map z názvu časti (malými písmenami) na záznam.
  function readDirectory(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let end = bytes.length - 22;
    const lowest = Math.max(0, end - 0xffff);
    while (end >= lowest && !(view.getUint32(end, true) === 0x06054b50
      && end + 22 + view.getUint16(end + 20, true) <= bytes.length)) end--;
    if (end < lowest) throw corrupt();

    const count = view.getUint16(end + 10, true);
    const size = view.getUint32(end + 12, true);
    let at = view.getUint32(end + 16, true);
    // Zip64 má v týchto poliach samé jednotky, takže neprejde ani jednou z kontrol.
    if (count === 0xffff || at + size > end) throw corrupt();

    const entries = new Map();
    const decoder = new TextDecoder();
    for (let i = 0; i < count; i++) {
      if (at + 46 > end || view.getUint32(at, true) !== 0x02014b50) throw corrupt();
      const nameLength = view.getUint16(at + 28, true);
      const next = at + 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
      if (next > end) throw corrupt();
      const key = partKey(decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)));
      if (!entries.has(key)) {
        entries.set(key, {
          key,
          flags: view.getUint16(at + 8, true),
          method: view.getUint16(at + 10, true),
          crc: view.getUint32(at + 16, true),
          packed: view.getUint32(at + 20, true),
          size: view.getUint32(at + 24, true),
          offset: view.getUint32(at + 42, true),
        });
      }
      at = next;
    }
    return entries;
  }

  // Zbalené dáta položky. Veľkosti sú z centrálneho adresára, lokálna hlavička ich pri data descriptore nemá.
  function packedBytes(bytes, entry) {
    if (entry.flags & 1) throw new BF.Err('password_protected');
    if (entry.method !== 0 && entry.method !== 8) throw corrupt();
    if (entry.packed === 0xffffffff || entry.size === 0xffffffff || entry.offset === 0xffffffff) throw corrupt();
    if (entry.size > MAX_ENTRY_BYTES) throw tooLarge();
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const at = entry.offset;
    if (at + 30 > bytes.length || view.getUint32(at, true) !== 0x04034b50) throw corrupt();
    const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
    if (start + entry.packed > bytes.length) throw corrupt();
    return bytes.subarray(start, start + entry.packed);
  }

  let crcTable = null;
  function crcUpdate(crc, chunk) {
    if (!crcTable) {
      crcTable = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        crcTable[n] = c >>> 0;
      }
    }
    for (let i = 0; i < chunk.length; i++) crc = crcTable[(crc ^ chunk[i]) & 0xff] ^ (crc >>> 8);
    return crc;
  }

  function inputStream(data) {
    let at = 0;
    return new ReadableStream({
      pull(controller) {
        // Kópia: niektoré prostredia si buffer dávky prevezmú a zobrali by nám celý súbor.
        if (at < data.length) controller.enqueue(data.slice(at, at += INPUT_STEP));
        else controller.close();
      },
    }, { highWaterMark: 0 });
  }

  // Rozbaľuje po častiach a každú hneď odovzdá. Nikdy neodovzdá viac bajtov, než položka ohlásila,
  // a ohlásiť smie najviac MAX_ENTRY_BYTES. Kontrolný súčet zachytí zmenené čísla v poškodenom súbore.
  async function unpack(bytes, entry, onChunk) {
    const data = packedBytes(bytes, entry);
    let size = 0;
    let crc = -1;
    const accept = (chunk) => {
      size += chunk.length;
      if (size > entry.size) throw corrupt();
      crc = crcUpdate(crc, chunk);
      onChunk(chunk);
    };

    if (entry.method === 0) {
      for (let at = 0; at < data.length; at += INPUT_STEP) accept(data.subarray(at, at + INPUT_STEP));
    } else {
      let inflate;
      try {
        inflate = new DecompressionStream('deflate-raw');
      } catch {
        throw new BF.Err('browser_unsupported');   // starší prehliadač ho nemá alebo nepozná deflate-raw
      }
      const reader = inputStream(data).pipeThrough(inflate).getReader();
      try {
        for (;;) {
          let step;
          try {
            step = await reader.read();
          } catch {
            throw corrupt();
          }
          if (step.done) break;
          accept(step.value);
        }
      } catch (err) {
        reader.cancel().catch(() => {});
        throw err;
      }
    }
    if (size !== entry.size || (crc ^ -1) >>> 0 !== entry.crc) throw corrupt();
  }

  // ---------- XML ----------

  const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

  function decodeEntities(text) {
    if (!text.includes('&')) return text;
    return text.replace(/&(?:#x([0-9a-f]{1,8})|#([0-9]{1,8})|([a-z]{2,4}));/gi, (whole, hex, dec, name) => {
      if (name) return Object.hasOwn(ENTITIES, name) ? ENTITIES[name] : whole;
      const code = hex ? parseInt(hex, 16) : parseInt(dec, 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
  }

  const normalizeLines = (text) => (text.includes('\r') ? text.replace(/\r\n?/g, '\n') : text);

  const isSpace = (code) => code === 32 || code === 10 || code === 13 || code === 9;

  const localName = (name) => name.slice(name.indexOf(':') + 1);

  // Atribúty začiatočnej značky podľa mena bez predpony. Prechod je lineárny aj pri zlom vstupe.
  function attributes(tag, from) {
    const out = {};
    let at = from;
    for (;;) {
      const eq = tag.indexOf('=', at);
      if (eq < 0) return out;
      const name = tag.slice(at, eq).trim();
      let open = eq + 1;
      while (isSpace(tag.charCodeAt(open))) open++;
      const quote = tag[open];
      if (quote !== '"' && quote !== "'") throw corrupt();
      const close = tag.indexOf(quote, open + 1);
      if (close < 0) throw corrupt();
      if (!name.startsWith('xmlns')) out[localName(name)] = decodeEntities(tag.slice(open + 1, close));
      at = close + 1;
    }
  }

  function tagEnd(text, at) {
    let quote = 0;
    for (let i = at; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (quote) {
        if (code === quote) quote = 0;
      } else if (code === 34 || code === 39) quote = code;
      else if (code === 62) return i;
    }
    return -1;
  }

  // Prúdový prechod XML. handler: open(name, attrs), close(name), text(string); attrs je funkcia, aby sa
  // atribúty nečítali pri značkách, ktoré nikoho nezaujímajú. DTD sa odmieta, takže entity sa nedajú definovať.
  // Uzatváracie značky musia sedieť, handler sa teda môže spoľahnúť na správne vnorenie.
  function createXmlReader(handler) {
    let rest = '';
    const openTags = [];

    function openTag(tag) {
      const selfClosing = tag.endsWith('/');
      if (selfClosing) tag = tag.slice(0, -1);
      let end = 0;
      while (end < tag.length && !isSpace(tag.charCodeAt(end))) end++;
      const name = localName(tag.slice(0, end));
      if (!name) throw corrupt();
      openTags.push(name);
      handler.open(name, () => attributes(tag, end));
      if (selfClosing) closeTag(name);
    }

    function closeTag(name) {
      if (openTags.pop() !== name) throw corrupt();
      handler.close(name);
    }

    // Vráti pozíciu za posledným úplným kusom.
    function scan(text) {
      let at = 0;
      while (at < text.length) {
        if (text.charCodeAt(at) !== 60) {
          const end = text.indexOf('<', at);
          if (end < 0) return at;
          if (openTags.length) handler.text(decodeEntities(normalizeLines(text.slice(at, end))));
          at = end;
          continue;
        }
        const next = text[at + 1];
        let end;
        if (next === undefined) return at;
        if (next === '!') {
          // Bez úvodnej zátvorky: začiatok HTML komentára vo vloženom skripte mení, kde prehliadač skript ukončí.
          if (text.startsWith('!--', at + 1)) {
            end = text.indexOf('-->', at + 4);
            if (end < 0) return at;
            at = end + 3;
          } else if (text.startsWith('<![CDATA[', at)) {
            end = text.indexOf(']]>', at + 9);
            if (end < 0) return at;
            handler.text(normalizeLines(text.slice(at + 9, end)));
            at = end + 3;
          } else if (text.length - at < 9) {
            return at;
          } else {
            throw corrupt();
          }
        } else if (next === '?') {
          end = text.indexOf('?>', at + 2);
          if (end < 0) return at;
          at = end + 2;
        } else {
          end = tagEnd(text, at + 1);
          if (end < 0) return at;
          if (next === '/') closeTag(localName(text.slice(at + 2, end).trim()));
          else openTag(text.slice(at + 1, end));
          at = end + 1;
        }
      }
      return at;
    }

    return {
      push(chunk) {
        const text = rest + chunk;
        rest = text.slice(scan(text));
        if (rest.length > MAX_TOKEN) throw corrupt();
      },
      end() {
        if (openTags.length || rest.trim() !== '') throw corrupt();
      },
    };
  }

  async function parsePart(bytes, entry, handler) {
    const xml = createXmlReader(handler);
    let decoder = null;
    await unpack(bytes, entry, (chunk) => {
      if (!decoder) {
        const utf16 = chunk[0] === 0xff && chunk[1] === 0xfe ? 'utf-16le'
          : chunk[0] === 0xfe && chunk[1] === 0xff ? 'utf-16be' : null;
        decoder = new TextDecoder(utf16 || 'utf-8');
      }
      xml.push(decoder.decode(chunk, { stream: true }));
    });
    if (!decoder) throw corrupt();
    xml.push(decoder.decode());
    xml.end();
  }

  // ---------- zošit ----------

  const isTrue = (value) => value === '1' || value === 'true';

  async function readRelationships(bytes, entry, baseDir) {
    const rels = new Map();
    await parsePart(bytes, entry, {
      open(name, attrs) {
        if (name !== 'Relationship') return;
        const { Id, Type = '', Target = '', TargetMode } = attrs();
        if (TargetMode === 'External') return;
        rels.set(Id, { type: Type.slice(Type.lastIndexOf('/') + 1), key: resolveTarget(baseDir, Target) });
      },
      close() {},
      text() {},
    });
    return rels;
  }

  function resolveTarget(baseDir, target) {
    try {
      target = decodeURI(target);
    } catch { /* nechá sa tak, ako je zapísaný */ }
    target = target.replace(/\\/g, '/');
    const parts = target.startsWith('/') ? [] : baseDir.split('/');
    for (const part of target.split('/')) {
      if (part === '..') parts.pop();
      else if (part && part !== '.') parts.push(part);
    }
    return partKey(parts.join('/'));
  }

  async function readWorkbook(bytes, entry) {
    const book = { sheets: [], date1904: false };
    let inSheets = false;
    await parsePart(bytes, entry, {
      open(name, attrs) {
        if (name === 'workbookPr') book.date1904 = isTrue(attrs().date1904);
        else if (name === 'sheets') inSheets = true;
        else if (name === 'sheet' && inSheets) {
          if (book.sheets.length === MAX_SHEETS) throw tooLarge();   // každý hárok je položka výberu v importe
          const { name: title = '', state, id } = attrs();
          book.sheets.push({ name: title, hidden: state === 'hidden' || state === 'veryHidden', id });
        }
      },
      close(name) {
        if (name === 'sheets') inSheets = false;
      },
      text() {},
    });
    return book;
  }

  // ---------- štýly ----------

  // Vstavané dátumové a časové formáty vrátane východoázijských a thajských.
  const isBuiltinDate = (id) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47)
    || (id >= 50 && id <= 58) || (id >= 71 && id <= 81);

  // Rozhoduje, či formát obsahuje značku dňa, mesiaca, roka alebo času. Text v úvodzovkách, znaky po \ _ *
  // a hranaté zátvorky (farba, mena, podmienka) sa vynechajú; [h], [mm], [ss] je uplynutý čas.
  function isDateFormat(code) {
    const bare = code.replace(/"[^"]*"?|[\\_*][\s\S]|\[([^\]]*)\]?/g,
      (_, inside) => (inside && /^(?:h+|m+|s+)$/i.test(inside) ? 'h' : ''));
    return /[ymdhs]/i.test(bare);
  }

  // Pole boolean podľa indexu štýlu bunky.
  async function readDateStyles(bytes, entry) {
    const custom = new Map();
    const formats = [];
    let section = null;
    await parsePart(bytes, entry, {
      open(name, attrs) {
        // Rovnaké značky sú aj v cellStyleXfs a dxfs, tam však neplatia pre bunky.
        if (name === 'numFmts' || name === 'cellXfs') section = name;
        else if (section === 'numFmts' && name === 'numFmt') {
          const { numFmtId, formatCode = '' } = attrs();
          custom.set(Number(numFmtId), formatCode);
        } else if (section === 'cellXfs' && name === 'xf') formats.push(Number(attrs().numFmtId || 0));
      },
      close(name) {
        if (name === section) section = null;
      },
      text() {},
    });
    return formats.map((id) => (custom.has(id) ? isDateFormat(custom.get(id)) : isBuiltinDate(id)));
  }

  // ---------- texty ----------

  // Excel zapisuje riadiace znaky ako _x000D_ a samotné podčiarknutie pred takým textom ako _x005F_.
  const decodeEscapes = (text) => (text.includes('_x')
    ? text.replace(/_x([0-9a-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16))) : text);

  async function readSharedStrings(bytes, entry) {
    const strings = [];
    let text = '';
    let inText = false;
    let phonetic = false;
    await parsePart(bytes, entry, {
      open(name) {
        if (name === 'si') text = '';
        else if (name === 'rPh') phonetic = true;
        else if (name === 't') inText = !phonetic;
      },
      close(name) {
        if (name === 't') inText = false;
        else if (name === 'rPh') phonetic = false;
        else if (name === 'si') {
          if (strings.length === MAX_CELLS) throw tooLarge();
          strings.push(decodeEscapes(text));
        }
      },
      text(part) {
        if (inText) text += part;
      },
    });
    return strings;
  }

  // ---------- hárok ----------

  const EMPTY = Object.freeze({ t: '', v: '' });
  const NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;

  // Text čísla po zaokrúhlení na presnosť Excelu; null, ak to nie je konečné číslo.
  function numberText(raw) {
    if (!NUMBER.test(raw)) return null;
    if (raw.length <= 15 && !/e/i.test(raw)) return raw;
    const value = Number(raw);
    if (!Number.isFinite(value)) return null;
    const rounded = Number(value.toPrecision(15));
    return String(Number.isFinite(rounded) ? rounded : value);
  }

  // Poradové číslo dňa na ISO tvar. Excel počíta aj neexistujúci 29. 2. 1900 (deň 60).
  function dateText(raw, date1904) {
    const serial = Number(raw);
    if (!(serial >= 0 && serial < 2958466)) return raw;
    const seconds = Math.round(serial * 86400);
    const clock = seconds % 86400;
    const time = () => new Date(clock * 1000).toISOString().slice(11, 19);
    if (seconds < 86400 && !date1904) return time();
    const day = Math.floor(seconds / 86400);
    if (day === 60 && !date1904) return clock ? `1900-02-29 ${time()}` : '1900-02-29';
    const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, day < 60 ? 31 : 30);
    const date = new Date(epoch + day * 86400000).toISOString().slice(0, 10);
    return clock ? `${date} ${time()}` : date;
  }

  // 'BC12' -> {row: 11, column: 54}
  function parseRef(ref) {
    let column = 0;
    let at = 0;
    for (; at < ref.length; at++) {
      const letter = ref.charCodeAt(at) & 0xdf;
      if (letter < 65 || letter > 90) break;
      column = column * 26 + letter - 64;
      if (column > MAX_COLUMNS) throw corrupt();
    }
    if (at === 0) throw corrupt();
    return { row: rowIndex(ref.slice(at)), column: column - 1 };
  }

  function rowIndex(text) {
    const row = Number(text);
    if (!Number.isInteger(row) || row < 1 || row > MAX_ROWS) throw corrupt();
    return row - 1;
  }

  async function readCells(bytes, entry, { strings, dateStyles, date1904 }) {
    const rows = [];
    let slots = 0;
    let seenData = false;
    let inData = false;
    let row = -1;
    let column = -1;
    let cell = null;       // rozpracovaná bunka: {type, style, value, formula, inline}
    let sink = null;       // pole bunky, do ktorého ide text
    let phonetic = false;

    function toCell() {
      const { type, value, formula, inline } = cell;
      const text = (v) => (v ? { t: 's', v } : EMPTY);
      if (inline !== null) return text(decodeEscapes(inline));
      // Vzorec s textovým výsledkom "" má hodnotu, len prázdnu.
      if (type === 'str' && value !== null) return text(decodeEscapes(value));
      const raw = value === null ? '' : value.trim();
      if (raw === '') return formula === null ? EMPTY : { t: 'f', v: `=${formula}` };
      switch (type) {
        case 's': {
          const shared = /^\d+$/.test(raw) ? strings[Number(raw)] : undefined;
          if (shared === undefined) throw corrupt();
          return text(shared);
        }
        case 'inlineStr': return text(value);
        case 'b': return { t: 'b', v: isTrue(raw) ? 'TRUE' : 'FALSE' };
        case 'e': return { t: 'e', v: raw };
        case 'd': return { t: 'd', v: raw };
        default: {
          const number = numberText(raw);
          if (number === null) return { t: 's', v: raw };
          return dateStyles[cell.style] ? { t: 'd', v: dateText(raw, date1904) } : { t: 'n', v: number };
        }
      }
    }

    function store(value) {
      if (value === EMPTY) return;
      while (rows.length <= row) rows.push([]);
      const target = rows[row];
      if (column >= target.length) {
        slots += column + 1 - target.length;
        if (slots > MAX_CELLS) throw tooLarge();
        while (target.length < column) target.push(EMPTY);
      }
      target[column] = value;
    }

    await parsePart(bytes, entry, {
      open(name, attrs) {
        if (!inData) {
          if (name === 'sheetData') inData = seenData = true;
          return;
        }
        if (cell) {
          if (name === 'v') { sink = 'value'; cell.value = ''; }
          else if (name === 'f') { sink = 'formula'; cell.formula = ''; }
          else if (name === 'is') cell.inline = '';
          else if (name === 'rPh') phonetic = true;
          else if (name === 't' && cell.inline !== null && !phonetic) sink = 'inline';
        } else if (name === 'c') {
          const { r, s, t } = attrs();
          if (r === undefined) column++;
          else ({ row, column } = parseRef(r));
          if (row < 0 || column >= MAX_COLUMNS) throw corrupt();
          cell = { type: t, style: Number(s || 0), value: null, formula: null, inline: null };
        } else if (name === 'row') {
          const { r } = attrs();
          row = r === undefined ? row + 1 : rowIndex(r);
          if (row >= MAX_ROWS) throw corrupt();
          column = -1;
        }
      },
      close(name) {
        if (!inData) return;
        if (name === 'v' || name === 'f' || name === 't') sink = null;
        else if (name === 'rPh') phonetic = false;
        else if (name === 'c' && cell) {
          store(toCell());
          cell = null;
        } else if (name === 'sheetData') inData = false;
      },
      text(part) {
        if (sink) cell[sink] += part;
      },
    });
    if (!seenData) throw corrupt();
    return rows;
  }

  // ---------- verejné API ----------

  async function open(bytes) {
    checkSignature(bytes);
    const entries = readDirectory(bytes);

    // Niektoré exporty z Excelu pre web majú xl/workbook2.xml.
    const bookKey = [...entries.keys()].find((key) => /^xl\/workbook\d*\.xml$/.test(key));
    if (!bookKey) throw new BF.Err('type_unsupported');   // .docx, .ods, .xlsb alebo obyčajný ZIP
    const relsEntry = entries.get(`xl/_rels/${bookKey.slice(3)}.rels`);
    if (!relsEntry) throw corrupt();
    const book = await readWorkbook(bytes, entries.get(bookKey));
    const rels = await readRelationships(bytes, relsEntry, 'xl');

    if (book.sheets.length === 0) throw corrupt();
    const sheets = [];
    for (const { name, hidden, id } of book.sheets) {
      const rel = rels.get(id);
      if (!rel) throw corrupt();
      if (rel.type === 'worksheet') sheets.push({ name, hidden, key: rel.key });   // hárok s grafom nemá bunky
    }
    if (sheets.length === 0) throw new BF.Err('no_numbers');

    const byType = (type) => {
      const rel = [...rels.values()].find((item) => item.type === type);
      if (!rel) return null;
      if (!entries.has(rel.key)) throw corrupt();
      return entries.get(rel.key);
    };
    let shared = null;     // Promise; texty a štýly sa čítajú raz, pri prvom hárku
    const loadShared = () => (shared ||= (async () => {
      const stringsEntry = byType('sharedStrings');
      const stylesEntry = byType('styles');
      return {
        strings: stringsEntry ? await readSharedStrings(bytes, stringsEntry) : [],
        dateStyles: stylesEntry ? await readDateStyles(bytes, stylesEntry) : [],
        date1904: book.date1904,
      };
    })());

    return {
      sheets: sheets.map(({ name, hidden }) => ({ name, hidden })),
      async readSheet(index) {
        const sheet = sheets[index];
        if (!sheet) throw new RangeError(`Hárok ${index} neexistuje.`);
        const entry = entries.get(sheet.key);
        if (!entry) throw corrupt();
        return readCells(bytes, entry, await loadShared());
      },
    };
  }

  BF.xlsx = { open };
})();
