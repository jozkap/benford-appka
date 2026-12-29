// Vstupy pre e2e testy. Súbory sa skladajú v pamäti; očakávané hodnoty sú z tests/reference/reference.json
// alebo spočítané tu, nikdy nie prevzaté z appky.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { book, sst, styles } = require('../make-xlsx');

const TESTS = path.resolve(__dirname, '../..');
const reference = JSON.parse(fs.readFileSync(path.join(TESTS, 'reference/reference.json'), 'utf8'));

// Súbor v tvare, ktorý berie setInputFiles aj helpers.drop().
const file = (name, content) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(content) });
const fixture = (relative, name = path.basename(relative)) => file(name, fs.readFileSync(path.join(TESTS, 'fixtures', relative)));
const dataset = (name, as = `${name}.txt`) => file(as, fs.readFileSync(path.join(TESTS, 'reference/datasets', `${name}.txt`)));

// Prvá číslica jednoduchého kladného zápisu (0.0123 -> 1).
const firstDigit = (raw) => Number(/[1-9]/.exec(raw)[0]);

// Mocniny 2 ako celé čísla bez zaokrúhlenia.
const powers = (n, from = 1) => Array.from({ length: n }, (_, i) => String(2n ** BigInt(from + i)));

// CSV so stĺpcami Názov;Suma;Kus: 130 hodnôt, 120 súm začína jednotkou, 10 trojkou, žiadna deviatkou.
// Prvý údaj je na riadku 2, lebo riadok 1 je hlavička.
const uctyRows = Array.from({ length: 130 }, (_, i) => ({
  row: i + 2, name: `Firma ${String(i + 1).padStart(3, '0')}`, sum: i % 13 === 12 ? `3${i},5` : `1${i},5`, pieces: 'ks',
}));
const ucty = file('ucty.csv', `Názov;Suma;Kus\n${uctyRows.map((r) => `${r.name};${r.sum};${r.pieces}`).join('\n')}\n`);

// Všetky dôvody vyradenia, ktoré môže mať textový súbor. row je riadok v súbore vrátane hlavičky.
const vyradene = {
  file: file('vyradene.csv', ['Kód;Suma', 'a;12,5', 'b;', 'c;neznáme', 'd;0', 'e;24.12.2024', 'f;1 234,5', 'g;0,00',
    'h;8,25', 'i;7', 'j;12 kg'].join('\n')),
  total: 10,
  used: 4,
  excluded: {
    empty: [{ row: 3, raw: '' }],
    text: [{ row: 4, raw: 'neznáme' }, { row: 11, raw: '12 kg' }],
    zero: [{ row: 5, raw: '0' }, { row: 8, raw: '0,00' }],
    date: [{ row: 6, raw: '24.12.2024' }],
  },
};

// Zošit: skrytý hárok, prázdnejší hárok a hárok so všetkými typmi buniek.
const cell = (ref, inner, attrs = '') => `<c r="${ref}"${attrs}>${inner}</c>`;
const v = (x) => `<v>${x}</v>`;
function zosit() {
  const rows = [
    cell('A1', v(0), ' t="s"') + cell('B1', '<is><t>Suma</t></is>', ' t="inlineStr"') + cell('C1', '<is><t>Podiel</t></is>', ' t="inlineStr"'),
    cell('A2', v(1), ' t="s"') + cell('B2', v(1234.5), ' s="1"') + cell('C2', v(0.25), ' s="2"'),
    cell('A3', v(1), ' t="s"') + cell('B3', `<f>B2*2</f>${v(2469)}`) + cell('C3', v(0.5), ' s="2"'),
    cell('A4', v(1), ' t="s"') + cell('B4', '<f>SUM(B2:B3)</f>'),
    cell('A5', v(1), ' t="s"') + cell('B5', v(45292), ' s="3"'),
    cell('A6', v(1), ' t="s"') + cell('B6', v(1), ' t="b"'),
    cell('A7', v(1), ' t="s"') + cell('B7', v('#DIV/0!'), ' t="e"'),
    cell('A8', v(1), ' t="s"') + cell('B8', v(37)),
  ];
  const xml = rows.map((r, i) => `<row r="${i + 1}">${r}</row>`).join('');
  const simple = (values) => ({ xml: `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${
    values}</sheetData></worksheet>` });
  return book([
    { name: 'Skryté', state: 'hidden', ...simple(`<row r="1">${cell('A1', v(9))}</row>`) },
    { name: 'Účty', ...simple(xml) },
    { name: 'Druhý', ...simple([51, 62, 73].map((x, i) => `<row r="${i + 1}">${cell(`A${i + 1}`, v(x))}</row>`).join('')) },
  ], {
    strings: sst('<si><t>Položka</t></si><si><t>Žltý kôň</t></si>'),
    style: styles({ 164: '#,##0.00\\ "€"' }, [0, 164, 10, 14]),
  });
}
const zositXlsx = file('zošit.xlsx', zosit());

module.exports = {
  TESTS, reference, file, fixture, dataset, firstDigit, powers, ucty, uctyRows, vyradene, zositXlsx,
};
