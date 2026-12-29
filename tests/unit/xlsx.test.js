'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, ROOT } = require('../helpers/bf');
const make = require('../fixtures/make-xlsx');

const BF = load('xlsx');
const { zip, zipParts, book, bookParts, worksheet, sst, styles, MAIN, HEAD } = make;

const fixture = (name) => new Uint8Array(fs.readFileSync(path.join(ROOT, 'tests/fixtures/xlsx', name)));
const open = (bytes) => BF.xlsx.open(new Uint8Array(bytes));
const readFirst = async (bytes) => (await open(bytes)).readSheet(0);
// Bunky ako text „typ:hodnota“, prázdna je ''.
const show = (rows) => rows.map((row) => row.map((c) => (c.t ? `${c.t}:${c.v}` : '')));
const readRows = async (rows, options) => show(await readFirst(book(rows, options)));
const fails = (promise, code) => assert.rejects(promise, (err) => {
  assert.ok(err instanceof BF.Err, String(err.stack));
  assert.equal(err.code, code);
  return true;
});

// ---------- celé súbory ----------

for (const name of ['typy.xlsx', 'typy-metoda0.xlsx', 'typy-descriptor.xlsx']) {
  test(`${name}: hárky, texty, čísla, dátumy, vzorce`, async () => {
    const book = await open(fixture(name));
    assert.deepEqual(book.sheets, [
      { name: 'Dáta & <čísla>', hidden: false },
      { name: 'Tajný', hidden: true },
      { name: 'Veľmi tajný', hidden: true },
    ]);
    assert.deepEqual(show(await book.readSheet(0)), [
      ['s:Krajina', 's:Suma'],
      ['s:Ľubo & Žofia', 'n:1234.5', 'n:0.125'],
      ['s:東京', 'd:2024-01-01', 'd:2024-01-01 12:00:00', 'd:06:00:00'],
      [],
      ['s:1 234,56', 'b:TRUE', 'e:#DIV/0!', 'n:-7.5'],
      ['n:2469', 'f:=SUM(B2:B3)', 'f:=C2', 's:Krajinax', '', 'n:3'],
    ]);
    // Poradie je podľa zoznamu hárkov: hárok s grafom medzi nimi nič neposunie.
    assert.deepEqual(show(await book.readSheet(1)), [['n:7']]);
    assert.deepEqual(await book.readSheet(2), []);
  });
}

test('súbor uložený skutočným LibreOffice', async () => {
  const book = await open(fixture('libreoffice.xlsx'));
  assert.deepEqual(book.sheets, [{ name: 'Účty 2024', hidden: false }, { name: 'Skrytý', hidden: true }]);
  const rows = show(await book.readSheet(0));
  assert.deepEqual(rows[0], ['s:Názov', 's:Suma', 's:Podiel', 's:Dátum', 's:Vzorec', 's:Rôzne']);
  assert.equal(rows.length, 21);
  for (let i = 1; i <= 20; i++) {
    const day = `2024-01-${String(i).padStart(2, '0')}`;
    assert.deepEqual(rows[i].slice(0, 5), [`s:Žltý kôň č. ${i}`, `n:${Number((i * 36.3).toFixed(2))}`,
      `n:${i / 100}`, `d:${day}`, `n:${Number((i * 72.6).toFixed(2))}`]);
  }
  assert.deepEqual(rows.slice(1, 10).map((row) => row[5] || ''), ['n:0.3', 'e:#DIV/0!', 'b:TRUE', 's:ab', '',
    's:1 234,56', 's:<img src=x onerror=1>', 's:dva\nriadky', 'd:18:00:00']);
  assert.deepEqual(show(await book.readSheet(1)), [[], [], [], [], ['', '', 'n:42']]);
});

