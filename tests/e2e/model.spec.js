'use strict';
// AK-37 (a časť AK-18): každý návrh sa ovláda podľa SPEC, časť 8. Jediný súbor s podmienkou podľa návrhu;
// kotvy, ktoré patria len jednému návrhu, sú v SPEC, časť 7.
const { test, expect, fmt, drop, TESTS } = require('./helpers');
const { reference, file, dataset, ucty } = require('../fixtures/e2e/data');

const visibleNow = (app, names) => app.page.evaluate((list) => list.filter((name) =>
  !document.querySelector(`[data-testid="${name}"]`)?.checkVisibility({ visibilityProperty: true })), names);
const top = async (locator) => (await locator.boundingBox()).y;
const only = (id) => test.beforeEach(({ app }) => test.skip(app.id !== id, `len ${id}`));

test('AK-18 AK-37 podrobnosti sú na začiatku zbalené, okrem návrhov 2 a 5 od 1024 px', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  const toggle = await app.show('details-toggle');
  if (app.mobile || !['2-laboratorium', '5-porovnavac'].includes(app.id)) {
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(app.get('details-panel').filter({ visible: true })).toHaveCount(0);
  }
});

test.describe('1 Rukopis', () => {
  only('1-rukopis');

  test('AK-37 jeden článok: všetky časti a tri testy naraz, v poradí práce', async ({ app }) => {
    await app.open();
    await app.add(ucty);
    const parts = ['view-data', 'verdict', ...TESTS.flatMap((x) => [`chart-${x}`, `digits-${x}`])];
    expect(await visibleNow(app, parts), 'bez jediného kliknutia').toEqual([]);
    expect(await top(app.get('view-data'))).toBeLessThan(await top(app.get('verdict')));
    expect(await top(app.get('verdict'))).toBeLessThan(await top(app.get('chart-first')));
    expect(await top(app.get('chart-first'))).toBeLessThan(await top(app.get('chart-second')));
    expect(await top(app.get('chart-second'))).toBeLessThan(await top(app.get('chart-first2')));
  });

  test('AK-37 riadky sú poznámka na okraji, na mobile pod obrázkom', async ({ app }) => {
    await app.open();
    await app.add(ucty);
    await app.openRows('digit-first-1');
    const note = await app.get('rows-panel').boundingBox();
    const chart = await app.get('chart-first').boundingBox();
    if (app.mobile) expect(note.y).toBeGreaterThanOrEqual(chart.y + chart.height - 1);
    else expect(note.x).toBeGreaterThanOrEqual(chart.x + chart.width - 1);
    expect(await visibleNow(app, ['verdict', 'chart-first', 'digits-first'])).toEqual([]);
  });
});

