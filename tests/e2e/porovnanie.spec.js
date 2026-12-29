'use strict';
// AK-24 až AK-26: porovnanie a správa datasetov.
const { test, expect, t, msg, fmt } = require('./helpers');
const { reference, file, dataset, powers } = require('../fixtures/e2e/data');

const row = async (app, n) => {
  await app.show('compare-detail-table');
  return app.show(`compare-detail-row-${n}`);
};

async function expectRow(app, n, name, r) {
  const line = await row(app, n);
  for (const part of [`${name}.txt`, fmt.int(r.n), fmt.num(r.mad, 5), fmt.num(r.madExpectedByChance, 5), msg('mad', { code: r.madClass }),
    fmt.num(r.chi2, 3), fmt.p(r.p), t(`verdictShort.${r.state}`)]) await expect(line).toContainText(part);
}

// Súbory v grafe: počet rôznych radov (data-slot) a názvy v legende musia sedieť naraz.
async function expectSeries(app, names, absent = []) {
  const chart = await app.show('compare-chart');
  await expect.poll(async () => new Set(await chart.locator('[data-slot]').evaluateAll((nodes) => nodes.map((n) => n.dataset.slot))).size,
    'počet radov v grafe').toBe(names.length);
  for (const name of names) await expect(chart).toContainText(name);
  for (const name of absent) await expect(chart).not.toContainText(name);
}

test('AK-24 tabuľka porovnania má hodnoty podľa referencie a dá sa prepnúť test', async ({ app }) => {
  await app.open();
  for (const name of ['platby', 'faktury', 'nahodne']) await app.add(dataset(name));
  await app.show('compare-table');
  await expect(app.get('compare-empty').filter({ visible: true })).toHaveCount(0);
  // Základ: súbor, počet čísel, záver; technické hodnoty čakajú na tlačidlo.
  for (const [i, name] of ['platby', 'faktury', 'nahodne'].entries()) {
    const line = await app.show(`compare-row-${i + 1}`);
    const ref = reference.datasets[name];
    for (const part of [`${name}.txt`, fmt.int(ref.n), t(`verdictShort.${ref.verdict.state}`)]) await expect(line).toContainText(part);
  }
  await expect(app.get('compare-more')).toHaveAttribute('aria-expanded', 'false');
  for (const name of ['compare-details', 'compare-test', 'compare-detail-table', 'compare-export-csv']) {
    await expect(app.get(name).filter({ visible: true }), name).toHaveCount(0);
  }
  for (const id of ['first', 'first2', 'second']) {
    await (await app.show('compare-test')).selectOption(id);
    for (const [i, name] of ['platby', 'faktury', 'nahodne'].entries()) {
      await expectRow(app, i + 1, name, reference.datasets[name].results[id]);
    }
    await expectSeries(app, ['platby.txt', 'faktury.txt', 'nahodne.txt']);
  }
});

test('AK-24 výber súborov mení graf, rady sa líšia aj tvarom', async ({ app }) => {
  await app.open();
  for (const name of ['platby', 'faktury', 'nahodne']) await app.add(dataset(name));
  await expectSeries(app, ['platby.txt', 'faktury.txt', 'nahodne.txt']);
  await expect(app.get('compare-chart')).toContainText(t('chart.law'));

  // Podpis tvaru bez farby a súradníc: typ prvkov, prerušovanie čiary, druhy príkazov cesty, počet bodov.
  const shapes = await app.get('compare-chart').evaluate((chart) => {
    const out = {};
    for (const root of chart.querySelectorAll('[data-slot]')) {
      const set = (out[root.dataset.slot] ||= new Set());
      for (const n of [root, ...root.querySelectorAll('*')]) {
        if (['text', 'title', 'g'].includes(n.tagName) || !n.checkVisibility({ visibilityProperty: true })) continue;
        const style = getComputedStyle(n);
        const numbers = (n.getAttribute('points') || '').match(/-?[\d.]+/g) || [];
        const path = (n.getAttribute('d') || '').replace(/[^a-z]/gi, '');
        const pattern = /url/.test(style.fill) ? style.fill : '';
        set.add([n.tagName, style.strokeDasharray, path.slice(0, 12), numbers.length, pattern, n.getAttribute('transform')?.replace(/translate\([^)]*\)/, '')].join('|'));
      }
    }
    return Object.values(out).map((set) => [...set].sort().join('\n'));
  });
  expect(new Set(shapes).size, `tvary radov: ${JSON.stringify(shapes)}`).toBe(3);

  await (await app.show('compare-toggle-2')).uncheck();
  await expectSeries(app, ['platby.txt', 'nahodne.txt'], ['faktury.txt']);
  await (await app.show('compare-toggle-2')).check();
  await expectSeries(app, ['platby.txt', 'faktury.txt', 'nahodne.txt']);
});

