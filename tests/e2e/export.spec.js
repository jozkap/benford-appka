'use strict';
// AK-27 až AK-29: obsah stiahnutého PNG a CSV a správa na tlač.
const { test, expect, BF, t, msg, fmt, TESTS, DIGITS, parseCsv, readPng } = require('./helpers');
const { reference, file, dataset, powers, ucty, vyradene } = require('../fixtures/e2e/data');

const flat = (text) => text.replace(/\s+/g, ' ').trim();
const FORBIDDEN = /[\\/:*?"<>|\u0000-\u001f]/;

function expectFileName(name, extension) {
  expect(name.endsWith(extension), name).toBe(true);
  expect(name).not.toMatch(FORBIDDEN);
  expect(name.length, name).toBeLessThanOrEqual(60);
  expect(name.length).toBeGreaterThan(extension.length);
}

async function png(app, context) {
  const { name, bytes } = await app.download('export-png');
  expectFileName(name, '.png');
  const image = await readPng(context, bytes);
  expect(image.decoded).toEqual([image.width, image.height]);
  expect(image.width).toBeGreaterThanOrEqual(1600);
  expect(image.height).toBeGreaterThanOrEqual(400);
  // Prázdne plátno má jednu farbu; graf má pozadie, text, stĺpce a očakávané hodnoty.
  expect(image.colors, 'počet farieb').toBeGreaterThan(20);
  expect(image.dominant, 'podiel najčastejšej farby').toBeLessThan(0.97);
  expect(image.transparent, 'priehľadné body by v dokumente zmizli').toBe(0);
  return image;
}

test('AK-27 PNG má aspoň 1600 px, nie je prázdny a mení sa s testom', async ({ app, context }) => {
  await app.open();
  await app.add(dataset('platby'));
  const images = [];
  for (const id of TESTS) {
    await app.selectTest(id);
    images.push(await png(app, context));
  }
  expect(new Set(images.map((x) => x.hash)).size, 'každý test má iný obrázok').toBe(3);
  await app.selectTest('first');
  expect((await png(app, context)).hash, 'ten istý graf dá ten istý obrázok').toBe(images[0].hash);
  // So zatvorenými podrobnosťami vidno len prvú číslicu, preto sa uloží ona, nie naposledy zvolený test.
  await app.selectTest('second');
  await app.closeDetails();
  expect((await png(app, context)).hash, 'graf zo základného pohľadu').toBe(images[0].hash);
});

test('AK-27 v PNG je názov dát, n a preložený popis', async ({ app, context }) => {
  // Podiely sú vždy rovnaké, takže obrázok sa smie líšiť len popisom.
  const once = powers(300);
  const variants = {
    base: file('a.txt', once.join('\n')),
    name: file('iny-nazov.txt', once.join('\n')),
    n: file('a.txt', [...once, ...once].join('\n')),
  };
  const hash = {};
  for (const [key, input] of Object.entries(variants)) {
    await app.open();
    await app.add(input);
    await app.selectTest('first');
    hash[key] = (await png(app, context)).hash;
    if (key === 'base') {
      await app.lang('en');
      hash.lang = (await png(app, context)).hash;
      await app.lang('sk');
    }
  }
  expect(hash.name, 'názov dát').not.toBe(hash.base);
  expect(hash.n, 'počet čísel').not.toBe(hash.base);
  expect(hash.lang, 'legenda a typ testu').not.toBe(hash.base);
});

// Rozdelí export; číselné bunky prečíta podľa jazyka.
function readCsv(bytes, lang) {
  expect(bytes.subarray(0, 3).toString('hex'), 'BOM pre Excel').toBe('efbbbf');
  const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  const rows = parseCsv(text, lang === 'sk' ? ';' : ',');
  const pattern = lang === 'sk' ? /^-?\d+(?:,\d+)?(?:e[+-]?\d+)?$/i : /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i;
  const number = (x) => (pattern.test(x) ? Number(x.replace(',', '.')) : NaN);
  for (const cell of rows.flat()) {
    expect(/^[=+\-@\t\r]/.test(cell) && Number.isNaN(number(cell)), `bunka by sa spustila ako vzorec: ${cell}`).toBe(false);
  }
  return { text, rows, numbers: rows.map((r) => r.map(number)) };
}
const near = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
const has = (row, x) => row.some((y) => near(y, x));

for (const lang of ['sk', 'en']) {
  test(`AK-28 CSV výsledkov v jazyku ${lang}: hodnoty podľa referencie`, async ({ app }) => {
    const ref = reference.datasets.faktury;
    await app.open();
    if (lang === 'en') await app.lang('en');
    await app.add(dataset('faktury', 'žlté účty.txt'));
    const { name, bytes } = await app.download('export-csv');
    expectFileName(name, '.csv');
    const { text, rows, numbers } = readCsv(bytes, lang);
    expect(text).toContain('žlté účty.txt');
    expect(text).not.toMatch(/NaN|undefined|\[object/);
    for (const id of TESTS) {
      const r = ref.results[id];
      const { n } = r;
      const expected = BF.stats.expected(id);
      // Riadok číslice: číslica, počet, pozorovaný a očakávaný podiel (zlomok alebo percentá).
      DIGITS[id].forEach((d, i) => {
        const count = ref.counts[id][i];
        const found = numbers.some((row) => has(row, d) && has(row, count)
          && [1, 100].some((k) => has(row, (k * count) / n) && has(row, k * expected[i])));
        expect(found, `${id}, číslica ${d}: počet ${count} a podiely v jednom riadku`).toBe(true);
      });
      for (const key of ['chi2', 'mad', 'madExpectedByChance']) {
        expect(numbers.some((row) => has(row, r[key])), `${id}: ${key} = ${r[key]}`).toBe(true);
      }
      expect(numbers.flat().some((x) => Math.abs(x - r.p) <= 1e-6 * r.p), `${id}: p = ${r.p}`).toBe(true);
    }
    // Excel zobrazí stĺpce len vtedy, keď je oddeľovač v každom dlhšom riadku ten istý.
    expect(Math.max(...rows.map((r) => r.length))).toBeGreaterThanOrEqual(5);
  });
}

test('AK-28 text zo súboru sa v CSV nespustí ako vzorec', async ({ app }) => {
  const evil = ['=1+1', '+SUM(A1)', '-2+3', '@SUM(A1)', '=HYPERLINK("x")'];
  await app.open();
  await app.add(file('=cmd.csv', `"=1+cmd|' /C calc'!A0"\n12\n${evil.map((x) => `"${x.replace(/"/g, '""')}"`).join('\n')}\n15\n27\n`));
  const { bytes } = await app.download('export-csv');
  const { text } = readCsv(bytes, 'sk');
  expect(text, 'názov zostane čitateľný').toContain('=cmd.csv');
});

test('AK-24 AK-28 CSV porovnania', async ({ app }) => {
  await app.open();
  for (const name of ['platby', 'nahodne']) await app.add(dataset(name));
  await (await app.show('compare-test')).selectOption('second');
  const { name: fileName, bytes } = await app.download('compare-export-csv');
  expectFileName(fileName, '.csv');
  const { rows, numbers } = readCsv(bytes, 'sk');
  for (const name of ['platby', 'nahodne']) {
    const at = rows.findIndex((r) => r.includes(`${name}.txt`));
    expect(at, `riadok ${name}`).toBeGreaterThan(-1);
    const r = reference.datasets[name].results.second;
    for (const key of ['n', 'mad', 'madExpectedByChance', 'chi2', 'p']) {
      expect(numbers[at].some((x) => Math.abs(x - r[key]) <= 1e-8 * r[key]), `${name}: ${key} = ${r[key]}`).toBe(true);
    }
  }
});

test('AK-29 AK-34 správa na tlač: obsah, nič navyše a nerozrezané časti', async ({ app, page }) => {
  await page.addInitScript(() => {
    globalThis.bfPrints = [];
    globalThis.print = () => { globalThis.bfPrints.push((document.getElementById('bf-report')?.textContent || '').length); };
  });
  await app.open();
  await app.add(vyradene.file);
  await app.add(dataset('faktury'));
  await (await app.show('dataset-1')).getByTestId('dataset-remove').click();
  await app.add(ucty);
  await (await app.show('dataset-1')).getByTestId('dataset-select').click();
  await (await app.show('export-report')).click();
  await expect.poll(() => page.evaluate(() => bfPrints.length), 'window.print()').toBe(1);
  expect(await page.evaluate(() => bfPrints[0]), 'správa je hotová pred tlačou').toBeGreaterThan(1000);
  const report = page.locator('#bf-report');
  await expect(report, 'na obrazovke správu nevidno').toBeHidden();
  expect(await app.duplicates(), 'správa nesmie zopakovať kotvy').toEqual([]);

  await page.emulateMedia({ media: 'print' });
  await expect(report).toBeVisible();
  const ref = reference.datasets.faktury;
  const text = flat(await report.innerText());
  for (const part of ['faktury.txt', fmt.date(new Date()), msg('verdict', { code: ref.verdict.state, params: { n: ref.n } }), t('verdictNote.always'),
    ...TESTS.map((id) => t(`test.${id}`)), ...TESTS.map((id) => fmt.num(ref.results[id].chi2, 3)), ...TESTS.map((id) => fmt.num(ref.results[id].mad, 5)),
    t('excluded.none'), t('method.title'), t('method.chi2'), t('formula.chi2')]) {
    expect(text.toLowerCase(), 'text správy').toContain(flat(part).toLowerCase());
  }
  expect(text).not.toMatch(/NaN|undefined|\[object/);

  const found = await report.evaluate((root) => {
    const seen = (n) => n.checkVisibility({ visibilityProperty: true });
    const keeps = (n) => {
      for (let x = n; x && x !== root.parentElement; x = x.parentElement) {
        if (/^avoid/.test(getComputedStyle(x).breakInside)) return true;
      }
      return false;
    };
    const charts = [...root.querySelectorAll('svg')].filter(seen);
    const rows = [...root.querySelectorAll('tbody tr, table > tr')].filter(seen);
    return {
      charts: charts.length,
      // Riadky číslic všetkých troch testov; dvojice smú byť rozdelené do viacerých tabuliek vedľa seba.
      digits: rows.filter((n) => /^\d{1,2}\b/.test(n.cells[0].textContent.trim()) && n.cells.length === 5).length,
      cut: [...charts, ...rows].filter((n) => !keeps(n)).length,
      controls: [...document.querySelectorAll('button, input, select, textarea, nav')].filter(seen).length,
      outside: [...document.querySelectorAll('[data-testid^="view-"], [data-testid="verdict"]')].filter((n) => !root.contains(n) && seen(n)).length,
    };
  });
  expect(found).toEqual({ charts: 3, digits: 9 + 10 + 90, cut: 0, controls: 0, outside: 0 });

  // Skutočné PDF: viac strán
  const pdf = await page.pdf({ format: 'A4', printBackground: true });
  expect((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length).toBeGreaterThanOrEqual(2);
});

// Písmo mení návrh. S písmom s pevnou šírkou sú slová najdlhšie, preto sa skúša vždy aj ono.
for (const font of ['návrhu', 'monospace']) test(`AK-29 správa sa zmestí na šírku A4 a graf na jednu stranu, písmo ${font}`, async ({ app, page }) => {
  await page.addInitScript(() => { globalThis.print = () => { globalThis.bfPrinted = true; }; });
  await app.open();
  await app.add(dataset('faktury'));
  if (font !== 'návrhu') await page.addStyleTag({ content: `:root, body { --bf-chart-font: ${font} !important; }` });
  await (await app.show('export-report')).click();
  await expect.poll(() => page.evaluate(() => globalThis.bfPrinted)).toBe(true);
  // A4 bez okrajov 15 mm je 180 × 267 mm, pri 96 dpi 680 × 1009 px. Širší obsah by prehliadač zmenšil alebo odrezal.
  await page.setViewportSize({ width: 680, height: 1009 });
  await page.emulateMedia({ media: 'print' });
  const found = await page.locator('#bf-report').evaluate((root) => ({
    wide: [...root.querySelectorAll('svg, table, p')].filter((n) => n.getBoundingClientRect().right > innerWidth + 1)
      .map((n) => `${n.tagName} po ${Math.round(n.getBoundingClientRect().right)} px: ${n.textContent.slice(0, 40)}`),
    high: [...root.querySelectorAll('svg')].filter((n) => n.getBoundingClientRect().height > innerHeight).length,
  }));
  expect(found).toEqual({ wide: [], high: 0 });
});

test('AK-29 správa ukáže upozornenia a vyradené hodnoty', async ({ app, page }) => {
  await page.addInitScript(() => { globalThis.print = () => { globalThis.bfPrinted = true; }; });
  await app.open();
  await app.add(vyradene.file);
  await (await app.show('export-report')).click();
  await expect.poll(() => page.evaluate(() => globalThis.bfPrinted)).toBe(true);
  await page.emulateMedia({ media: 'print' });
  const report = page.locator('#bf-report');
  for (const code of ['small_sample', 'many_excluded']) await expect(report).toContainText(msg('warning', { code }));
  for (const reason of Object.keys(vyradene.excluded)) await expect(report).toContainText(msg('reason', { code: reason }));
  await expect(report).toContainText('neznáme');
  await expect(report).toContainText(msg('verdict', { code: 'too_few', params: { n: vyradene.used } }));
});
