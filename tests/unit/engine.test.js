'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, ROOT } = require('../helpers/bf');
const make = require('../fixtures/make-xlsx');

const BF = load('numbers', 'stats', 'table', 'xlsx', 'analyze', 'engine');
const FIXTURES = path.join(ROOT, 'tests/fixtures');
const bytesOf = (data) => new Uint8Array(Buffer.from(data));
const file = (name) => ({ id: 's1', kind: 'file', name: path.basename(name), bytes: bytesOf(fs.readFileSync(path.join(FIXTURES, name))) });
const csv = (text, name = 'a.csv') => ({ id: 's1', kind: 'file', name, bytes: bytesOf(text) });
const paste = (text) => ({ id: 's1', kind: 'paste', name: 'Vložené', text });
const fails = (promise, code) => assert.rejects(promise, (e) => {
  assert.ok(e instanceof BF.Err, String(e.stack));
  assert.equal(e.code, code);
  return true;
});

test('Source z CSV má presne tvar zo SPEC', async () => {
  const engine = BF.createEngine();
  const source = await engine.open(csv('Názov;Suma\nA;12,5\n\nB;0\nC;x\nD;7\n\n'));
  assert.deepEqual(source, {
    id: 's1', name: 'a.csv', kind: 'csv', encoding: 'utf-8', delimiter: ';',
    sheets: [{ name: '', hidden: false }],
    selection: { sheet: 0, column: 1, header: true, delimiter: ';', numberFormat: 'comma' },
    columns: [
      { index: 0, letter: 'A', label: 'Názov', numericCount: 0, nonEmptyCount: 4 },
      { index: 1, letter: 'B', label: 'Suma', numericCount: 2, nonEmptyCount: 4 },
    ],
    preview: [
      { row: 1, cells: ['Názov', 'Suma'], value: null, reason: null },
      { row: 2, cells: ['A', '12,5'], value: 12.5, reason: null },
      { row: 4, cells: ['B', '0'], value: null, reason: 'zero' },
      { row: 5, cells: ['C', 'x'], value: null, reason: 'text' },
      { row: 6, cells: ['D', '7'], value: 7, reason: null },
    ],
    numberFormat: { used: 'comma', ambiguous: false },
    counts: { total: 5, used: 2, excluded: 3 },
    transposed: false, warnings: [], error: null,
  });
  // Správy Workera prenášajú len klonovateľné dáta.
  assert.deepEqual(structuredClone(source), source);
});

test('nadpis nad tabuľkou: názov stĺpca, počty a čísla riadkov', async () => {
  const engine = BF.createEngine();
  let s = await engine.open(file('csv/nadpis-poznamky.csv'));
  assert.deepEqual([s.delimiter, s.selection.header, s.selection.column], [';', true, 1]);
  assert.deepEqual(s.columns.map((c) => [c.label, c.numericCount]), [['Kraj', 0], ['2022', 3], ['2023', 3]]);
  assert.deepEqual(s.counts, { total: 5, used: 3, excluded: 2 }); // prázdny riadok a zdroj pod tabuľkou
  assert.equal(s.preview.find((p) => p.value !== null).row, 5);
  const d = engine.commit('s1', 'd1');
  assert.deepEqual([d.columnLabel, d.columns], ['2022', ['Kraj', '2023']]);
  assert.deepEqual(engine.rows('d1', { testId: 'first', digit: 7 }).items, [
    { row: 5, raw: '728 370', cells: ['Bratislavský', '732 757'] }]);
  s = await engine.select('s1', { header: false });
  assert.equal(s.counts.total, 9);
  s = await engine.select('s1', { header: true });
  assert.deepEqual([s.columns[1].label, s.counts.total], ['2022', 5]);
});

