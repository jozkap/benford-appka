'use strict';
// AK-30 až AK-33: vysvetlenie zákona, ukážky, ich výmena a cudzí text v dátach.
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect, t, fmt, TESTS } = require('./helpers');
const { reference, file } = require('../fixtures/e2e/data');
const { book } = require('../fixtures/make-xlsx');
const { ROOT } = require('../helpers/bf');

const flat = (text) => text.replace(/\s+/g, ' ').trim();

// Podiel jednotiek medzi 500 členmi postupnosti (1 + r)^i, spočítaný násobením, nie jadrom.
function shareOfOnes(ratePct) {
  let x = 1;
  let ones = 0;
  for (let i = 0; i < 500; i++) {
    if (Math.floor(x + 1e-9) === 1) ones++;
    x *= 1 + ratePct / 100;
    while (x >= 10 - 1e-9) x /= 10;
  }
  return ones / 500;
}

test('AK-30 vysvetlenie bez dát reaguje na posuvník', async ({ app }) => {
  await app.open();
  const text = await app.show('explain-text');
  for (const key of ['explain.when', 'explain.whenNot']) {
    for (const i of [1, 2, 3]) await expect(text.getByRole('listitem').filter({ hasText: t(`${key}${i}`) })).toHaveCount(1);
  }
  // Zoznamy „kedy áno“ a „kedy nie“ majú každý svoj nadpis, práve raz aj po zmene jazyka a posuvníka.
  const headed = async () => {
    for (const key of ['explain.when', 'explain.whenNot']) {
      await expect(text.getByRole('heading', { name: t(`${key}Title`), exact: true })).toHaveCount(1);
      expect((await text.textContent()).split(t(`${key}Title`)), key).toHaveLength(2);
    }
  };
  await headed();
  await app.lang('en');
  await headed();
  await app.lang('sk');
  const rate = await app.show('explain-rate');
  await expect(rate).toHaveAttribute('type', 'range');
  const range = await rate.evaluate((n) => ({ min: Number(n.min), max: Number(n.max), step: Number(n.step) || 1, value: Number(n.value) }));
  expect(range.min).toBeGreaterThan(0);
  expect(range.max).toBeGreaterThan(range.min);

  const picture = () => app.get('explain-chart').evaluate((n) => n.innerHTML.replace(/bf-?[\w-]*\d+/g, ''));
  await app.show('explain-chart');
  const seen = [];
  for (const value of [range.min, range.max]) {
    await app.get('explain-rate').fill(String(value));
    const got = await app.get('explain-rate').evaluate((n) => Number(n.value));
    await expect(app.get('explain-text')).toContainText(t('explain.live', {
      rate: fmt.pct(got / 100), share: fmt.pct(shareOfOnes(got)), expected: fmt.pct(Math.log10(2)),
    }));
    await expect.poll(picture, 'graf sa má zmeniť').not.toBe(seen.at(-1));
    seen.push(await picture());
  }
  await headed();
  // Ten istý krok klávesnicou
  await app.get('explain-rate').focus();
  await app.page.keyboard.press('ArrowLeft');
  await expect.poll(picture).not.toBe(seen.at(-1));
});

test('AK-31 ukážky: krátky riadok, označenie, pôvod pod jedným tlačidlom a vyhodnotenie jedným klikom', async ({ app, page }) => {
  await app.open();
  const samples = await page.evaluate(() => BF.samples);
  expect(samples.some((s) => !s.generated)).toBe(true);
  // Výprava má len skutočné dáta z Excelu autora, ostatné návrhy aj vymyslené.
  expect(samples.some((s) => s.generated)).toBe(app.id !== '3-vyprava');
  for (const s of samples) {
    const button = await app.show(`sample-${s.id}`);
    const about = await button.evaluate((n) => {
      const others = (n.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id));
      return [n, ...others].filter((x) => x && x.checkVisibility({ visibilityProperty: true })).map((x) => x.innerText).join(' ');
    });
    const text = flat(about).toLowerCase();
    expect(text).toContain(flat(s.name.sk).toLowerCase());
    expect(text, `${s.id}: krátky riadok`).toContain(flat(s.short.sk).toLowerCase());
    expect(text, `${s.id}: zdroj čaká na tlačidlo`).not.toContain(flat(s.source).toLowerCase());
    expect(text, `${s.id}: označenie`).toContain(t(s.generated ? 'sample.generated' : 'sample.real'));
    expect(text, `${s.id}: označenie`).not.toContain(t(s.generated ? 'sample.real' : 'sample.generated'));
  }
  // Jeden klik ukáže celý opis a zdroj všetkých ukážok.
  await (await app.show('samples-toggle')).click();
  for (const s of samples) {
    await expect(app.get(`about-${s.id}`)).toBeVisible();
    for (const part of [s.name.sk, s.about.sk, s.source]) await expect(app.get(`about-${s.id}`)).toContainText(part);
  }
  for (const s of samples) {
    await app.sample(s.id);
    await app.done(s.name.sk);
    await expect(app.get('import-panel').filter({ visible: true })).toHaveCount(0);
    await expect(app.get('verdict')).toBeVisible();
    await app.expectValue('count-used', reference.datasets[s.id].n);
    await expect(app.get('verdict')).toHaveAttribute('data-code', reference.datasets[s.id].verdict.state);
  }
});