test('AK-24 najviac štyri rady naraz, piaty sa odmietne s vysvetlením', async ({ app }) => {
  await app.open();
  for (let i = 1; i <= 5; i++) await app.add(file(`s${i}.txt`, powers(40, i).join('\n')));
  for (let i = 1; i <= 4; i++) await expect(await app.show(`compare-toggle-${i}`)).toBeChecked();
  await expect(await app.show('compare-toggle-5')).not.toBeChecked();
  await expect(app.get('compare-limit').filter({ visible: true })).toHaveCount(0);
  await app.get('compare-toggle-5').click();
  await expect(app.get('compare-limit')).toBeVisible();
  await expect(app.get('compare-limit')).toContainText(t('compare.limit'));
  await expect(app.get('compare-toggle-5')).not.toBeChecked();
  await expectSeries(app, ['s1.txt', 's2.txt', 's3.txt', 's4.txt'], ['s5.txt']);
  await app.get('compare-toggle-1').uncheck();
  await app.get('compare-toggle-5').check();
  await expectSeries(app, ['s2.txt', 's3.txt', 's4.txt', 's5.txt'], ['s1.txt']);
  await expect(app.get('compare-limit').filter({ visible: true })).toHaveCount(0);
});

test('AK-24 upozornenie na rozdielne n len od dvojnásobku', async ({ app }) => {
  await app.open();
  await app.add(file('sto.txt', powers(100).join('\n')));
  await app.add(file('stodevatdesiatdevat.txt', powers(199).join('\n')));
  await app.show('compare-details');
  await expect(app.get('compare-size-warning').filter({ visible: true })).toHaveCount(0);
  await app.add(file('dvesto.txt', powers(200).join('\n')));
  await app.show('compare-size-warning');
  await expect(app.get('compare-size-warning')).toContainText(t('compare.size'));
  await (await app.show('compare-toggle-3')).uncheck();
  await expect(app.get('compare-size-warning').filter({ visible: true })).toHaveCount(0);
});

const LONG = 'zmluvy-a-faktury-obecneho-uradu-za-rok-2024-konecna-verzia.csv';
const growing = (n) => `suma\n${Array.from({ length: n }, (_, i) => (3.7 * 1.013 ** i).toFixed(2).replace('.', ',')).join('\n')}`;

// Položky legendy tak, ako sú naozaj vykreslené.
const legend = (svg) => svg.evaluate((root) => {
  const edge = root.getBoundingClientRect();
  return [...root.querySelectorAll('.bf-legend')].map((g) => {
    const boxes = [...g.children].filter((n) => n.tagName !== 'title').map((n) => n.getBoundingClientRect());
    const [left, top] = ['left', 'top'].map((k) => Math.min(...boxes.map((b) => b[k])));
    const [right, bottom] = ['right', 'bottom'].map((k) => Math.max(...boxes.map((b) => b[k])));
    return { text: g.querySelector('text').textContent, title: g.querySelector('title')?.textContent ?? null,
      left, right, top, bottom, outside: right > edge.right + 0.5 || left < edge.left - 0.5 };
  });
});

function expectLegend(items, names, size) {
  const files = items.filter((x) => x.title !== null);
  expect(files.map((x) => x.title), 'celý názov v <title>').toEqual(names.map(([name]) => name));
  names.forEach(([name, n], i) => {
    const count = ` (${size(n)})`;
    expect(files[i].text.endsWith(count), `${files[i].text} má končiť na${count}`).toBe(true);
    const shown = files[i].text.slice(0, -count.length);
    const [start, end] = shown.split('…');
    expect(end === undefined ? shown === name : name.startsWith(start) && name.endsWith(end), `skrátený názov ${shown}`).toBe(true);
  });
  expect(items.filter((x) => x.outside).map((x) => x.text), 'odrezané na okraji grafu').toEqual([]);
  const hits = items.flatMap((a, i) => items.slice(i + 1)
    .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 2 && b.top < a.bottom - 2)
    .map((b) => `${a.text} × ${b.text}`));
  expect(hits, 'prekryté položky').toEqual([]);
}

