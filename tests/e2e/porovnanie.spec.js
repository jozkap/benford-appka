'use strict';
// AK-24 až AK-26: porovnanie a správa datasetov.
const { test, expect, t, msg, fmt } = require('./helpers');
const { reference, file, dataset, powers } = require('../fixtures/e2e/data');

const row = async (app, n) => {
  await app.show('compare-table');
  return app.show(`compare-row-${n}`);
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
  await expect(app.get('compare-chart')).toContainText(t('chart.expected'));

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
  await app.show('compare-table');
  await expect(app.get('compare-size-warning').filter({ visible: true })).toHaveCount(0);
  await app.add(file('dvesto.txt', powers(200).join('\n')));
  await app.show('compare-table');
  await expect(app.get('compare-size-warning')).toContainText(t('compare.size'));
  await (await app.show('compare-toggle-3')).uncheck();
  await expect(app.get('compare-size-warning').filter({ visible: true })).toHaveCount(0);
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