test('každý chybný súbor má svoj kód', async () => {
  await fails(open([]), 'empty_file');
  await fails(open(fixture('hlavicka.xls')), 'xls_unsupported');
  await fails(open(fixture('libreoffice.xls')), 'xls_unsupported');
  await fails(open(fixture('hlavicka-sifrovany.xlsx')), 'password_protected');
  await fails(open(fixture('libreoffice-heslo.xlsx')), 'password_protected');
  await fails(open(fixture('dokument.docx')), 'type_unsupported');
  await fails(open(Buffer.from('PKB;rok\n1;2\n')), 'type_unsupported');
  await fails(open(fixture('orezany.xlsx')), 'xlsx_corrupt');
  await fails(open(zip([])), 'type_unsupported');
});

test('.xls, ktorý slovo EncryptedPackage má iba v bunke, nie je šifrovaný', async () => {
  const xls = Buffer.concat([make.ole(['Root Entry', 'Workbook']), Buffer.alloc(512)]);
  xls.write('EncryptedPackage', 1024, 'utf16le');
  await fails(open(xls), 'xls_unsupported');
});

test('zmenená číslica v poškodenom súbore sa nevydáva za dáta', async () => {
  const book = await open(fixture('poskodeny.xlsx'));
  await fails(book.readSheet(0), 'xlsx_corrupt');
  assert.deepEqual(show(await book.readSheet(1)), [['n:7']]);
});

// ---------- ZIP ----------