test('AK-24 dlhý názov v legende sa skráti, počet čísel ostane a položky sa neprekryjú', async ({ app, page }) => {
  await app.open();
  await app.add(file(LONG, growing(300)));
  await app.add(dataset('faktury'));
  await app.add(file('male.csv', growing(30)));
  const names = [[LONG, 300], ['faktury.txt', 3150], ['male.csv', 30]];
  const chart = await app.show('compare-chart');
  await expect(chart.locator('.bf-legend')).toHaveCount(4);
  expectLegend(await legend(chart.locator('svg')), names, (n) => t('count.numbers', { n }));

  // Export PNG kreslí ten istý obrázok, mimo stránky a jej štýlov. Preto samostatný dokument s písmom návrhu.
  const drawn = await page.evaluate(async (list) => {
    const { BF } = globalThis;
    const datasets = list.map(([name, n], i) => ({ id: `x${i}`, name, columnLabel: '',
      ...BF.analyze(Array.from({ length: n }, (_, k) => ({ t: 'n', v: String((3.7 * 1.001 ** k).toFixed(2)) })), { numberFormat: 'dot' }) }));
    const theme = BF.chart.theme(document.body);
    const { svg } = BF.chart.build({ kind: 'compare', datasets, testId: 'first' }, { title: true, theme, width: 480 });
    return new XMLSerializer().serializeToString(svg);
  }, names);
  await page.evaluate((markup) => {
    const host = document.body.appendChild(document.createElement('div'));
    host.style.cssText = 'all: initial; position: fixed; left: 0; top: 0; width: 480px';
    host.id = 'e2e-png';
    host.append(document.importNode(new DOMParser().parseFromString(markup, 'image/svg+xml').documentElement, true));
  }, drawn);
  expectLegend(await legend(page.locator('#e2e-png svg')), names, (n) => `n = ${fmt.int(n)}`);
});

test('AK-24 so zatvoreným podrobným porovnaním je v grafe vždy prvá číslica', async ({ app }) => {
  await app.open();
  for (const name of ['platby', 'faktury']) await app.add(dataset(name));
  const label = (id) => expect(app.get('compare-chart').locator('svg')).toHaveAttribute('aria-label', t('chart.compare', { test: t(`test.${id}`), n: 2 }));
  await (await app.show('compare-test')).selectOption('second');
  await label('second');
  await app.get('compare-more').click();
  await expect(app.get('compare-details').filter({ visible: true })).toHaveCount(0);
  await label('first');
  await app.get('compare-more').click();
  await label('second');
});

test('AK-25 pri menej než dvoch súboroch porovnanie povie, čo pridať', async ({ app }) => {
  await app.open();
  await expect(await app.show('compare-empty')).toContainText(t('compare.empty', { n: 2 }));
  await app.add(file('a.txt', '1\n2\n3'));
  await expect(await app.show('compare-empty')).toContainText(t('compare.empty', { n: 1 }));
  for (const name of ['compare-table', 'compare-chart']) await expect(app.get(name).filter({ visible: true })).toHaveCount(0);
});

test('AK-26 rovnaké názvy, odstránenie jedného a prázdny stav po poslednom', async ({ app }) => {
  await app.open();
  await app.add(file('a.csv', '11\n12\n13'));
  await app.add(file('a.csv', '21\n22'), 'a.csv (2)');
  await expect(await app.show('dataset-1')).not.toContainText('a.csv (2)');
  await expect(await app.show('dataset-2')).toContainText('a.csv (2)');
  await app.expectValue('count-used', 2);

  await (await app.show('dataset-2')).getByTestId('dataset-remove').click();
  await expect(app.get('dataset-2')).toHaveCount(0);
  await app.expectValue('count-used', 3);
  await expect(await app.show('dataset-1')).toContainText('a.csv');
  await (await app.show('dataset-1')).getByTestId('dataset-remove').click();
  await expect(app.get('dataset-1')).toHaveCount(0);
  await app.expectEmptyState();
  await app.add(file('b.csv', '31'));
  await app.expectValue('count-used', 1);
});
