'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, ROOT } = require('../helpers/bf');
const BF = load('numbers', 'table');
const { decode, parse, detectHeader } = BF.table;

const bytes = (name) => new Uint8Array(fs.readFileSync(path.join(ROOT, 'tests/fixtures/csv', name)));
const values = (rows) => rows.map((row) => row.map((c) => c.v));
const read = (name, delimiter) => {
  const { text, encoding } = decode(bytes(name));
  const table = parse(text, delimiter);
  return { ...table, encoding, values: values(table.rows) };
};
const auto = (text) => {
  const t = parse(text);
  return [t.delimiter, t.transposed, values(t.rows)];
};

// ---- Kódovanie (AK-9) ----

const HEADER = ['Krajina', 'Počet obyvateľov', 'Rozloha (km²)'];
for (const [file, encoding, start] of [
  ['utf8.csv', 'utf-8', [0x4b, 0x72]],
  ['utf8-bom.csv', 'utf-8', [0xef, 0xbb, 0xbf]],
  ['utf16le-bom.csv', 'utf-16le', [0xff, 0xfe, 0x4b, 0x00]],
  ['utf16be-bom.csv', 'utf-16be', [0xfe, 0xff, 0x00, 0x4b]],
  ['windows1250.csv', 'windows-1250', [0x4b, 0x72]],
]) {
  test(`AK-9 kódovanie ${file}`, () => {
    assert.deepEqual([...bytes(file).slice(0, start.length)], start, 'fixture má správne bajty');
    const t = read(file);
    assert.equal(t.encoding, encoding);
    assert.equal(t.delimiter, ';');
    const header = encoding === 'windows-1250' ? ['Krajina', 'Počet obyvateľov', 'Rozloha (km2)'] : HEADER;
    assert.deepEqual(t.values, [header, ['Česko', '10 873 689', '78 871,5'],
      ['Španielsko', '48 347 910', '505 990'], ['Železnô', '1 234', '0,5']]);
    assert.equal(detectHeader(t.rows), true);
  });
}

test('fixture windows-1250 nie je platné UTF-8 a č, ľ, Š, Ž majú bajty windows-1250', () => {
  const b = bytes('windows1250.csv');
  assert.throws(() => new TextDecoder('utf-8', { fatal: true }).decode(b));
  for (const code of [0xe8, 0xbe, 0x8a, 0x8e]) assert.ok(b.includes(code), code.toString(16));
});

test('decode: prázdny vstup a samotný BOM', () => {
  assert.deepEqual(decode(new Uint8Array()), { text: '', encoding: 'utf-8' });
  assert.deepEqual(decode(new Uint8Array([0xef, 0xbb, 0xbf])), { text: '', encoding: 'utf-8' });
});

// ---- Oddeľovače (AK-8) ----

for (const [file, delimiter, width, second] of [
  ['bodkociarka.csv', ';', 3, ['Pero', '1,20', '3']],
  ['ciarka.csv', ',', 3, ['Pen', '1.20', '3']],
  ['tabulator.txt', '\t', 3, ['Pero, modré', '1,20', '3']],
  ['zvislitko.csv', '|', 3, ['Pero', '1,20', '3']],
]) {
  test(`AK-8 oddeľovač ${JSON.stringify(delimiter)} v ${file}`, () => {
    const t = read(file);
    assert.equal(t.delimiter, delimiter);
    assert.equal(t.transposed, false);
    assert.equal(t.rows.length, 4);
    assert.ok(t.rows.every((row) => row.length === width));
    assert.deepEqual(t.values[1], second);
  });
}

test('AK-8 úvodzovky, zdvojené úvodzovky, CRLF a zalomenie v bunke', () => {
  assert.ok(Buffer.from(bytes('uvodzovky.csv')).includes('Dva\r\nriadky'));
  const t = read('uvodzovky.csv');
  assert.equal(t.delimiter, ',');
  assert.deepEqual(t.values, [
    ['názov', 'poznámka', 'suma'],
    ['Novák, s.r.o.', 'povedal "áno"', '1,250.00'],
    ['Dva\r\nriadky', 'a;b;c', '17.5'],
    ['Bez úvodzoviek', '', '3'],
  ]);
  assert.deepEqual(t.rows[3][1], { t: '', v: '' });
});

