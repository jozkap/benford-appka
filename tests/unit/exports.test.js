'use strict';
// Obsah CSV a názvy súborov. PNG a tlač potrebujú prehliadač.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');

const BF = load('numbers', 'stats', 'table', 'analyze', 'i18n', 'format', 'dom', 'samples', 'chart', 'exports');
const { toCsv, csvRows, compareRows, fileName } = BF.exports;

function dataset(values, extra = {}) {
  const cells = values.map((v) => ({ t: v === '' ? '' : 's', v }));
  const { index, ...result } = BF.analyze(cells, { firstRow: 2, numberFormat: 'comma', delimiter: ';' });
  return { id: 'd1', name: 'účty.csv', sheetName: '', columnLabel: 'Suma', columnLetter: 'B', sampleId: null, ...result, ...extra };
}
const VALUES = Array.from({ length: 200 }, (_, i) => Math.exp(i / 20).toFixed(2).replace('.', ','));
const DATA = dataset([...VALUES, 'n/a', '=1+1', '0']);
const inLang = (lang, fn) => { BF.setLang(lang); try { return fn(); } finally { BF.setLang('sk'); } };

// Prečíta CSV späť nezávisle od zápisu: rozdelí ho podľa RFC 4180.
function parse(text, separator) {
  const rows = [[]];
  const token = new RegExp(`(?:"((?:[^"]|"")*)"|([^"\\r\\n${separator}]*))(${separator}|\\r\\n|$)`, 'y');
  const body = text.replace(/^\ufeff/, '');
  while (token.lastIndex < body.length) {
    const [, quoted, plain, end] = token.exec(body);
    rows.at(-1).push(quoted === undefined ? plain : quoted.replace(/""/g, '"'));
    if (end === '\r\n') rows.push([]);
  }
  rows.pop();
  return rows;
}

test('AK-28 slovenské CSV: BOM, bodkočiarka, desatinná čiarka, CRLF', () => {
  assert.equal(toCsv([['Číslica', 0.5, -1234.25, null], ['a;b', 'c "d"\ne', 1e-21]]),
    '\ufeffČíslica;0,5;-1234,25;\r\n"a;b";"c ""d""\ne";1e-21\r\n');
});

test('AK-28 anglické CSV: čiarka a desatinná bodka', () => {
  assert.equal(inLang('en', () => toCsv([['Digit', 0.5], ['a,b', 1234]])), '\ufeffDigit,0.5\r\n"a,b",1234\r\n');
});

test('AK-28 text sa nespustí ako vzorec, záporné číslo zostane číslom', () => {
  for (const text of ['=1+1', '+1', '-1', '@SUM(A1)', '\t=1', '\r=1', '\n=1', '=HYPERLINK("x")', '\uff1d1+1']) {
    const [[cell]] = parse(toCsv([[text]]), ';');
    assert.equal(cell, `'${text}`);
  }
  assert.equal(toCsv([[-0.5, 'a=1']]), '\ufeff-0,5;a=1\r\n');
});

test('AK-28 výsledky: súčty, testy, všetky číslice a vyradené hodnoty', () => {
  const rows = parse(toCsv(csvRows(DATA)), ';');
  const value = (name) => rows.find((r) => r[0] === name)[1];
  assert.equal(value('Dáta'), 'účty.csv');
  assert.equal(value('Stĺpec s číslami'), 'Suma');
  assert.equal(Number(value('Použité čísla')) + Number(value('Vyradené hodnoty')), Number(value('Všetky hodnoty')));
  assert.ok(value('Záver').includes(BF.t('verdictNote.always')));

  const number = (text) => Number(text.replace(',', '.'));
  const digits = rows.filter((r) => r.length === 9 && /^\d+$/.test(r[1]));
  assert.equal(digits.length, 9 + 10 + 90);
  const first = digits.slice(0, 9);
  assert.equal(first.reduce((sum, r) => sum + Number(r[2]), 0), DATA.tests.first.n);
  first.forEach((r, i) => {
    const d = DATA.tests.first.digits[i];
    assert.ok(Math.abs(number(r[3]) - 100 * d.observed) < 1e-12);
    assert.ok(Math.abs(number(r[5]) - 100 * d.diff) < 1e-12);
  });
  const summary = rows.find((r) => r[0] === 'Prvá číslica' && r.length === 11);
  assert.equal(number(summary[3]), DATA.tests.first.chi2.value);
  assert.equal(number(summary[7]), DATA.tests.first.mad.value);
  assert.ok(rows.some((r) => r[2] === '202' && r[3] === 'n/a'));
  assert.ok(rows.some((r) => r[2] === '203' && r[3] === "'=1+1"));
});

