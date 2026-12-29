// Projekty:
//   <id>-desktop, <id>-mobil                každý návrh pri 1280 a 375 px
//   rozcestnik-desktop, rozcestnik-mobil    index.html; tu bežia aj index.spec.js a zhoda.spec.js (U-16)
//   kontrolna, kontrolna-mobil,             len na vyžiadanie: npm run test:e2e -- --project="kontrolna*"
//   kontrolna-linearna                      (predtým node tools/build.mjs --kontrolna)
// Test zistí svoju stránku z testInfo.project.metadata: { id, url, viewport }.
// Playwright je globálny, preto require a nie import (NODE_PATH pre import neplatí).
'use strict';
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { defineConfig } = require('playwright/test');

const ROOT = path.resolve(__dirname, '../..');
const DESIGNS = ['1-rukopis', '2-laboratorium', '3-vyprava', '4-spis', '5-porovnavac'];
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobil: { viewport: { width: 375, height: 740 }, hasTouch: true },
};
const INDEX_ONLY = ['**/index.spec.js', '**/zhoda.spec.js'];

const project = (name, id, file, size, extra) => ({
  name,
  metadata: { id, url: pathToFileURL(path.join(ROOT, file)).href, viewport: size },
  use: { browserName: 'chromium', ...VIEWPORTS[size] },
  ...extra,
});

const projects = ['desktop', 'mobil'].flatMap((size) => [
  ...DESIGNS.map((id) => project(`${id}-${size}`, id, `navrhy/${id}.html`, size, { testIgnore: INDEX_ONLY })),
  project(`rozcestnik-${size}`, 'rozcestnik', 'index.html', size, { testMatch: ['**/smoke.spec.js', ...INDEX_ONLY] }),
]);

// Kontrolná stránka nie je v gite, bežné spustenie ju preto neočakáva. Premennú zdedia aj procesy s testami.
if (process.argv.some((a) => a.includes('kontrolna'))) process.env.BF_KONTROLNA = '1';
if (process.env.BF_KONTROLNA) {
  // Tie isté testy na troch podobách: pohľady sa prepínajú, úzka obrazovka, všetko pod sebou naraz.
  const extra = { testIgnore: [...INDEX_ONLY, '**/model.spec.js'] };
  projects.push(
    project('kontrolna', 'kontrolna', 'build/kontrolna.html', 'desktop', extra),
    project('kontrolna-mobil', 'kontrolna', 'build/kontrolna.html', 'mobil', extra),
    project('kontrolna-linearna', 'kontrolna', 'build/kontrolna.html', 'desktop', extra));
  projects.at(-1).metadata.url += '?linearna';
}

module.exports = defineConfig({
  testDir: __dirname,
  outputDir: path.join(ROOT, 'test-results'),
  fullyParallel: true,
  forbidOnly: true,
  reporter: 'list',
  use: { trace: 'off', locale: 'sk-SK' },
  projects,
});