test('AK-8 oddeľovač sa dá zvoliť ručne', () => {
  const text = 'a;b,c\n1;2,3\n';
  assert.deepEqual(values(parse(text).rows), [['a', 'b,c'], ['1', '2,3']]);
  assert.deepEqual(values(parse(text, ',').rows), [['a;b', 'c'], ['1;2', '3']]);
  assert.deepEqual(values(parse(text, 'none').rows), [['a;b,c'], ['1;2,3']]);
  assert.deepEqual(values(parse('x y\n1 2', 'space').rows), [['x', 'y'], ['1', '2']]);
  assert.throws(() => parse(text, '#'), TypeError);
});

test('poradie oddeľovačov: tabulátor, bodkočiarka, zvislítko, čiarka', () => {
  assert.equal(parse('a;b\tc;d\na;b\tc;d').delimiter, '\t');
  assert.equal(parse('a|b;c|d\na|b;c|d').delimiter, ';');
  assert.equal(parse('a,b|c,d\na,b|c,d').delimiter, '|');
});

test('oddeľovač musí byť stabilný v 90 % z prvých 50 neprázdnych riadkov', () => {
  const lines = (good, bad) => [...Array(good).fill('a;b'), ...Array(bad).fill('text')].join('\n');
  assert.equal(parse(lines(45, 5)).delimiter, ';');
  assert.equal(parse(lines(44, 6)).delimiter, 'none');
  assert.equal(parse(lines(50, 500)).delimiter, ';');
  assert.equal(parse(lines(45, 5).replaceAll('\n', '\n\n')).delimiter, ';', 'prázdne riadky sa nerátajú');
});

test('oddeľovač v úvodzovkách sa neráta', () => {
  assert.deepEqual(auto('"a;b",1\n"c;d;e",2\n"f",3'), [',', false, [['a;b', '1'], ['c;d;e', '2'], ['f', '3']]]);
  assert.deepEqual(auto('"12,5"\n"7,25"'), ['none', false, [['12,5'], ['7,25']]]);
});

test('nespárovaná úvodzovka nezhltne zvyšok súboru', () => {
  assert.deepEqual(auto('"Abc;1\nDef;2\nGhi;3'), [';', false, [['"Abc', '1'], ['Def', '2'], ['Ghi', '3']]]);
  assert.deepEqual(auto('"Abc;1\n"Def;2'), [';', false, [['"Abc', '1'], ['"Def', '2']]]);
  assert.deepEqual(auto('Firma "X" s.r.o.;1\n"Y" a syn;2'), [';', false, [['Firma "X" s.r.o.', '1'], ['"Y" a syn', '2']]]);
});

test('konce riadkov LF, CRLF, CR a oddeľovač na konci', () => {
  for (const eol of ['\n', '\r\n', '\r']) {
    assert.deepEqual(values(parse(['a;b', '1;2', '3;'].join(eol)).rows), [['a', 'b'], ['1', '2'], ['3', '']], JSON.stringify(eol));
    assert.equal(parse(`a;b${eol}1;2${eol}`).rows.length, 2, 'záverečný koniec riadka nie je ďalší riadok');
  }
});

// ---- Čiarka v čísle ----

test('AK-8 stĺpec 12,5 sa nerozdelí', () => {
  const t = read('desatinna-ciarka.txt');
  assert.equal(t.delimiter, 'none');
  assert.deepEqual(t.values, [['12,5'], ['7,25'], ['0,3'], ['118,0'], ['9,99']]);
});

test('čiarka v čísle: hlavička, celé čísla a chýbajúce hodnoty medzi 12,5', () => {
  const text = `Suma\n${Array(40).fill('12,5').join('\n')}\n13\nn/a\n-4,75 €`;
  const t = parse(text);
  assert.equal(t.delimiter, 'none');
  assert.ok(t.rows.every((row) => row.length === 1));
});