test('predvolený stĺpec nie je poradie ani rok, ak je z čoho vybrať', async () => {
  const pick = async (text) => {
    const s = await BF.createEngine().open(csv(text));
    return s.columns.find((c) => c.index === s.selection.column).label;
  };
  const table = (head, n, line) => [head, ...Array.from({ length: n }, (_, i) => line(i))].join('\n');
  assert.equal(await pick(table('Číslo;Čiastka', 40, (i) => `${i + 1};${(1.3 ** i).toFixed(2).replace('.', ',')}`)), 'Čiastka');
  assert.equal(await pick(table('ID;Suma €', 4, (i) => `${1001 + i};${[120, 85, 1300, 47][i]}`)), 'Suma €', 'malá tabuľka');
  assert.equal(await pick(table('ID;Suma', 40, (i) => `${i + 1};${i % 4 ? 7 ** (i % 9) : ''}`)), 'Suma', 'niekoľko prázdnych');
  assert.equal(await pick(table('Rok;ID;Počet', 40, (i) => `${2000 + i % 7};${i + 1};${i * i + 3}`)), 'Počet');
  // málo čísel v inom stĺpci, alebo sú také všetky: ako doteraz stĺpec s najviac číslami
  assert.equal(await pick(table('ID;Zľava', 40, (i) => `${i + 1};${i % 4 ? '' : 7 ** (i % 9)}`)), 'ID');
  assert.equal(await pick(table('Rok;ID', 40, (i) => `${2000 + i % 7};${i + 1}`)), 'Rok');
  // ručný výber sa rešpektuje aj po zmene hlavičky
  const engine = BF.createEngine();
  await engine.open(csv(table('ID;Suma', 9, (i) => `${i + 1};${3 ** i}`)));
  await engine.select('s1', { column: 0 });
  assert.equal((await engine.select('s1', { header: false })).selection.column, 0);
});

test('vložené 1,5, 2,5, 3,5 sú tri desatinné čísla', async () => {
  const s = await BF.createEngine().open(paste('1,5, 2,5, 3,5'));
  assert.deepEqual([s.counts.used, s.numberFormat, s.preview.map((p) => p.value)],
    [3, { used: 'comma', ambiguous: false }, [1.5, 2.5, 3.5]]);
});

test('Dataset, výpis riadkov a uvoľnenie pamäte', async () => {
  const engine = BF.createEngine();
  await engine.open(csv('Názov;Suma;Mesto\nA;12,5;X\nB;150;Y\nC;x;Z\nD;-1,7;'));
  const d = engine.commit('s1', 'd1');
  assert.deepEqual(d.counts, { total: 4, used: 3, excluded: 1 });
  assert.deepEqual([d.id, d.sourceId, d.name, d.sheetName, d.columnLabel, d.columnLetter, d.sampleId],
    ['d1', 's1', 'a.csv', '', 'Suma', 'B', null]);
  assert.deepEqual(d.columns, ['Názov', 'Mesto']);
  assert.equal('index' in d, false);
  assert.deepEqual(d.excluded[0].examples, [{ row: 4, raw: 'x' }]);
  assert.deepEqual(engine.rows('d1', { testId: 'first', digit: 1 }), {
    total: 3, offset: 0,
    items: [
      { row: 2, raw: '12,5', cells: ['A', 'X'] }, { row: 3, raw: '150', cells: ['B', 'Y'] },
      { row: 5, raw: '-1,7', cells: ['D', ''] },
    ],
  });
  assert.deepEqual(engine.rows('d1', { testId: 'second', digit: 7 }).items.map((i) => i.row), [5]);
  assert.deepEqual(engine.rows('d1', { testId: 'first', digit: 9 }), { total: 0, offset: 0, items: [] });

  // Z toho istého súboru druhý stĺpec; súbor zostane, kým ho treba.
  await engine.select('s1', { column: 1 });
  engine.commit('s1', 'd2');
  engine.release('d1');
  assert.deepEqual(engine.size(), { sources: 1, datasets: 1 });
  await engine.select('s1');
  engine.release('d2');
  assert.deepEqual(engine.size(), { sources: 1, datasets: 0 }, 'otvorený import drží súbor');
  engine.release('s1');
  engine.release('s1');
  assert.deepEqual(engine.size(), { sources: 0, datasets: 0 });
});

test('stránkovanie po 50', async () => {
  const engine = BF.createEngine();
  await engine.open(csv(Array.from({ length: 120 }, (_, i) => `1${i}`).join('\n')));
  engine.commit('s1', 'd1');
  const page = (offset) => engine.rows('d1', { testId: 'first', digit: 1, offset });
  assert.deepEqual([page(0).items.length, page(50).items[0].row, page(100).items.length], [50, 51, 20]);
  assert.deepEqual([page(500).offset, page(500).items.length], [100, 20], 'za koncom je posledná stránka');
  assert.throws(() => page(-1), RangeError);
});