test('AK-31 dvojklik na ukážku nevytvorí dva datasety', async ({ app, page }) => {
  await app.open();
  const [{ id, name }] = await page.evaluate(() => BF.samples);
  await (await app.show(`sample-${id}`)).evaluate((n) => { n.click(); n.click(); });
  await app.done(name.sk);
  await app.show('dataset-1');
  await expect(app.get('dataset-2')).toHaveCount(0);
});

test('AK-32 vymenená ukážka je po jednom builde v návrhu bez zmeny kódu', async ({ app }, testInfo) => {
  test.skip(testInfo.project.metadata.viewport === 'mobil', 'build nezávisí od šírky');
  const root = testInfo.outputPath('repo');
  const src = app.id === 'kontrolna' ? 'tests/kontrolna' : `src/navrhy/${app.id}`;
  for (const dir of ['src/core', src]) fs.cpSync(path.join(ROOT, dir), path.join(root, dir), { recursive: true });
  const { compose, samplesDir } = await import(pathToFileURL(path.join(ROOT, 'tools/build.mjs')).href);
  const samples = path.join(root, samplesDir(ROOT, src));
  fs.mkdirSync(samples, { recursive: true });
  const sheet = (values) => `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${
    values.map((row, r) => `<row r="${r + 1}">${row.map((x, c) => (typeof x === 'number' ? `<c r="${'AB'[c]}${r + 1}"><v>${x}</v></c>`
      : `<c r="${'AB'[c]}${r + 1}" t="inlineStr"><is><t>${x}</t></is></c>`)).join('')}</row>`).join('')}</sheetData></worksheet>`;
  fs.writeFileSync(path.join(samples, 'autor.xlsx'), book([
    { name: 'Úvod', xml: sheet([['nič', 1]]) }, { name: 'Dáta', xml: sheet([['id', 'Tržby'], [1, 410], [2, 420], [3, 510]]) },
  ]));
  fs.writeFileSync(path.join(samples, 'ukazky.json'), JSON.stringify([{
    id: 'trzby', file: 'autor.xlsx', sheet: 'Dáta', column: 'Tržby', name: { sk: 'Tržby bufetu', en: 'Canteen sales' },
    short: { sk: 'tri skúšobné tržby', en: 'three test sales' },
    about: { sk: 'Skúšobný popis', en: 'Test description' }, source: 'vlastný zošit', generated: false,
  }]));
  const page = path.join(root, 'navrh.html');
  fs.writeFileSync(page, compose(root, { src, out: 'navrh.html' }));

  await app.open(pathToFileURL(page).href);
  await expect(await app.show('sample-trzby')).toContainText('Tržby bufetu');
  await expect(app.page.locator('[data-testid^="sample-"]')).toHaveCount(1);
  await app.sample('trzby');
  await app.done('Tržby bufetu');
  await app.expectValue('count-used', 3);
  await expect(await app.show('digit-first-4')).toHaveAttribute('data-count', '2');
});

test('AK-33 HTML v názve, hlavičke a bunkách zostane textom všade', async ({ app, page }) => {
  const evil = (n) => `<img src=x onerror=globalThis.bfPwned=${n}>`;
  const clean = async (where) => {
    expect(await page.evaluate(() => [globalThis.bfPwned ?? null, document.querySelectorAll('img[src="x"], [onerror]').length]), where)
      .toEqual([null, 0]);
  };
  await page.addInitScript(() => { globalThis.print = () => {}; });
  await app.open();
  const name = `${evil(1)}.csv`;
  await app.import(file(name, `${evil(2)};${evil(3)}\n${evil(4)};15\n${evil(5)};17\n${evil(6)};${evil(7)}\n`));
  await expect(app.get('import-preview')).toContainText(evil(4));
  await expect(app.get('import-column')).toContainText(evil(3));
  await clean('import');
  await app.confirm(name);
  await expect(await app.show('excluded-text')).toContainText(evil(7));
  await app.openRows('digit-first-1');
  await expect(app.get('rows-item').first()).toContainText(evil(4));
  await expect(app.get('rows-panel')).toContainText(evil(2));
  for (const id of TESTS) await app.selectTest(id);
  await clean('výsledok');
  await expect(await app.show('dataset-1')).toContainText(name);
  await app.add(file(`2${name}`, '1\n2\n3'));
  await expect(await app.show('compare-table')).toContainText(name);
  await app.show('compare-chart');
  await clean('porovnanie');
  await (await app.show('export-report')).click();
  await expect(page.locator('#bf-report')).toContainText(`2${name}`);
  await clean('správa');
  await app.download('export-png');
  await app.upload(file(`${evil(9)}.xls`, ''));
  await expect(app.get('notice')).toContainText(evil(9));
  await clean('chyba');
});