test('AK-10 stĺpec 1,234.56 sa nerozdelí', () => {
  assert.deepEqual(auto('1,234.56\n2,500.00\n1,234,567.89'), ['none', false, [['1,234.56'], ['2,500.00'], ['1,234,567.89']]]);
});

test('čiarka je oddeľovač, ak riadok nie je jedno číslo', () => {
  assert.equal(parse('id,suma\n1,5\n2,7').delimiter, ',');
  assert.equal(parse('100,200,300\n400,500,600').delimiter, ',');
  assert.equal(parse('a,1.5\nb,2.5').delimiter, ',');
});

test('čiarka s medzerou oddeľuje, čiarka medzi číslicami je desatinná', () => {
  const list = (text) => { const t = parse(text); return [t.delimiter, t.transposed, t.rows.map((r) => r.map((c) => c.v.trim()))]; };
  assert.deepEqual(list('1,5, 2,5, 3,5'), [',', true, [['1,5'], ['2,5'], ['3,5']]]);
  assert.deepEqual(list('1,5, 2, -3,25, 4,'), [',', true, [['1,5'], ['2'], ['-3,25'], ['4'], ['']]]);
  assert.deepEqual(list('1,234.56, 2,500.00, 3'), [',', true, [['1,234.56'], ['2,500.00'], ['3']]]);
  assert.deepEqual(list('mesto, a, b\nKošice, 1,5, 2,5\nŽilina, 3, 4,5'),
    [',', false, [['mesto', 'a', 'b'], ['Košice', '1,5', '2,5'], ['Žilina', '3', '4,5']]]);
  assert.deepEqual(list('Nadpis\n1,5, 2,5\n3,5, 4,5')[2], [['Nadpis'], ['1,5', '2,5'], ['3,5', '4,5']]);
  assert.deepEqual(parse('1,5, 2,5, 3,5', ','), parse('1,5, 2,5, 3,5'));
  // zoznamy celých čísel a obyčajné CSV
  assert.deepEqual(list('1, 2, 3'), [',', true, [['1'], ['2'], ['3']]]);
  assert.deepEqual(list('1,2,3'), [',', true, [['1'], ['2'], ['3']]]);
  assert.deepEqual(list('Košice, SR,5,12\nBrno, ČR,7,15')[2], [['Košice', 'SR', '5', '12'], ['Brno', 'ČR', '7', '15']]);
  assert.deepEqual(list('"Novák, Ján",5,12\n"Malý, Peter",7,15')[2], [['Novák, Ján', '5', '12'], ['Malý, Peter', '7', '15']]);
  // bodkočiarka
  assert.deepEqual(list('1,5; 2,5'), [';', false, [['1,5', '2,5']]]);
  assert.deepEqual(list('1,5; 2,5; 3,5'), [';', true, [['1,5'], ['2,5'], ['3,5']]]);
});

// ---- Medzery ----

test('čísla oddelené medzerami sa delia v celom súbore rovnako', () => {
  const t = read('medzery.txt');
  assert.equal(t.delimiter, 'space');
  assert.deepEqual(t.values, [['12', '7', '305'], ['8', '1', '44'], ['1', '234', '567'], ['96', '5', '12']]);
  assert.deepEqual(auto('12,5 13,7\n1,5 2,5'), ['space', false, [['12,5', '13,7'], ['1,5', '2,5']]]);
  assert.deepEqual(auto('x  y\n1  20\n3   40'), ['space', false, [['x', 'y'], ['1', '20'], ['3', '40']]]);
});

test('medzera ako oddeľovač tisícov a text sa nedelia', () => {
  assert.deepEqual(auto('1 234\n5 678 901\n1 234,56'), ['none', false, [['1 234'], ['5 678 901'], ['1 234,56']]]);
  assert.deepEqual(auto('1 234\n5 678\n12 34'), ['none', false, [['1 234'], ['5 678'], ['12 34']]]);
  assert.deepEqual(auto('Nový Zéland 5\nCookove ostrovy 7'), ['none', false, [['Nový Zéland 5'], ['Cookove ostrovy 7']]]);
});