test('zmena oddeľovača, hlavičky, stĺpca a formátu', async () => {
  const engine = BF.createEngine();
  let s = await engine.open(csv('a,b\n"1,234",7\n"5,678",8\n"9,123",x\n'));
  assert.deepEqual(s.selection, { sheet: 0, column: 0, header: true, delimiter: ',', numberFormat: 'dot' });
  assert.deepEqual(s.warnings.map((w) => w.code), ['ambiguous_number_format']);
  assert.equal(s.preview[1].value, 1234);
  s = await engine.select('s1', { numberFormat: 'comma' });
  assert.equal(s.preview[1].value, 1.234, 'ukážka sa zmení');
  assert.equal(s.numberFormat.ambiguous, true, 'prepínač zostáva k dispozícii');
  s = await engine.select('s1', { header: false });
  assert.equal(s.selection.numberFormat, 'comma', 'voľba formátu prežije zmenu hlavičky');
  assert.deepEqual([s.counts.total, s.columns[0].label], [4, '']);
  s = await engine.select('s1', { column: 1 });
  assert.equal(s.selection.numberFormat, 'comma');
  s = await engine.select('s1', { column: 0 });
  assert.equal(s.selection.numberFormat, 'dot', 'iný stĺpec má vlastný formát');
  s = await engine.select('s1', { delimiter: 'none' });
  assert.equal(s.columns.length, 1);
  assert.equal(s.selection.header, false);
  s = await engine.select('s1', { delimiter: ',' });
  assert.deepEqual(s.selection, { sheet: 0, column: 0, header: true, delimiter: ',', numberFormat: 'dot' });
});

test('stĺpec bez čísel sa nedá potvrdiť, neplatná zmena výber nepokazí', async () => {
  const engine = BF.createEngine();
  await engine.open(csv('a;b\nx;1\ny;2\n'));
  assert.deepEqual((await engine.select('s1', { column: 0 })).error, { code: 'no_numbers', params: {} });
  assert.throws(() => engine.commit('s1', 'd1'), (e) => e.code === 'no_numbers');
  for (const patch of [{ column: 9 }, { sheet: 3 }, { numberFormat: 'x' }, { delimiter: 'x' }]) {
    await assert.rejects(engine.select('s1', patch));
  }
  const s = await engine.select('s1', { column: 1 });
  assert.equal(s.error, null);
  await assert.rejects(engine.select('neznámy', {}), RangeError);
});

test('XLSX: hárky, typy buniek, vzorce bez hodnoty', async () => {
  const engine = BF.createEngine();
  let s = await engine.open(file('xlsx/typy.xlsx'));
  assert.equal(s.kind, 'xlsx');
  assert.equal(s.delimiter, null);
  assert.deepEqual(s.sheets.map((x) => x.hidden), [false, true, true]);
  assert.deepEqual(s.columns.map((c) => c.letter), ['A', 'B', 'C', 'D', 'F']);   // prázdny E chýba
  assert.deepEqual(s.preview[1].cells, ['Ľubo & Žofia', 1234.5, 0.125, '', '']);
  s = await engine.select('s1', { column: 1 });
  assert.deepEqual(s.warnings.map((w) => w.code), ['formulas_without_values']);
  assert.deepEqual(s.counts, { total: 5, used: 1, excluded: 4 });
  const d = engine.commit('s1', 'd1');
  assert.deepEqual(d.excluded.map((e) => [e.reason, e.examples[0].row]),
    [['empty', 4], ['date', 3], ['boolean', 5], ['formula_no_value', 6]]);
  assert.equal(d.sheetName, 'Dáta & <čísla>');

  s = await engine.select('s1', { sheet: 1 });
  assert.deepEqual([s.selection.sheet, s.selection.header, s.counts.used], [1, false, 1]);
  s = await engine.select('s1', { sheet: 2 });
  assert.deepEqual([s.columns, s.selection.column, s.counts.total, s.error.code], [[], null, 0, 'no_numbers_sheet']);
  const words = await BF.createEngine().open(csv('a;b\nx;y\nz;w\n'));
  assert.equal(words.error.code, 'no_numbers_file', 'iný stĺpec by nepomohol');
  // Dataset z prvého hárka číta svoje riadky ďalej.
  assert.equal(engine.rows('d1', { testId: 'first', digit: 1 }).items[0].cells[0], 'Ľubo & Žofia');
});

test('číselná bunka XLSX ide von ako číslo, text a CSV presne ako v súbore', async () => {
  const engine = BF.createEngine();
  await engine.open(file('xlsx/libreoffice.xlsx'));
  await engine.select('s1', { column: 1 });
  engine.commit('s1', 'd1');
  assert.equal(engine.rows('d1', { testId: 'first', digit: 3 }).items[0].raw, 36.3);
  await engine.open({ id: 's2', kind: 'paste', name: 'x', text: 'a\tb\n36.30\t1\n3.5\t2' });
  assert.deepEqual((await engine.select('s2', { column: 0 })).preview[1].cells, ['36.30', '1']);
  engine.commit('s2', 'd2');
  assert.deepEqual(engine.rows('d2', { testId: 'first', digit: 3 }).items.map((r) => r.raw), ['36.30', '3.5']);
});

