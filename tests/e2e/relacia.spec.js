'use strict';
// Relácia v skutočnom Chromiu na file:// s Workerom. Nepotrebuje rozhranie, preto stačí jedna šírka;
// správanie samotnej relácie overuje tests/unit/session.test.js.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('playwright/test');

const XLSX = path.resolve(__dirname, '../fixtures/xlsx/libreoffice.xlsx');

test.beforeEach(async ({ page }, testInfo) => {
  const { id, url, viewport } = testInfo.project.metadata;
  test.skip(id === 'rozcestnik' || viewport !== 'desktop', 'stačí raz na návrh');
  await page.addInitScript(() => {
    const Original = globalThis.Worker;
    globalThis.workers = [];
    globalThis.Worker = class extends Original {
      constructor(...args) { super(...args); globalThis.workers.push(this); }
    };
  });
  page.problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) page.problems.push(m.text()); });
  page.on('pageerror', (e) => page.problems.push(String(e)));
  await page.goto(url);
});

test('AK-11 AK-23 AK-31 ukážka, XLSX a riadky cez Worker', async ({ page }) => {
  const xlsx = fs.readFileSync(XLSX).toString('base64');
  const got = await page.evaluate(async (base64) => {
    const s = BF.createSession();
    await s.addSample(BF.samples[0].id);
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    await s.addFiles([new File([bytes], 'ucty.xlsx'), new File([bytes.slice(0, 3000)], 'zly.xlsx')]);
    await s.updatePending({ column: 1 });
    await s.confirmPending();
    const { digits } = s.state.datasets[1].tests.first;
    await s.selectDigit('first', 3);
    return {
      workers: workers.length,
      samples: [s.state.datasets[0].sampleId, BF.samples[0].id],
      label: s.state.datasets[1].columnLabel,
      rows: [s.state.rows.total, digits[2].count, s.state.rows.items[0].raw],
      notices: s.state.notices.map((n) => [n.code, n.params]),
    };
  }, xlsx);
  expect(got).toEqual({
    workers: 1, samples: [got.samples[1], got.samples[1]], label: 'Suma', rows: [got.rows[1], got.rows[1], '36.3'],
    notices: [['xlsx_corrupt', { name: 'zly.xlsx' }]],
  });
  expect(page.problems).toEqual([]);
});

test('AK-15 100 000 riadkov do 5 s a stránka nestojí viac než 200 ms', async ({ page }) => {
  const got = await page.evaluate(async () => {
    const rows = Array.from({ length: 100000 }, (_, i) =>
      `Firma ${i};${Math.exp(((i * 7919) % 100000) / 9000).toFixed(2).replace('.', ',')}`);
    const file = new File([`Názov;Suma\n${rows.join('\n')}`], 'velky.csv');
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    let longest = 0;
    let last = performance.now();
    const timer = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    }, 5);
    const s = BF.createSession();
    await s.addFiles([file]);
    const started = performance.now();
    await s.confirmPending();
    const confirmMs = performance.now() - started;
    clearInterval(timer);
    return { used: s.state.datasets[0].counts.used, confirmMs, longest };
  });
  console.log(`potvrdenie ${Math.round(got.confirmMs)} ms, najdlhšie státie ${Math.round(got.longest)} ms`);
  expect(got.used).toBe(100000);
  expect(got.confirmMs).toBeLessThan(5000);
  expect(got.longest).toBeLessThan(200);
});

test('pád Workera uprostred práce: chyba sa ohlási a appka pokračuje', async ({ page }) => {
  const got = await page.evaluate(async () => {
    const s = BF.createSession();
    await s.addText('1\n2\n3');
    await s.confirmPending();
    const adding = s.addText('4\n5\n6');
    workers[0].postMessage = () => workers[0].dispatchEvent(new ErrorEvent('error', { cancelable: true }));
    await adding;
    const after = { codes: s.state.notices.map((n) => n.code), busy: s.state.busy, datasets: s.state.datasets.length };
    await s.addText('7\n8\n9');
    await s.confirmPending();
    return { ...after, workers: workers.length, last: s.state.datasets.at(-1).counts.used };
  });
  expect(got).toEqual({ codes: ['internal'], busy: null, datasets: 1, workers: 2, last: 3 });
});

test('bez Workera beží ten istý výpočet v hlavnom vlákne', async ({ page }) => {
  const got = await page.evaluate(async () => {
    const original = globalThis.Worker;
    const run = async (worker) => {
      globalThis.Worker = worker;
      const s = BF.createSession();
      await s.addText('Suma\n1,5\n2,5\n300');
      await s.confirmPending();
      return JSON.stringify(s.state);
    };
    return [
      await run(original), await run(undefined), await run(class { constructor() { throw new Error('zakázané'); } }),
      // Worker, ktorý sa nenačíta: chyba príde až ako udalosť.
      await run(function broken() { return new original('blob:null/neexistuje'); }),
    ];
  });
  expect(got[0]).toContain('"used":3');
  expect(new Set(got).size).toBe(1);
});