test('pevná medzera vnútri čísla nie je oddeľovač', () => {
  assert.deepEqual(auto('1\u00a0234 5\u00a0678\n12\u00a0000 7'), ['space', false, [['1\u00a0234', '5\u00a0678'], ['12\u00a0000', '7']]]);
});

// ---- Jeden riadok čísel ----

test('AK-7 jediný riadok čísel sa zmení na stĺpec', () => {
  const t = read('jeden-riadok.txt');
  assert.deepEqual([t.delimiter, t.transposed, t.values], ['space', true, [['100'], ['200'], ['300']]]);
  assert.deepEqual(auto('12,5 13,7 0'), ['space', true, [['12,5'], ['13,7'], ['0']]]);
  assert.deepEqual(auto('\n1;2;;3\n\n'), [';', true, [['1'], ['2'], [''], ['3']]]);
  assert.deepEqual(auto('1, 2, 3').slice(0, 2), [',', true]);
  assert.deepEqual(auto('Suma\t1\t2\t3'), ['\t', true, [['Suma'], ['1'], ['2'], ['3']]]);
});

test('menej než tri čísla v riadku alebo viac riadkov sa neotáča', () => {
  assert.deepEqual(auto('1;2'), [';', false, [['1', '2']]]);
  assert.deepEqual(auto('a;b;1;2'), [';', false, [['a', 'b', '1', '2']]]);
  assert.equal(parse('1;2;3\n4;5;6').transposed, false);
});

// ---- Riadky a hlavička ----

test('prázdne riadky sa zachovajú, takže index + 1 je číslo riadka', () => {
  const t = read('prazdne-riadky.csv');
  assert.deepEqual(t.values, [[], [], ['kód', 'suma'], ['a', '5'], [], ['b', '7'], ['', ''], []]);
  assert.equal(detectHeader(t.rows), true);
});

test('prázdny text a text z medzier', () => {
  assert.deepEqual(parse(''), { rows: [], delimiter: 'none', transposed: false });
  assert.deepEqual(parse('\ufeff').rows, []);
  assert.deepEqual(parse('  \n\t\n').rows, [[], []]);
  assert.equal(detectHeader([]), false);
  assert.equal(detectHeader([[], []]), false);
});

test('detectHeader: text nad číslami, nie čísla ani samý text', () => {
  const header = (text) => detectHeader(parse(text).rows);
  assert.equal(header('Suma\n12,5\n3'), true);
  assert.equal(header('Suma\n0\n0'), true);
  assert.equal(header('12,5\n3'), false);
  assert.equal(header('a;1\nb;2'), false);
  assert.equal(header('a;b\nc;d'), false);
  assert.equal(header('Suma'), false);
});

test('detectHeader pozná typy buniek z XLSX a znesie diery', () => {
  const s = { t: 's', v: 'Suma' }, n = { t: 'n', v: '5' }, d = { t: 'd', v: '45000' };
  assert.equal(detectHeader([[s], [n]]), true);
  assert.equal(detectHeader([[s], [d]]), false);
  assert.equal(detectHeader([[n], [n]]), false);
  assert.equal(detectHeader([[, s], [, n]]), true);
});