test('test bez čísel má prázdne bunky, nie NaN', () => {
  const text = toCsv(csvRows(dataset(['1', '2', '5'])));
  assert.doesNotMatch(text, /NaN|null|undefined/);
});

test('CSV má pri málo číslach pásmo MAD s výhradou', () => {
  const data = dataset(VALUES);                  // n = 200: dosť pre first, málo pre first2
  const level = (id) => BF.msg('mad', { code: data.tests[id].mad.level });
  const inResult = (id) => csvRows(data).find((r) => r[0] === BF.t(`test.${id}`) && r.length === 11)[8];
  assert.equal(inResult('first'), level('first'));
  assert.equal(inResult('first2'), `${level('first2')} (orientačne, málo dát)`);
  assert.equal(compareRows([data], 'first2')[3][4], `${level('first2')} (orientačne, málo dát)`);
});

test('ukážka uvádza zdroj a či ide o vygenerované dáta', () => {
  BF.loadSamples({ files: {}, records: [{ id: 'u', name: { sk: 'U', en: 'U' }, about: { sk: '', en: '' }, source: 'World Bank, CC BY 4.0', generated: false }] });
  const rows = csvRows({ ...DATA, sampleId: 'u' });
  assert.ok(rows.some((r) => r[0] === 'skutočné dáta' && r[1] === 'Zdroj: World Bank, CC BY 4.0'));
});

test('CSV porovnania: riadok na súbor a podiely každého súboru', () => {
  const other = { ...dataset(VALUES.slice(0, 150)), id: 'd2', name: '=zlý.csv' };
  const rows = parse(toCsv(compareRows([DATA, other], 'second')), ';');
  assert.deepEqual(rows[0], ['Porovnanie súborov', 'Druhá číslica']);
  assert.deepEqual([rows[4][0], rows[4][1]], ["'=zlý.csv", '150']);
  const shares = rows.slice(-10);
  assert.deepEqual(shares.map((r) => r[0]), ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']);
  assert.ok(Math.abs(shares.reduce((sum, r) => sum + Number(r[3].replace(',', '.')), 0) - 100) < 1e-9);
  assert.throws(() => compareRows([DATA], 'third'), TypeError);
});

test('názov súboru: zakázané znaky, dĺžka, prípona', () => {
  assert.equal(fileName({ kind: 'vysledky', name: 'účty.csv' }, 'csv'), 'vysledky-ucty.csv');
  assert.equal(fileName({ kind: 'vysledky', name: 'a.b.XLSX (2)' }, 'csv'), 'vysledky-a.b (2).csv');
  assert.equal(fileName({ kind: 'graf', name: '../a\\b:c*?"<>|\u0000d\u202egnp.exe', test: 'Prvá číslica' }, 'png'), 'graf-.. a b c d gnp.exe-Prva cislica.png');
  const long = fileName({ kind: 'graf', name: '😀'.repeat(80), test: 'Prvé dve číslice' }, 'png');
  assert.ok(long.length <= 60 && long.endsWith('-Prve dve cislice.png') && long.isWellFormed());
  assert.equal(fileName({ kind: 'porovnanie', test: 'Prvá číslica' }, 'png'), 'porovnanie-Prva cislica.png');
});

test('správa bez dát je chyba volania', () => {
  assert.throws(() => BF.exports.print([]), TypeError);
});