test('ZIP s komentárom, veľkými písmenami a spätnými lomkami v názvoch', async () => {
  const parts = bookParts('<row r="1"><c r="A1"><v>5</v></c></row>');
  const files = Object.entries(parts).map(([name, data]) => ({ name: name.replace(/\//g, '\\').toUpperCase(), data }));
  assert.deepEqual(show(await readFirst(zip(files, { comment: 'PK komentár' }))), [['n:5']]);
});

test('nepodporované a poškodené položky ZIP', async () => {
  const parts = bookParts('<row r="1"><c r="A1"><v>5</v></c></row>');
  const sheet = 'xl/worksheets/sheet1.xml';
  const withSheet = (options) => readFirst(zipParts(parts, (name) => (name === sheet ? options : {})));
  await fails(withSheet({ declaredMethod: 12 }), 'xlsx_corrupt');
  await fails(withSheet({ flags: 1 }), 'password_protected');
  await fails(withSheet({ declaredSize: 0xffffffff }), 'xlsx_corrupt');       // Zip64
  await fails(withSheet({ declaredSize: 10 }), 'xlsx_corrupt');
  await fails(withSheet({ declaredSize: 100000 }), 'xlsx_corrupt');
  await fails(withSheet({ crc: 1 }), 'xlsx_corrupt');
  await fails(withSheet({ method: 0, declaredMethod: 8 }), 'xlsx_corrupt');   // neplatný deflate
  const zip64 = zipParts(parts);
  zip64.writeUInt16LE(0xffff, zip64.length - 12);
  await fails(open(zip64), 'xlsx_corrupt');
});

test('chýbajúca časť zošita', async () => {
  const parts = bookParts('<row r="1"><c r="A1"><v>5</v></c></row>', { strings: sst(''), style: styles({}, [0]) });
  for (const name of ['xl/_rels/workbook.xml.rels', 'xl/worksheets/sheet1.xml', 'xl/sharedStrings.xml', 'xl/styles.xml']) {
    const { [name]: _, ...rest } = parts;
    await fails(readFirst(zipParts(rest)), 'xlsx_corrupt');
  }
  const { 'xl/workbook.xml': _, ...noBook } = parts;
  await fails(open(zipParts(noBook)), 'type_unsupported');
});

test('súbor skrátený alebo zmenený kdekoľvek skončí chybou BF.Err alebo správnymi dátami', async () => {
  const good = fixture('typy.xlsx');
  const expected = show(await readFirst(good));
  const attempt = async (bytes, what) => {
    try {
      assert.deepEqual(show(await readFirst(bytes)), expected, what);
    } catch (err) {
      if (!(err instanceof BF.Err)) throw new Error(what, { cause: err });
    }
  };
  for (let length = 0; length < good.length; length += 13) await attempt(good.slice(0, length), `dĺžka ${length}`);
  for (let at = 0; at < good.length; at += 7) {
    const bytes = good.slice();
    bytes[at] ^= 0x15;
    await attempt(bytes, `bajt ${at}`);
  }
});

// ---------- stropy ----------

test('zip bomba: ohlásených viac než 300 MB', async () => {
  const parts = bookParts('<row r="1"><c r="A1"><v>5</v></c></row>');
  const bomb = zipParts(parts, (name) => (name.includes('sheet1') ? { declaredSize: 301 * 1024 * 1024 } : {}));
  await fails(readFirst(bomb), 'sheet_too_large');
});

test('zip bomba: klamlivá veľkosť sa zastaví hneď po jej prekročení', async () => {
  const parts = bookParts({ name: 'x', xml: worksheet('<row></row>'.repeat(20000000)) });   // 220 MB, zbalených asi 0,6 MB
  const bomb = zipParts(parts, (name) => (name.includes('sheet1') ? { declaredSize: 50000 } : {}));
  const start = performance.now();
  await fails(readFirst(bomb), 'xlsx_corrupt');
  assert.ok(performance.now() - start < 1000, `trvalo ${performance.now() - start} ms`);
});

test('strop 5 000 000 miest počíta aj prázdne miesta v riadku', async () => {
  const wide = (count) => Array.from({ length: count }, (_, i) => `<row r="${i + 1}"><c r="XFD${i + 1}"><v>1</v></c></row>`).join('');
  assert.equal((await readFirst(book(wide(305)))).length, 305);   // 305 * 16384 = 4 997 120
  await fails(readFirst(book(wide(306))), 'sheet_too_large');
});

test('strop 1000 hárkov: viac by zahltilo výber v importe', async () => {
  const sheets = (count) => zipParts({ ...bookParts('<row r="1"><c r="A1"><v>5</v></c></row>'),
    'xl/workbook.xml': `${HEAD}<workbook ${MAIN} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${
      '<sheet name="H" sheetId="1" r:id="rId1"/>'.repeat(count)}</sheets></workbook>` });
  assert.equal((await open(sheets(1000))).sheets.length, 1000);
  await fails(open(sheets(1001)), 'sheet_too_large');
  await fails(open(sheets(2_000_000)), 'sheet_too_large');
});

test('naformátované prázdne bunky nič nezaberú', async () => {
  const rows = Array.from({ length: 50000 }, (_, i) => `<row r="${i + 1}"><c r="XFD${i + 1}" s="0"/></row>`).join('');
  assert.deepEqual(await readFirst(book(rows)), []);
});

test('nezmyselne dlhý kus XML a zlé atribúty nezablokujú čítanie', async () => {
  const start = performance.now();
  const long = 'a'.repeat(3000000);
  await fails(readFirst(book(`<row r="1"><c r="A1"><v>${'1'.repeat(3000000)}</v></c></row>`)), 'xlsx_corrupt');
  await fails(readFirst(book(`<row ${long}`)), 'xlsx_corrupt');
  await fails(readFirst(book(`<row ${'a '.repeat(400000)}/>`.replace('/>', '=/>'))), 'xlsx_corrupt');
  assert.deepEqual(await readRows(`<row r="1"><c r="A1"><v>${'1'.repeat(900000)}x</v></c></row>`).then((r) => r[0][0].length), 900003);
  assert.ok(performance.now() - start < 3000, `trvalo ${performance.now() - start} ms`);
});

// ---------- XML ----------

test('predpona menného priestoru, CDATA, entity, komentáre, apostrofy a > v atribúte', async () => {
  const parts = bookParts([{ name: 'x', xml: '' }]);
  parts['xl/workbook.xml'] = parts['xl/workbook.xml'].replace('name="x"', "name='a>b &quot;c&#x161;&quot;'");
  parts['xl/worksheets/sheet1.xml'] = '<?xml version="1.0"?><!-- <c> --><x:worksheet xmlns:x="u"><x:sheetData>\r\n'
    + '<x:row r="1" ><x:c r=\'A1\' t="inlineStr"><x:is><x:t><![CDATA[<b> & ]]>&lt;&#65;&#x1F600;&nbsp;</x:t></x:is></x:c>'
    + '<x:c r="B1"><!-- 9 --><x:v>1<!-- 2 -->3</x:v></x:c></x:row></x:sheetData></x:worksheet>';
  const book = await open(zipParts(parts));
  assert.equal(book.sheets[0].name, 'a>b "cš"');
  assert.deepEqual(show(await book.readSheet(0)), [['s:<b> & <A\u{1F600}&nbsp;', 'n:13']]);
});

test('XML v UTF-16', async () => {
  const parts = bookParts('<row r="1"><c r="A1" t="str"><v>ľščť</v></c></row>');
  parts['xl/worksheets/sheet1.xml'] = Buffer.from(`\ufeff${parts['xl/worksheets/sheet1.xml']}`, 'utf16le');
  assert.deepEqual(show(await readFirst(zipParts(parts))), [['s:ľščť']]);
});

test('text rozdelený medzi dávky rozbaľovania sa nestratí', async () => {
  const strings = Array.from({ length: 20000 }, (_, i) => `čučoriedka ${i} &amp; ďalšie`);
  const rows = strings.map((_, i) => `<row r="${i + 1}"><c r="A${i + 1}" t="s"><v>${i}</v></c></row>`).join('');
  const got = await readFirst(book(rows, { strings: sst(strings.map((s) => `<si><t>${s}</t></si>`).join('')) }));
  assert.deepEqual(got.map((row) => row[0].v), strings.map((s) => s.replace('&amp;', '&')));
});

test('DTD, neuzavreté XML a hárok bez sheetData sú poškodený súbor', async () => {
  const sheet = (xml) => readFirst(book({ name: 'x', xml }));
  await fails(sheet(`<!DOCTYPE x [<!ENTITY a "aaa">]><worksheet ${MAIN}><sheetData/></worksheet>`), 'xlsx_corrupt');
  await fails(sheet(`${HEAD}<worksheet ${MAIN}><sheetData><row r="1"><c r="A1"><v>1</v></c>`), 'xlsx_corrupt');
  await fails(sheet(`${HEAD}<worksheet ${MAIN}><sheetData><row><c><v>1</vv></c> 2</row></sheetData></worksheet>`), 'xlsx_corrupt');
  await fails(sheet(`${HEAD}<worksheet ${MAIN}/>`), 'xlsx_corrupt');
  await fails(sheet(''), 'xlsx_corrupt');
  assert.deepEqual(await sheet(`${HEAD}<worksheet ${MAIN}><sheetData/></worksheet>`), []);
});

test('zošit len s grafom nemá čísla', async () => {
  await fails(open(book({ name: 'G', type: 'chartsheet', xml: '<chartsheet/>' })), 'no_numbers');
});

test('cesty hárkov: absolútna, s .., workbook2.xml', async () => {
  const parts = bookParts('<row><c><v>5</v></c></row>');
  const rels = parts['xl/_rels/workbook.xml.rels'];
  for (const target of ['/xl/worksheets/sheet1.xml', '../xl/./worksheets/sheet1.xml', 'worksheets/sheet%31.xml']) {
    const moved = { ...parts, 'xl/_rels/workbook.xml.rels': rels.replace('worksheets/sheet1.xml', target) };
    assert.deepEqual(show(await readFirst(zipParts(moved))), [['n:5']], target);
  }
  const { 'xl/workbook.xml': main, 'xl/_rels/workbook.xml.rels': mainRels, ...rest } = parts;
  const second = { ...rest, 'xl/workbook2.xml': main, 'xl/_rels/workbook2.xml.rels': mainRels };
  assert.deepEqual(show(await readFirst(zipParts(second))), [['n:5']]);
});

// ---------- bunky ----------

test('chýbajúce atribúty r', async () => {
  assert.deepEqual(await readRows('<row><c><v>1</v></c><c><v>2</v></c></row><row r="4"><c><v>3</v></c><c r="D4"><v>4</v></c><c><v>5</v></c></row><row><c><v>6</v></c></row>'),
    [['n:1', 'n:2'], [], [], ['n:3', '', '', 'n:4', 'n:5'], ['n:6']]);
});

test('odkaz mimo hárka je poškodený súbor', async () => {
  for (const ref of ['XFE1', 'A0', 'A1048577', '12', 'A', 'AAAAAAAA1', 'A1x']) {
    await fails(readFirst(book(`<row r="1"><c r="${ref}"><v>1</v></c></row>`)), 'xlsx_corrupt');
  }
  await fails(readFirst(book('<row r="1"><c r="A1" t="s"><v>3</v></c></row>', { strings: sst('<si><t>a</t></si>') })), 'xlsx_corrupt');
  assert.equal((await readFirst(book('<row r="1048576"><c r="A1048576"><v>1</v></c></row>'))).length, 1048576);
});

test('čísla sa zaokrúhlia na 15 platných číslic', async () => {
  const cases = {
    '2.9999999999999996': '3', '36.299999999999997': '36.3', '0.30000000000000004': '0.3', '-0.1': '-0.1',
    '1.2345E-2': '0.012345', '1E3': '1000', '1.2300000000000001E+25': '1.23e+25', ' 7 ': '7', '1.7976931348623157E308': '1.7976931348623157e+308',
    '5E-324': '5e-324', '123456789012345678': '123456789012346000', '0': '0',
  };
  const rows = Object.keys(cases).map((v) => `<row><c><v>${v}</v></c></row>`).join('');
  assert.deepEqual((await readRows(rows)).map((r) => r[0]), Object.values(cases).map((v) => `n:${v}`));
  // Čo nie je konečné číslo, nesmie sa tváriť ako číslo.
  assert.deepEqual(await readRows('<row><c><v>NaN</v></c><c><v>0x10</v></c><c><v>1E999</v></c></row>'), [['s:NaN', 's:0x10', 's:1E999']]);
});

test('zaokrúhlenie nemení číslice, ktoré vidí BF.numbers.fromDouble', async () => {
  let seed = 1;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const values = Array.from({ length: 5000 }, () => (random() + 1e-9) * 10 ** Math.floor(random() * 40 - 20));
  const rows = await readFirst(book(values.map((v) => `<row><c><v>${v}</v></c></row>`).join('')));
  values.forEach((v, i) => assert.equal(Number(rows[i][0].v).toExponential(14), v.toExponential(14)));
});

test('dátumové formáty', async () => {
  const custom = {
    164: 'yyyy\\-mm\\-dd', 165: 'General "dní"', 166: '#,##0.00\\ [$Sk-41B]', 167: '[Red]0', 168: '[mm]:ss', 169: '[h]',
    170: '_-* #,##0.00\\ _s_-', 171: '0.00E+00', 172: 'mmm', 173: '[$-F800]dddd', 14: '0.0',
  };
  const isDate = { 0: false, 1: false, 9: false, 14: false, 15: true, 22: true, 44: false, 45: true, 49: false, 57: true,
    164: true, 165: false, 166: false, 167: false, 168: true, 169: true, 170: false, 171: false, 172: true, 173: true };
  const ids = Object.keys(isDate);
  const rows = ids.map((_, i) => `<row><c s="${i}"><v>45000</v></c></row>`).join('') + '<row><c s="99"><v>45000</v></c></row>';
  const got = (await readRows(rows, { style: styles(custom, ids) })).map((r) => r[0][0]);
  assert.deepEqual(got, [...ids.map((id) => (isDate[id] ? 'd' : 'n')), 'n']);
});

test('hodnoty dátumov v oboch systémoch', async () => {
  const cell = (v) => `<row><c s="0"><v>${v}</v></c></row>`;
  const style = styles({}, [14]);
  const values = [0.5, 1, 59, 60, 61, 45351.75, 2958465, -1, 99999999];
  assert.deepEqual((await readRows(values.map(cell).join(''), { style })).map((r) => r[0]),
    ['d:12:00:00', 'd:1900-01-01', 'd:1900-02-28', 'd:1900-02-29', 'd:1900-03-01', 'd:2024-02-29 18:00:00', 'd:9999-12-31', 'd:-1', 'd:99999999']);
  assert.deepEqual(await readRows(cell(0) + cell(43889), { style, workbookPr: '<workbookPr date1904="1"/>' }),
    [['d:1904-01-01'], ['d:2024-02-29']]);
  assert.deepEqual(await readRows('<row><c t="d"><v>2024-05-06</v></c></row>'), [['d:2024-05-06']]);
});

test('texty: _xHHHH_, medzery, prázdny text, fonetika v inlineStr', async () => {
  const strings = sst('<si><t>a_x000D_b _x005F_x000D_</t></si><si><t xml:space="preserve">  x </t></si><si><t/></si><si/>');
  assert.deepEqual(await readRows('<row><c t="s"><v>0</v></c><c t="s"><v>1</v></c><c t="s"><v>2</v></c><c t="s"><v>3</v></c>'
    + '<c t="inlineStr"><is><t>漢</t><rPh sb="0" eb="1"><t>kan</t></rPh></is></c></row>', { strings }),
  [['s:a\rb _x000D_', 's:  x ', '', '', 's:漢']]);
});

test('vzorce: zdieľaný bez textu, logický a chybový výsledok', async () => {
  assert.deepEqual(await readRows('<row><c><f t="shared" si="0"/></c><c><f t="shared" si="0"/><v>4</v></c>'
    + '<c t="b"><f>A1=1</f><v>0</v></c><c t="e"><f>1/0</f><v>#DIV/0!</v></c></row>'), [['f:=', 'n:4', 'b:FALSE', 'e:#DIV/0!']]);
});

test('značky za sheetData sa neberú ako bunky', async () => {
  const xml = worksheet('<row r="1"><c r="A1"><v>1</v></c></row>')
    .replace('</worksheet>', '<extLst><ext><row r="9"><c r="A9"><v>9</v></c></row></ext></extLst></worksheet>');
  assert.deepEqual(show(await readFirst(book({ name: 'x', xml }))), [['n:1']]);
});

test('vstup sa nezmení, hárky sa dajú čítať súbežne aj opakovane, neznámy index je chyba', async () => {
  const bytes = fixture('typy.xlsx');
  const copy = bytes.slice();
  // Bajty uprostred väčšieho bufferu.
  const shifted = new Uint8Array(bytes.length + 7);
  shifted.set(bytes, 5);
  const wb = await BF.xlsx.open(shifted.subarray(5, 5 + bytes.length));
  const [a, b, c] = await Promise.all([wb.readSheet(0), wb.readSheet(1), wb.readSheet(0)]);
  assert.deepEqual(a, c);
  assert.deepEqual(show(b), [['n:7']]);
  await assert.rejects(wb.readSheet(3), RangeError);
  await open(bytes);
  assert.deepEqual(bytes, copy);
});

// ---------- rýchlosť ----------

test('100 000 riadkov po 4 bunkách sa prečíta do 5 s', async (t) => {
  const strings = Array.from({ length: 100000 }, (_, i) => `<si><t>Položka ${i}</t></si>`).join('');
  let rows = '';
  for (let r = 1; r <= 100000; r++) {
    rows += `<row r="${r}" spans="1:4"><c r="A${r}" t="s"><v>${r - 1}</v></c><c r="B${r}" s="0"><v>${r * 1.1}</v></c>`
      + `<c r="C${r}" s="1"><v>${r}</v></c><c r="D${r}"><f>B${r}*2</f><v>${r * 2.2}</v></c></row>`;
  }
  const bytes = book(rows, { strings: sst(strings), style: styles({}, [0, 14]) });
  const start = performance.now();
  const got = await readFirst(bytes);
  const ms = Math.round(performance.now() - start);
  t.diagnostic(`${ms} ms, ${(bytes.length / 1e6).toFixed(1)} MB`);
  assert.equal(got.length, 100000);
  assert.deepEqual(show([got[99999]]), [['s:Položka 99999', 'n:110000', 'd:2173-10-14', 'n:220000']]);
  assert.ok(ms < 5000);
});