test('detectHeader: roky v hlavičke', () => {
  const header = (text) => detectHeader(parse(text).rows);
  // malé tabuľky
  assert.equal(header('Krajina;2022;2023\nSlovensko;5400;5430'), true);
  assert.equal(header('Krajina;2022;2023\nSlovensko;5400;5430\nČesko;10500;10800'), true);
  assert.equal(header('Krajina;2022;2023\nA;5400;\nB;10500;'), true, 'prázdny stĺpec pod rokom');
  // väčšia tabuľka, v ktorej niekoľko hodnôt náhodou vyzerá ako rok
  const body = Array.from({ length: 30 }, (_, i) => `K${i};${1700 + i * 50};${i * 900}`).join('\n');
  assert.equal(header(`Krajina;2022;2023\n${body}`), true);
  // dátové riadky
  assert.equal(header('Slovensko;2022;5400\nČesko;2022;10500'), false);
  assert.equal(header('Slovensko;2022;5400\nČesko;2022;10500\nPoľsko;2021;36800'), false);
  assert.equal(header('Slovensko;2022;1999\nČesko;2021;10500\nPoľsko;2020;36800'), false);
  // bez textu a mimo rozsahu rokov
  assert.equal(header('2021;2022\n5;7'), false);
  assert.equal(header('Krajina;1799\nA;5'), false);
  assert.equal(header('Krajina;2101\nA;5'), false);
  assert.equal(header('Krajina;1800;2100\nA;5;6'), true);
  assert.equal(header('Krajina;2022,5\nA;5'), false);
  // bunky z XLSX
  const s = (v) => ({ t: 's', v }), n = (v) => ({ t: 'n', v });
  assert.equal(detectHeader([[s('Krajina'), n('2022')], [s('A'), n('5400')]]), true);
  assert.equal(detectHeader([[s('A'), n('2022')], [s('B'), n('2023')]]), false);
});

// ---- Nadpis, poznámky a odlišný riadok ----

const { headerRow } = BF.table;
const head = (t) => t.rows[headerRow(t.rows)].map((c) => c.v);

test('nadpis a poznámky okolo malej tabuľky', () => {
  let t = read('nadpis-poznamky.csv');
  assert.deepEqual([t.encoding, t.delimiter, detectHeader(t.rows), headerRow(t.rows)], ['windows-1250', ';', true, 3]);
  assert.deepEqual(head(t), ['Kraj', '2022', '2023']);
  t = read('nadpis-ciarka.csv');
  assert.deepEqual([t.delimiter, detectHeader(t.rows), headerRow(t.rows)], [',', true, 1]);
  t = parse('Nadpis\nKraj;Suma\nA;5');
  assert.deepEqual([t.delimiter, detectHeader(t.rows), headerRow(t.rows)], [';', true, 1]);
  t = parse('Nadpis nad číslami\nx y\n1 20\n3 40\n5 61\nZdroj: vlastný');
  assert.deepEqual([t.delimiter, detectHeader(t.rows), head(t)], ['space', true, ['x', 'y']]);
});

test('jeden odlišný riadok v malom súbore', () => {
  const t = read('kratky-riadok.csv');
  assert.deepEqual([t.delimiter, detectHeader(t.rows), headerRow(t.rows)], [';', true, 0]);
  assert.deepEqual(t.values[2], ['FA2', 'Beta']);
  assert.equal(parse('a|1\nb|2\nc|3|x\nd|4\ne|5').delimiter, '|');
  assert.equal(parse('a;1\nb\nc\nd;4\ne;5').delimiter, 'none', 'dva odlišné vnútri sú priveľa');
});

test('miernejšie pravidlo nerozdelí text ani desatinné čísla', () => {
  assert.equal(read('text-s-ciarkami.txt').delimiter, 'none');
  for (const text of [
    'Ahoj, svet.\nDruhá veta.\nTretia, veta.',
    'Cena bola 12,5 EUR\nPotom 7,5 EUR\nKoniec.',
    '12,5\ntext a text\nKošice, SR',
    'Výdavky, EUR\n12,5\n7,25',
    'Výdavky, obec, v EUR\n12,5\n7,25\n3,5',
    'Suma\n12,5\n7,25\nPriemer, približne, 9',
    'Nadpis\n12,5\n7,25\n1 234,5\nZdroj',
    'Prvá veta\n12 34\nDruhá veta\nTretia veta',
  ]) assert.equal(parse(text).delimiter, 'none', text);
  assert.equal(parse('mesto, suma\nKošice, 5\nŽilina, 7').delimiter, ',');
  assert.equal(parse('Nadpis\nid,suma\n1,5\n2,7').delimiter, ',');
  assert.equal(parse('Nadpis\n100,200,300\n400,500,600').delimiter, ',');
});

