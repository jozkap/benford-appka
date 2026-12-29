// Chyby, ktoré našlo ručné skúšanie: bežné dlhé texty v tabuľke a dvojklik.
'use strict';
const { test, expect } = require('./helpers');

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
