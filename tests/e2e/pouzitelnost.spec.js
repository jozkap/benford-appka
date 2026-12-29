// Chyby, ktoré našlo ručné skúšanie: bežné dlhé texty v tabuľke a dvojklik.
'use strict';
const { test, expect, t } = require('./helpers');

const csv = (name, text) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });
const sums = (n) => Array.from({ length: n }, (_, i) => (3.7 * 1.013 ** i).toFixed(2).replace('.', ','));

test('AK-5 pri stĺpci s dlhším textom je tlačidlo na potvrdenie najviac jednu obrazovku pod začiatkom importu', async ({ app }) => {
  await app.open();
  const rows = sums(300).map((x, i) => `Stavebná spoločnosť Novák a syn s. r. o.;Faktúra za dodávku elektrickej energie a súvisiacich služieb podľa zmluvy č. ${i}/2024;${x}`);
  await app.import(csv('zmluvy.csv', `Dodávateľ;Predmet zmluvy;Suma\n${rows.join('\n')}`));
  const panel = await app.get('import-panel').boundingBox();
  const confirm = await (await app.show('import-confirm')).boundingBox();
  expect(confirm.y - panel.y, 'vzdialenosť tlačidla od začiatku importu v px').toBeLessThan(app.page.viewportSize().height);
});

test('AK-7 dvojklik na použitie vložených čísel ich pridá raz', async ({ app }) => {
  await app.open();
  await (await app.show('paste-input')).fill(sums(200).join('\n'));
  await (await app.show('paste-submit')).dblclick();
  await expect(app.get('import-panel')).toBeVisible();
  await app.page.waitForTimeout(500);
  await expect(app.get('import-progress')).toHaveText('1 z 1');
});

test('AK-26 dvojklik na odstránenie zmaže jeden súbor, nie aj ďalší', async ({ app }) => {
  await app.open();
  for (const name of ['a.csv', 'b.csv', 'c.csv']) await app.add(csv(name, `suma\n${sums(200).join('\n')}`));
  await app.show('dataset-1');
  await app.get('dataset-1', 'dataset-remove').dblclick();
  await app.page.waitForTimeout(500);
  await expect(app.page.getByTestId('dataset-remove')).toHaveCount(2);
});

test('AK-34 po výbere súboru klávesnicou sa fokus nestratí na body', async ({ app }) => {
  await app.open();
  await app.show('drop-zone');
  await app.get('file-input').focus();
  await app.get('file-input').setInputFiles([csv('a.csv', `suma\n${sums(200).join('\n')}`)]);
  await expect(app.get('import-panel')).toBeVisible();
  await expect.poll(() => app.page.evaluate(() => document.activeElement.tagName), { timeout: 2000 }).not.toBe('BODY');
});

test('AK-26 dva zámerné kliky po sebe aj klávesnica odstránia dva súbory', async ({ app }) => {
  await app.open();
  for (const name of ['a.csv', 'b.csv', 'c.csv', 'd.csv']) await app.add(csv(name, `suma\n${sums(200).join('\n')}`));
  await app.show('dataset-1');
  const left = app.page.getByTestId('dataset-remove');
  await app.get('dataset-1', 'dataset-remove').click();
  await expect(left).toHaveCount(3);
  await app.get('dataset-1', 'dataset-remove').click();
  await expect(left).toHaveCount(2);
  for (const count of [1, 0]) {
    await app.get('dataset-1', 'dataset-remove').focus();
    await app.page.keyboard.press('Enter');
    await expect(left).toHaveCount(count);
  }
});

test('AK-7 dvojklik na zrušenie importu nezruší aj ďalší súbor', async ({ app }) => {
  await app.open();
  await app.upload(...['a.csv', 'b.csv', 'c.csv'].map((name) => csv(name, `suma\n${sums(200).join('\n')}`)));
  await expect(app.get('import-progress')).toHaveText('1 z 3');
  await (await app.show('import-cancel')).dblclick();
  await app.page.waitForTimeout(500);
  await expect(app.get('import-progress')).toHaveText('2 z 3');
});

test('AK-34 po výbere súboru je fokus na nadpise importu, aj pri ďalšom súbore', async ({ app }) => {
  await app.open();
  const focused = () => app.page.evaluate(() => document.activeElement.textContent.trim());
  await app.show('drop-zone');
  await app.get('file-input').focus();
  await app.get('file-input').setInputFiles(['a.csv', 'b.csv'].map((name) => csv(name, `suma\n${sums(200).join('\n')}`)));
  await expect.poll(focused).toBe(t('import.title'));
  await expect(app.get('import-progress')).toHaveText('1 z 2');
  await app.get('import-confirm').focus();
  await app.page.keyboard.press('Enter');
  await expect(app.get('import-progress')).toHaveText('2 z 2');
  await expect.poll(focused).toBe(t('import.title'));
});