test('headerRow: širší nadpis, užšia hlavička, riadky bez hlavičky', () => {
  const row = (text) => { const { rows } = parse(text); return [headerRow(rows), detectHeader(rows)]; };
  assert.deepEqual(row('Predaj, SR, 2023, v EUR\nkraj,suma\nA,5\nB,6'), [1, true]);
  assert.deepEqual(row('Nadpis;;\n;;\nKraj;Suma;Kusy\nA;5;1\nB;6;2'), [2, true]);
  assert.deepEqual(row(';Suma\nA;5\nB;6'), [0, true]);
  assert.deepEqual(row('Suma;\n5;5\n6;6'), [0, true]);
  assert.deepEqual(row('Kraj;Suma;Poznámka\nA;5;\nB;6;\nC;7;x'), [0, true]);
  assert.deepEqual(row('A;5\nB;6'), [0, false]);
  assert.deepEqual(row('Suma\n5\n6'), [0, true]);
  assert.equal(headerRow([]), -1);
  // XLSX: nadpis v A1, diery v riadkoch
  const s = (v) => ({ t: 's', v }), n = (v) => ({ t: 'n', v });
  const sheet = [[s('Nadpis')], [], [, s('Kraj'), s('Suma')], [, s('A'), n('5')], [, s('B'), n('6')]];
  assert.deepEqual([headerRow(sheet), detectHeader(sheet)], [2, true]);
});

// ---- Strop veľkosti ----

test('strop 5 000 000 buniek platí počas čítania', () => {
  const MAX = 5000000;
  const tooLarge = (error) => error instanceof BF.Err && error.code === 'sheet_too_large';
  assert.equal(parse('\n'.repeat(MAX), 'none').rows.length, MAX);
  assert.throws(() => parse('\n'.repeat(MAX + 1), 'none'), tooLarge, 'prázdne riadky');
  assert.throws(() => parse('1\n'.repeat(25000000)), tooLarge, 'riadky s jednou bunkou');
  assert.throws(() => parse('1;2\n'.repeat(MAX / 2 + 1)), tooLarge, 'viac buniek v riadku');
  assert.throws(() => parse(';'.repeat(MAX)), tooLarge, 'jeden široký riadok');
  assert.throws(() => parse('1 2 3\n'.repeat(2000000)), tooLarge, 'delenie medzerou');
});

test('opakované čítanie s rozpoznaným oddeľovačom dá to isté', () => {
  for (const file of fs.readdirSync(path.join(ROOT, 'tests/fixtures/csv'))) {
    const { text } = decode(bytes(file));
    const first = parse(text);
    assert.deepEqual(parse(text, first.delimiter), first, file);
  }
});

// ---- Rýchlosť (podklad pre AK-15) ----

test('100 000 riadkov: žiadny vzor vstupu nie je kvadraticky pomalý', () => {
  const make = (line) => Array.from({ length: 100000 }, (_, i) => line(i)).join('\n');
  const cases = {
    'päť stĺpcov': make((i) => `${i};Krajina ${i};${i * 7},25;"a;b";2024`),
    'jeden stĺpec': make((i) => `${i},5`),
    'medzery': make((i) => `${i} ${i * 3} 7`),
    'úvodzovky bez páru': make((i) => `"abc;${i}`),
    'zdvojené úvodzovky bez konca': `"${make(() => '""x;1')}`,
    'len text': make((i) => `slovo ${i} a`),
    'desatinné v zozname': make((i) => `${i},5, ${i},25`),
  };
  for (const [name, text] of Object.entries(cases)) {
    const start = performance.now();
    const { rows } = parse(text);
    detectHeader(rows);
    const ms = performance.now() - start;
    assert.equal(rows.length, 100000, name);
    assert.ok(ms < 3000, `${name}: ${ms.toFixed(0)} ms`);
  }
});
