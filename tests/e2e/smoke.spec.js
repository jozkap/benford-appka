'use strict';
const fs = require('node:fs');
const { fileURLToPath } = require('node:url');
const { test, expect } = require('playwright/test');

test('AK-1 stránka sa otvorí zo súboru bez chyby a bez siete', async ({ page }, testInfo) => {
  const { id, url } = testInfo.project.metadata;
  expect(fs.existsSync(fileURLToPath(url)), `chýba ${url}, spusti build`).toBe(true);
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
  page.on('pageerror', (e) => problems.push(String(e)));
  page.on('request', (r) => { if (!/^(?:file|blob|data):/.test(r.url())) problems.push(`požiadavka ${r.url()}`); });

  await page.goto(url);
  await expect(page.locator('html')).toHaveAttribute('lang', 'sk');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();

  if (id !== 'rozcestnik') {
    // Skripty prešli cez CSP a jadro sa dá spustiť aj vo Workeri z Blobu.
    expect(await page.evaluate(() => typeof globalThis.BF?.Err)).toBe('function');
    const inWorker = await page.evaluate(() => new Promise((resolve, reject) => {
      const code = `${document.getElementById('bf-core').textContent}\n;postMessage({ smoke: typeof BF.Err });`;
      const worker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      worker.onmessage = (e) => { if (e.data?.smoke) resolve(e.data.smoke); };
      worker.onerror = (e) => reject(new Error(e.message || 'Worker sa nespustil'));
    }));
    expect(inWorker).toBe('function');
  }
  expect(problems).toEqual([]);
});