test.describe('2 Laboratórium', () => {
  only('2-laboratorium');

  test('AK-37 všetky pohľady naraz bez krokov', async ({ app }) => {
    await app.open();
    await app.add(ucty);
    await app.openRows('digit-first-1');
    expect(await visibleNow(app, ['verdict', 'count-used', 'count-excluded', 'chart-first', 'digits-first', 'flags', 'rows-panel'])).toEqual([]);
    if (!app.mobile) expect(await visibleNow(app, ['details-panel', 'chi2-first'])).toEqual([]);
  });

  test('AK-37 výber číslice 4 zvýrazní aj dvojice 40 až 49', async ({ app, page }) => {
    await app.open();
    await app.add(dataset('platby'));
    await app.openRows('digit-first-4');
    await app.show('digits-first2');
    const linked = await page.locator('[data-testid^="digit-first2-"][data-linked="true"]')
      .evaluateAll((nodes) => nodes.map((n) => Number(n.dataset.testid.split('-')[2])).sort((a, b) => a - b));
    expect(linked).toEqual([40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
    // Označenie musí byť aj vidieť, nielen v atribúte.
    const look = (d) => app.get(`digit-first2-${d}`).evaluate((n) => [n, n.closest('tr')].map((x) => {
      const s = getComputedStyle(x);
      return [s.backgroundColor, s.outlineStyle, s.boxShadow, s.borderColor, s.fontWeight, s.color].join();
    }).join('|'));
    expect(await look(44)).not.toBe(await look(54));
  });

  test('AK-37 šípky presúvajú výber medzi číslicami', async ({ app, page }) => {
    await app.open();
    await app.add(dataset('platby'));
    await app.openRows('digit-first-4');
    await app.get('digit-first-4').focus();
    const { first } = reference.datasets.platby.counts;
    for (const [key, digit] of [['ArrowRight', 5], ['ArrowRight', 6], ['ArrowLeft', 5]]) {
      await page.keyboard.press(key);
      await expect(app.get(`digit-first-${digit}`)).toHaveAttribute('aria-pressed', 'true');
      await expect(app.get('rows-total')).toHaveAttribute('data-value', String(first[digit - 1]));
    }
    await expect(app.get('digit-first-4')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('3 Výprava', () => {
  only('3-vyprava');

  test('AK-37 začína odhadom: kreslenie klávesnicou a potom odkrytie zákona', async ({ app, page }) => {
    await app.open();
    await expect(app.get('view-explain')).toBeVisible();
    await expect(app.get('explain-chart').filter({ visible: true })).toHaveCount(0);
    const bar = app.get('guess-bar-1');
    await expect(bar).toHaveRole('slider');
    const before = Number(await bar.getAttribute('aria-valuenow'));
    await bar.focus();
    await page.keyboard.press('ArrowUp');
    await expect.poll(async () => Number(await bar.getAttribute('aria-valuenow'))).toBeGreaterThan(before);
    for (let d = 1; d <= 9; d++) await expect(app.get(`guess-bar-${d}`)).toBeVisible();
    await app.get('guess-reveal').click();
    await expect(app.get('view-explain')).toContainText(fmt.pct(Math.log10(2)));
  });

  test('AK-37 odhad sa dá preskočiť', async ({ app }) => {
    await app.open();
    await app.get('guess-skip').click();
    await expect(app.get('explain-chart')).toBeVisible();
  });

  test('AK-37 jedna zastávka na obrazovku, Ďalej, Späť a mapa šiestich zastávok', async ({ app }) => {
    await app.open();
    await app.add(ucty);
    const stops = () => app.page.locator('[data-testid^="step-"][aria-current="step"]')
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.testid).filter((x) => /^step-\d$/.test(x)));
    for (let i = 1; i <= 6; i++) {
      await app.get(`step-${i}`).click();
      await expect.poll(stops).toEqual([`step-${i}`]);
      const views = await app.page.locator('[data-testid^="view-"]').filter({ visible: true }).count();
      expect(views, `zastávka ${i}`).toBe(1);
    }
    await expect(app.get('step-next').and(app.page.locator(':enabled'))).toHaveCount(0);
    await app.get('step-prev').click();
    await expect.poll(stops).toEqual(['step-5']);
    await app.get('step-1').click();
    await app.get('step-next').click();
    await expect.poll(stops).toEqual(['step-2']);
    await expect(app.get('view-data')).toBeVisible();
  });
});

test.describe('4 Spis', () => {
  only('4-spis');
  const TABS = ['summary', 'traces', 'records', 'protocol'];

  test('AK-37 štyri záložky, otvorená je vždy jedna', async ({ app }) => {
    await app.open();
    await app.add(ucty);
    await app.show('verdict');
    await expect(app.get('tab-summary')).toHaveAttribute('aria-selected', 'true');
    for (const name of TABS) {
      await app.get(`tab-${name}`).click();
      await expect(app.get(`tab-${name}`)).toHaveRole('tab');
      for (const x of TABS) await expect(app.get(`tab-${x}`)).toHaveAttribute('aria-selected', String(x === name));
    }
    await expect(app.get('details-toggle')).toBeVisible();
    await expect(app.get('verdict').filter({ visible: true })).toHaveCount(0);
  });

  test('AK-37 stopy sú zoradené od najväčšej odchýlky a vedú k záznamom', async ({ app, page }) => {
    const { counts, results } = reference.datasets.nahodne;
    const { n } = results.first;
    const order = counts.first.map((c, i) => [i + 1, Math.abs(c / n - Math.log10(1 + 1 / (i + 1)))])
      .sort((a, b) => b[1] - a[1]).map(([d]) => d);
    await app.open();
    await app.add(dataset('nahodne'));
    await app.show('verdict');
    await app.get('tab-traces').click();
    const cards = page.locator('[data-testid^="trace-"]').filter({ visible: true });
    await expect(cards).toHaveCount(9);
    expect(await cards.evaluateAll((nodes) => nodes.map((x) => [x.getBoundingClientRect(), x.dataset.testid])
      .sort(([a], [b]) => (Math.abs(a.y - b.y) > 4 ? a.y - b.y : a.x - b.x)).map(([, id]) => id)))
      .toEqual(order.map((d) => `trace-first-${d}`));
    await app.get(`trace-first-${order[0]}`).click();
    await expect(app.get('rows-panel')).toBeVisible();
    await expect(app.get('tab-records')).toHaveAttribute('aria-selected', 'true');
    await expect(app.get('rows-total')).toHaveAttribute('data-value', String(counts.first[order[0] - 1]));
  });
});

test.describe('5 Porovnávač', () => {
  only('5-porovnavac');
  const names = (app) => app.page.locator('[data-testid^="dataset-"]').filter({ visible: true }).evaluateAll((nodes) => nodes
    .filter((n) => /^dataset-\d+$/.test(n.dataset.testid)).sort((a, b) => a.getBoundingClientRect().y - b.getBoundingClientRect().y)
    .map((n) => /[\w-]+\.txt/.exec(n.textContent)[0].replace('.txt', '')));

  test('AK-37 domov je tabuľka súborov, triedi sa hlavičkou', async ({ app }) => {
    const list = ['faktury', 'platby', 'nahodne'];
    await app.open();
    for (const name of list) await app.add(dataset(name));
    await app.show('dataset-1');
    const value = { n: (x) => reference.datasets[x].n, mad: (x) => reference.datasets[x].results.first.mad, chi2: (x) => reference.datasets[x].results.first.chi2 };
    for (const [column, of] of Object.entries(value)) {
      const up = [...list].sort((a, b) => of(a) - of(b));
      await app.get(`sort-${column}`).click();
      await expect.poll(async () => [up.join(), [...up].reverse().join()], column).toContain((await names(app)).join());
      const first = await names(app);
      await app.get(`sort-${column}`).click();
      await expect.poll(() => names(app), `${column} opačne`).toEqual([...first].reverse());
    }
  });

  test('AK-37 súbor sa dá pustiť kamkoľvek na stránku', async ({ app, page }) => {
    await app.open();
    await app.get('nav-explain').click();
    expect(await drop(page.locator('body'), [ucty])).toEqual({ over: true, drop: true });
    await expect(app.get('import-panel')).toBeVisible();
    await expect(app.get('import-name')).toContainText('ucty.csv');
  });

  test('AK-37 riadok otvorí bočný panel, porovnanie zaškrtnutých je nad tabuľkou', async ({ app, page }) => {
    await app.open();
    await app.add(dataset('platby'));
    await app.add(file('b.txt', '11\n12\n23'));
    await app.show('compare-chart');
    await app.show('dataset-1');
    expect(await visibleNow(app, ['compare-chart', 'compare-toggle-1', 'compare-toggle-2']), 'porovnanie pri tabuľke').toEqual([]);
    expect(await top(app.get('compare-chart'))).toBeLessThan(await top(app.get('dataset-1')));

    await app.get('dataset-1', 'dataset-select').click();
    await expect(app.get('view-result')).toBeVisible();
    await app.expectValue('count-used', reference.datasets.platby.n);
    const panel = await app.get('view-result').boundingBox();
    const { width } = page.viewportSize();
    if (app.mobile) expect(panel.width).toBeGreaterThan(width - 24);
    else {
      expect(await visibleNow(app, ['dataset-1', 'dataset-2']), 'tabuľka zostáva vedľa panela').toEqual([]);
      expect(panel.x).toBeGreaterThan(width / 3);
    }
  });
});