test('AK-6 súbor s 10 000 stĺpcami: ukážka má vybraný a 30 ďalších, stránka nezamrzne', async ({ app }) => {
  await app.open();
  await app.page.evaluate(() => {
    globalThis.bfLong = [];
    new PerformanceObserver((list) => globalThis.bfLong.push(...list.getEntries().map((e) => Math.round(e.duration)))).observe({ type: 'longtask' });
  });
  const line = (cell) => Array.from({ length: 10000 }, (_, i) => cell(i)).join(';');
  await app.upload(csv('siroky.csv', [line(() => 'hodnota'), ...Array.from({ length: 10 }, (_, r) => line((i) => (i === 7000 ? 10 + r : 'x')))].join('\n')));
  const preview = app.get('import-preview');
  await expect(app.get('import-column')).toHaveValue('7000');
  await expect(app.get('import-column').locator('option')).toHaveCount(10000);
  await expect(preview.locator('thead th')).toHaveCount(1 + 31 + 1);
  await expect(preview).toContainText(t('import.columnsHidden', { n: 9969 }));
  await expect(preview.locator('tbody td[data-selected]').nth(1)).toHaveText('10');
  await app.get('import-column').selectOption('3');
  await expect(preview.locator('thead th')).toHaveCount(1 + 31 + 1);
  await expect(preview.locator('tbody td[data-selected]').nth(1)).toHaveText('x');
  const long = await app.page.evaluate(() => globalThis.bfLong);      // cieľ je 300 ms, zvyšok je rezerva pre pomalší stroj
  expect(Math.max(0, ...long), `dlhé úlohy v ms: ${long}`).toBeLessThan(500);
});

test('AK-7 pri odchode sa prehliadač spýta, len keď by sa stratili vlastné dáta', async ({ app, page }) => {
  let asked = 0;
  page.on('dialog', (dialog) => { asked++; return dialog.dismiss(); });
  // Skutočné obnovenie stránky: bez otázky sa načíta odznova, po odmietnutí zostane aj s dátami.
  const reload = async () => {
    asked = 0;
    await page.evaluate(() => { globalThis.bfSame = true; setTimeout(() => location.reload()); });
    await page.waitForTimeout(500);
    await expect(app.get('app')).toBeVisible();
    return { asked, stayed: await page.evaluate(() => globalThis.bfSame === true) };
  };
  await app.open();
  await (await app.show('sample-platby')).click();
  await app.show('verdict');
  expect(await reload(), 'len ukážka').toEqual({ asked: 0, stayed: false });
  await app.upload(csv('a.csv', `suma\n${sums(200).join('\n')}`));
  await app.get('import-format').click();          // prehliadač sa pýta len po kliknutí v stránke
  await page.keyboard.press('Escape');
  expect(await reload(), 'rozpracovaný import').toEqual({ asked: 1, stayed: true });
  await (await app.show('import-confirm')).click();
  await app.show('verdict');
  expect(await reload(), 'vlastné dáta').toEqual({ asked: 1, stayed: true });
  await app.show('dataset-1');
  await app.get('dataset-1', 'dataset-remove').click();
  await expect(app.get('dataset-1')).toHaveCount(0);
  expect(await reload(), 'po odstránení').toEqual({ asked: 0, stayed: false });
});

test('AK-29 Ctrl+P vytlačí správu, pri návrhu s vlastnou tlačou jeho stránku', async ({ app, page }) => {
  await app.open();
  const report = page.locator('#bf-report');
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  expect((await report.allTextContents()).join(''), 'bez dát nie je čo tlačiť').toBe('');
  await app.add(csv('prva.csv', `suma\n${sums(200).join('\n')}`));
  await app.show('verdict');
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  if (app.id === '1-rukopis') {
    await expect(report).toHaveCount(0);
    await page.emulateMedia({ media: 'print' });
    await expect(app.get('verdict')).toBeVisible();
    return;
  }
  await expect(report).toContainText('prva.csv');
  // 200 čísel je pre prvé dve číslice málo, pásmo MAD má preto výhradu aj v správe.
  await expect(report).toContainText('(orientačne, málo dát)');
  await page.emulateMedia({ media: 'print' });
  await expect(report).toBeVisible();
  await expect(app.get('verdict')).toBeHidden();
  await page.emulateMedia({ media: 'screen' });
  // Ďalšia tlač po zmene dát nesmie ukázať starú správu.
  await app.add(csv('druha.csv', `suma\n${sums(300).join('\n')}`));
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await expect(report).toContainText('druha.csv');
  await expect(report).not.toContainText('prva.csv');
  // Dáta sa môžu zmeniť aj bez dotyku stránky, napríklad keď dobehne výpočet počas tlače z ponuky.
  await page.evaluate(() => document.querySelector('[data-testid="dataset-1"] [data-testid="dataset-select"]').click());
  await page.evaluate(() => dispatchEvent(new Event('beforeprint')));
  await expect(report).toContainText('prva.csv');
  await expect(report).not.toContainText('druha.csv');
});

// Slová, ktoré sa zlomili uprostred. Adresy a zdroje sa lámať smú, preto sa berú len slová z písmen medzi medzerami.
const brokenWords = (page) => page.evaluate(() => {
  const broken = new Set();
  const walker = document.createTreeWalker(document.querySelector('main') || document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const { width, height } = node.parentElement.getBoundingClientRect();
    if (width <= 2 || height <= 2 || !node.parentElement.checkVisibility() || node.parentElement.closest('option')) continue;
    for (const { index, 0: word } of node.data.matchAll(/(?<!\S)\p{L}{4,}(?=[\s.,:]|$)/gu)) {
      const range = document.createRange();
      range.setStart(node, index);
      range.setEnd(node, index + word.length);
      if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) broken.add(word);
    }
  }
  return [...broken];
});

test('AK-35 slová sa nelámu uprostred: výsledok po anglicky pri 320 px, dáta pri 768 px', async ({ app, page }) => {
  await app.open();
  await page.setViewportSize({ width: 768, height: 900 });
  await app.show('drop-zone');
  expect.soft(await brokenWords(page), 'dáta pri 768 px').toEqual([]);
  await page.setViewportSize({ width: 320, height: 640 });
  await app.get('lang-en').click();
  await (await app.show('sample-platby')).click();
  await app.show('verdict');
  expect.soft(await brokenWords(page), 'výsledok pri 320 px').toEqual([]);
});