test('predvybraný je prvý viditeľný hárok', async () => {
  const sheet = (name, v, state) => ({ name, state, xml: make.worksheet(`<row r="1"><c r="A1"><v>${v}</v></c></row>`) });
  const bytes = make.book([sheet('Skrytý', 1, 'hidden'), sheet('Viditeľný', 2)]);
  const s = await BF.createEngine().open({ id: 's1', kind: 'file', name: 'x.xlsx', bytes: bytesOf(bytes) });
  assert.equal(s.selection.sheet, 1);
});

test('každý nečitateľný vstup má svoj kód', async () => {
  const open = (input) => BF.createEngine().open(input);
  await fails(open(csv('')), 'empty_file');
  await fails(open(csv(' \r\n\t\n')), 'empty_file');
  await fails(open(csv([0xef, 0xbb, 0xbf])), 'empty_file');
  await fails(open(paste(' \n ')), 'empty_paste');
  await fails(open(file('xlsx/hlavicka.xls')), 'xls_unsupported');
  await fails(open(file('xlsx/libreoffice-heslo.xlsx')), 'password_protected');
  await fails(open(file('xlsx/dokument.docx')), 'type_unsupported');
  await fails(open(file('xlsx/poskodeny.xlsx')), 'xlsx_corrupt');
  await fails(open(csv('%PDF-1.7\n1 0 obj', 'a.pdf')), 'type_unsupported');
  await fails(open(csv([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 0, 0, 0, 13], 'a.png')), 'type_unsupported');
  await fails(open(csv('<html><table><tr><td>1</td></tr></table>', 'a.xls')), 'type_unsupported');
});

test('typ súboru určuje obsah, nie prípona ani začiatok PK', async () => {
  const open = (input) => BF.createEngine().open(input);
  assert.equal((await open({ ...file('xlsx/libreoffice.xlsx'), name: 'premenovany.csv' })).kind, 'xlsx');
  assert.equal((await open(csv('PK;Suma\n1;25\n2;36\n'))).columns[0].label, 'PK');
  assert.equal((await open(csv('1\n2\n', 'data.txt'))).kind, 'txt');
  const attack = await open(csv('<img src=x onerror=alert(1)>;b\n1;2\n3;4\n'));
  assert.equal(attack.columns[0].label, '<img src=x onerror=alert(1)>');
});

test('kódovania a názvy stĺpcov s diakritikou', async () => {
  for (const [name, encoding] of [['utf8-bom.csv', 'utf-8'], ['utf8.csv', 'utf-8'], ['utf16le-bom.csv', 'utf-16le'], ['windows1250.csv', 'windows-1250']]) {
    const s = await BF.createEngine().open(file(`csv/${name}`));
    assert.equal(s.encoding, encoding);
    assert.doesNotMatch(s.columns.map((c) => c.label).join(), /\ufffd|Ã|Ä/);
  }
});

test('čísla v jednom riadku sa zmenia na stĺpec a riadok je poradie hodnoty', async () => {
  const engine = BF.createEngine();
  const s = await engine.open(paste('Suma;100;200;300'));
  assert.deepEqual([s.transposed, s.selection.header, s.columns[0].label, s.counts.used], [true, true, 'Suma', 3]);
  engine.commit('s1', 'd1');
  assert.equal(engine.rows('d1', { testId: 'first', digit: 3 }).items[0].row, 4);
});

test('príliš dlhá bunka sa vo výpise skráti, analyzuje sa celá', async () => {
  const engine = BF.createEngine();
  const long = `1${'0'.repeat(2999)}7`;
  const s = await engine.open(paste(`${long}\n2`));
  assert.equal(s.preview[0].cells[0].length, 1001);
  engine.commit('s1', 'd1');
  assert.equal(engine.rows('d1', { testId: 'first', digit: 1 }).items[0].raw.length, 1001);
});

test('jeden veľmi široký riadok v dlhom hárku', async () => {
  const engine = BF.createEngine();
  const started = Date.now();
  await engine.open(csv(`${'1;'.repeat(16000)}1\n${'5;6\n'.repeat(200000)}`));
  assert.ok(Date.now() - started < 5000, `${Date.now() - started} ms`);
});

test('chýbajúci DecompressionStream dostane zrozumiteľnú chybu', async (t) => {
  const original = globalThis.DecompressionStream;
  t.after(() => { globalThis.DecompressionStream = original; });
  for (const broken of [undefined, class { constructor() { throw new TypeError('deflate-raw'); } }]) {
    globalThis.DecompressionStream = broken;
    await fails(BF.createEngine().open(file('xlsx/typy.xlsx')), 'browser_unsupported');
  }
});
