'use strict';
// AK-19: tie isté súbory dajú vo všetkých piatich návrhoch rovnaké hodnoty. Beží len v projektoch rozcestnik-*.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect, TESTS, DIGITS } = require('./helpers');
const { reference, file, dataset } = require('../fixtures/e2e/data');
const { book, worksheet } = require('../fixtures/make-xlsx');
const { ROOT } = require('../helpers/bf');

const DESIGNS = ['1-rukopis', '2-laboratorium', '3-vyprava', '4-spis', '5-porovnavac'];
const NAMES = ['Účtovný doklad', 'Čiastka v €', 'Poznámka'];
// Vyradené hodnoty na konci: v každom súbore text, prázdna bunka a dve nuly.
const BAD = ['neuvedené', '', '0', '0'];
const EXCLUDED = { empty: 1, text: 1, zero: 2 };

const values = (name) => dataset(name).buffer.toString('utf8').trim().split('\n');
const rows = (name, write) => [NAMES, ...[...values(name).map(write), ...BAD].map((x, i) => [`Žltý kôň ${i + 1}`, x, 'ľšč'])];
const csv = (table) => table.map((r) => r.join(';')).join('\r\n');

// Najmenší zápis windows-1250; neznámy znak je chyba testu.
const CP1250 = { Č: 0xc8, č: 0xe8, ľ: 0xbe, š: 0x9a, ž: 0x9e, Ž: 0x8e, ť: 0x9d, ň: 0xf2, '€': 0x80 };
const cp1250 = (text) => Buffer.from([...text].map((c) => {
  if (c in CP1250) return CP1250[c];
  if (c.charCodeAt(0) < 0x80 || 'áéíóôúýÚ'.includes(c)) return c.charCodeAt(0);
  throw new Error(`Znak ${c} nie je v tabuľke windows-1250`);
}));

function xlsx(name) {
  const cell = (x, ref) => (x === '' ? '' : /^-?\d+(?:\.\d+)?$/.test(x) ? `<c r="${ref}"><v>${x}</v></c>`
    : `<c r="${ref}" t="inlineStr"><is><t>${x}</t></is></c>`);
  return book([
    { name: 'Úvod', xml: worksheet('<row r="1"><c r="A1"><v>7</v></c></row>') },
    { name: 'Účty', xml: worksheet(rows(name, (x) => x).map((r, i) => `<row r="${i + 1}">${
      r.map((x, c) => cell(x, `${'ABC'[c]}${i + 1}`)).join('')}</row>`).join('')) },
  ]);
}

const comma = (x) => x.replace('.', ',');
const FILES = [
  { title: 'CSV v UTF-8', name: 'faktury', upload: file('faktúry.csv', csv(rows('faktury', comma))) },
  { title: 'CSV vo windows-1250', name: 'platby', upload: file('platby.csv', cp1250(csv(rows('platby', comma)))) },
  { title: 'XLSX, druhý hárok', name: 'nahodne', upload: file('náhodné.xlsx', xlsx('nahodne')), sheet: '1' },
];

const attribute = async (app, anchor, attr) => (await app.show(anchor)).getAttribute(attr);

// Všetky hodnoty, ktoré návrh ukazuje, ako text atribútov: rozdiel aj na poslednom mieste je rozdiel.
async function collect(app) {
  const got = {};
  for (const key of ['total', 'used', 'excluded']) got[`count-${key}`] = await attribute(app, `count-${key}`, 'data-value');
  for (const reason of Object.keys(EXCLUDED)) got[`excluded-${reason}`] = await attribute(app, `excluded-${reason}`, 'data-value');
  got.verdict = await attribute(app, 'verdict', 'data-code');
  await app.show('details-panel');
  got.warnings = (await app.page.locator('[data-testid^="warning-"]').filter({ visible: true })
    .evaluateAll((nodes) => nodes.map((n) => n.dataset.testid))).join(' ');
  for (const id of TESTS) {
    await app.selectTest(id);
    got[`digits-${id}`] = await app.get(`digits-${id}`).locator(`[data-testid^="digit-${id}-"]`)
      .evaluateAll((nodes) => nodes.map((n) => `${n.dataset.testid.split('-').pop()}:${n.dataset.count}${n.dataset.flag ? ` ${n.dataset.flag}` : ''}`));
    for (const key of ['skipped', 'chi2', 'df', 'p', 'mad', 'mad-chance']) got[`${key}-${id}`] = await attribute(app, `${key}-${id}`, 'data-value');
    for (const key of ['level', 'verdict']) got[`${key}-${id}`] = await attribute(app, `${key}-${id}`, 'data-code');
  }
  return got;
}

for (const { title, name, upload, sheet } of FILES) {
  test(`AK-19 päť návrhov, tie isté hodnoty: ${title}`, async ({ app }) => {
    test.setTimeout(150000);
    const results = {};
    for (const id of DESIGNS) {
      await test.step(id, async () => {
        await app.open(pathToFileURL(path.join(ROOT, 'navrhy', `${id}.html`)).href);
        await app.import(upload);
        if (sheet) await app.get('import-sheet').selectOption(sheet);
        await expect(app.get('import-column').locator('option:checked')).toContainText(NAMES[1]);
        await expect(app.get('import-preview'), 'kódovanie').toContainText('Žltý kôň 1');
        await app.confirm(upload.name);
        results[id] = await collect(app);
      });
    }

    // Prvý návrh sa porovná s referenciou, ostatné s prvým.
    const ref = reference.datasets[name];
    const first = results[DESIGNS[0]];
    expect(first).toMatchObject({
      'count-total': String(ref.n + BAD.length), 'count-used': String(ref.n), 'count-excluded': String(BAD.length),
      ...Object.fromEntries(Object.entries(EXCLUDED).map(([reason, n]) => [`excluded-${reason}`, String(n)])),
      verdict: ref.verdict.state,
      warnings: ref.heuristics.warnings.map((code) => `warning-${code}`).join(' '),
    });
    for (const id of TESTS) {
      const r = ref.results[id];
      expect(first[`digits-${id}`].map((x) => x.split(' ')[0])).toEqual(DIGITS[id].map((d, i) => `${d}:${ref.counts[id][i]}`));
      expect(first).toMatchObject({ [`df-${id}`]: String(r.df), [`level-${id}`]: r.madClass, [`verdict-${id}`]: r.state,
        [`skipped-${id}`]: String(id === 'first' ? 0 : ref.counts.tooShort) });
      for (const [key, want] of [['chi2', r.chi2], ['p', r.p], ['mad', r.mad], ['mad-chance', r.madExpectedByChance]]) {
        const got = Number(first[`${key}-${id}`]);
        expect(Math.abs(got - want), `${key}-${id}: ${got}, má byť ${want}`).toBeLessThanOrEqual(1e-9 * Math.max(1, Math.abs(want)));
      }
    }
    for (const id of DESIGNS.slice(1)) expect(results[id], `${id} oproti ${DESIGNS[0]}`).toEqual(first);
  });
}
