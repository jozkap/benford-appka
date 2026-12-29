'use strict';
// AK-34 a AK-35: klávesnica, fokus, čítačka, kontrast, pohyb a rozloženie pri 375 a 1280 px.
const { test, expect, t, changedPixels } = require('./helpers');
const { file, fixture, dataset, ucty } = require('../fixtures/e2e/data');

const active = (page) => page.evaluate(() => {
  const n = document.activeElement;
  return n && n !== document.body ? n.closest('[data-testid]')?.dataset.testid || n.tagName : null;
});

// Prejde tabulátorom na prvok s kotvou, bez myši a bez focus().
async function tabTo(app, name, limit = 400) {
  const target = app.get(name);
  for (let i = 0; i < limit; i++) {
    if (await target.first().evaluate((n) => n === document.activeElement).catch(() => false)) return;
    await app.page.keyboard.press('Tab');
  }
  throw new Error(`Na ${name} sa tabulátorom nedá dostať; fokus je na ${await active(app.page)}`);
}

// Rovnaká cesta ako app.show(), ale klávesnicou.
async function reach(app, name, area, testId) {
  const visible = () => app.appears(app.get(name));
  if (!await visible()) {
    await tabTo(app, `nav-${area}`);
    await app.page.keyboard.press('Enter');
  }
  if (!await visible()) {
    const opener = await app.page.locator('[data-reveals]').evaluateAll((nodes, wanted) => {
      const n = nodes.find((x) => x.checkVisibility({ visibilityProperty: true }) && x.dataset.reveals.split(/\s+/)
        .some((token) => token === wanted || (token.endsWith('*') && wanted.startsWith(token.slice(0, -1)))));
      if (n) n.setAttribute('data-e2e', 'opener');
      return Boolean(n);
    }, name);
    if (opener) {
      for (let i = 0; i < 400 && !await app.page.evaluate(() => document.activeElement?.dataset.e2e === 'opener'); i++) {
        await app.page.keyboard.press('Tab');
      }
      await app.page.keyboard.press('Enter');
      await app.page.evaluate(() => document.querySelector('[data-e2e]')?.removeAttribute('data-e2e'));
    }
  }
  if (testId && !await visible()) {
    await reach(app, `test-${testId}`, 'result');
    await tabTo(app, `test-${testId}`);
    await app.page.keyboard.press('Enter');
  }
  await expect(app.get(name).first(), `${name} klávesnicou`).toBeVisible();
}

test('AK-34 celá cesta od vloženia čísel po riadky sa dá prejsť klávesnicou', async ({ app, page }) => {
  await app.open();
  await reach(app, 'paste-input', 'data');
  await tabTo(app, 'paste-input');
  await page.keyboard.type('15\n27\n39\n18');
  await tabTo(app, 'paste-submit');
  await page.keyboard.press('Enter');
  await expect(app.get('import-panel')).toBeVisible();
  await reach(app, 'import-format', 'data');
  await tabTo(app, 'import-format');
  await page.keyboard.press('ArrowDown');
  await tabTo(app, 'import-confirm');
  await page.keyboard.press('Enter');
  await app.done(t('input.pastedName'));
  await expect(app.get('verdict')).toBeVisible();

  await reach(app, 'digit-first-1', 'result', 'first');
  await tabTo(app, 'digit-first-1');
  await page.keyboard.press('Enter');
  await expect(app.get('rows-panel')).toBeVisible();
  await expect(app.get('rows-item')).toHaveCount(2);
  await tabTo(app, 'rows-close');
  await page.keyboard.press('Enter');
  await expect(app.get('rows-panel').filter({ visible: true })).toHaveCount(0);

  await tabTo(app, 'lang-en');
  await page.keyboard.press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('AK-34 fokus z klávesnice sa po akcii nestratí', async ({ app, page }) => {
  await app.open();
  const press = async (name, area) => {
    await reach(app, name, area);
    await tabTo(app, name);
    await page.keyboard.press('Enter');
  };
  // Prvok s fokusom, ktorý po akcii zmizne, by používateľa vrátil na začiatok stránky.
  const kept = (after) => expect.poll(() => active(page), `fokus po: ${after}`).not.toBeNull();
  await app.import(ucty);
  await press('import-confirm', 'data');
  await app.done('ucty.csv');
  await kept('potvrdenie importu');

  await press('digit-first-1', 'result');
  await expect(app.get('rows-total')).toHaveAttribute('data-value', /^\d+$/);
  await kept('výber číslice');
  await press('rows-next', 'result');
  await expect(app.get('rows-item').first()).not.toHaveAttribute('data-row', '2');
  await kept('ďalšie riadky');
  await press('rows-close', 'result');
  await expect(app.get('rows-panel').filter({ visible: true })).toHaveCount(0);
  await kept('zavretie riadkov');

  await app.upload(fixture('xlsx/hlavicka.xls'));
  await expect(app.get('notice')).toBeVisible();
  await tabTo(app, 'notice-dismiss');
  await page.keyboard.press('Enter');
  await expect(app.get('notice').filter({ visible: true })).toHaveCount(0);
  await kept('zavretie oznamu');

  await app.import(file('b.txt', '1\n2'));
  await press('import-cancel', 'data');
  await expect(app.get('import-panel').filter({ visible: true })).toHaveCount(0);
  await kept('zrušenie importu');
  await press('dataset-remove', 'data');
  await expect(app.get('dataset-1')).toHaveCount(0);
  await kept('odstránenie súboru');
});

test('AK-34 výber súboru sa otvorí klávesnicou', async ({ app, page }) => {
  page.on('filechooser', () => {});     // zachytávanie dialógu sa zapína s oneskorením, preto už tu
  await app.open();
  await reach(app, 'drop-zone', 'data');
  await tabTo(app, 'file-input');
  await expect(app.get('file-input')).toHaveAttribute('multiple', '');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')]);
  expect(chooser.isMultiple()).toBe(true);
  await chooser.setFiles([ucty]);
  await expect(app.get('import-panel')).toBeVisible();
});

test('AK-34 fokus z klávesnice je viditeľný', async ({ app, page, context }) => {
  await app.open();
  await app.add(ucty);
  const weak = [];
  const check = async (names) => {
    for (const name of names) {
      await app.show(name === 'file-input' ? 'drop-zone' : name);
      await tabTo(app, name);
      const focused = await page.screenshot({ animations: 'disabled', caret: 'hide' });
      await page.evaluate(() => document.activeElement.blur());
      const plain = await page.screenshot({ animations: 'disabled', caret: 'hide' });
      const changed = await changedPixels(context, focused, plain);
      if (changed < 60) weak.push(`${name}: ${changed} bodov`);
    }
  };
  await check(['nav-data', 'lang-en', 'file-input', 'paste-input', 'paste-submit']);
  await check(['nav-result', 'test-second', 'digit-first-1', 'export-csv', 'details-toggle']);
  await check(['nav-explain', 'explain-rate']);
  expect(weak, 'prvky bez viditeľného fokusu').toEqual([]);
});

test('AK-34 čítačka: živé oblasti, mená ovládačov a textová náhrada grafu', async ({ app, page }) => {
  await app.open();
  const live = (name) => app.get(name).first().evaluate((n) => {
    const region = n.closest('[aria-live], [role="status"], [role="alert"]');
    return region ? region.getAttribute('aria-live') || (region.getAttribute('role') === 'alert' ? 'assertive' : 'polite') : null;
  });
  expect(await live('status')).toMatch(/polite|assertive/);
  await app.upload(fixture('xlsx/hlavicka.xls'));
  await expect(app.get('notice')).toBeVisible();
  expect(await live('notice')).toMatch(/polite|assertive/);
  await app.get('notice-dismiss').click();

  const nameless = () => page.evaluate(() => {
    const label = (n) => [n.getAttribute('aria-label'), n.getAttribute('title'), n.getAttribute('placeholder'),
      ...(n.getAttribute('aria-labelledby') || '').split(/\s+/).map((id) => id && document.getElementById(id)?.textContent),
      ...[...(n.labels || [])].map((l) => l.textContent), n.matches('input, select, textarea') ? '' : n.textContent].join('').trim();
    return [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"], [role="tab"]')]
      .filter((n) => n.checkVisibility({ visibilityProperty: true }) && !label(n))
      .map((n) => n.dataset.testid || n.outerHTML.slice(0, 120));
  });
  await app.import(ucty);
  expect(await nameless(), 'import').toEqual([]);
  await app.confirm('ucty.csv');
  for (const name of ['drop-zone', 'verdict', 'digits-first', 'details-panel', 'export-csv', 'compare-empty', 'explain-rate']) {
    await app.show(name);
    expect(await nameless(), name).toEqual([]);
  }
  await app.openRows('digit-first-1');
  expect(await nameless(), 'riadky').toEqual([]);

  const chart = await app.show('chart-first');
  const names = await chart.evaluate((n) => [n, ...n.querySelectorAll('svg')].map((x) => x.getAttribute('aria-label') || '').join(' '));
  expect(names.replace(/\s+/g, ' ')).toContain(t('chart.first', { name: 'ucty.csv' }).replace(/\s+/g, ' '));
  const table = await app.show('digits-first');
  expect(await table.evaluate((n) => [n.tagName, n.querySelectorAll('thead th').length >= 5])).toEqual(['TABLE', true]);
});

// Text s nižším kontrastom než 4,5 : 1 (veľký 3 : 1). Pozadie sa skladá z predkov; obrázok na pozadí sa neráta.
const lowContrast = (page) => page.evaluate(() => {
  const draw = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const rgba = (color) => {
    draw.clearRect(0, 0, 1, 1);
    draw.fillStyle = color;
    draw.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = draw.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top, under) => [0, 1, 2].map((i) => top[i] * top[3] + under[i] * (1 - top[3]));
  const light = (c) => {
    const [r, g, b] = c.map((x) => (x / 255 <= 0.04045 ? x / 255 / 12.92 : ((x / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const behind = (n) => {
    const layers = [];
    for (let x = n; x; x = x.parentElement) layers.push(rgba(getComputedStyle(x).backgroundColor));
    return layers.reverse().reduce((under, layer) => over(layer, under), [255, 255, 255]);
  };
  const out = [];
  for (const n of document.querySelectorAll('body *')) {
    if (!n.checkVisibility({ visibilityProperty: true }) || !(n instanceof HTMLElement) || n.closest(':disabled, [aria-disabled="true"]')) continue;
    const text = [...n.childNodes].filter((c) => c.nodeType === 3).map((c) => c.data).join('').trim();
    if (!text) continue;
    const style = getComputedStyle(n);
    const box = n.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) continue;      // text len pre čítačku
    const bg = behind(n);
    let opacity = 1;
    for (let x = n; x; x = x.parentElement) opacity *= Number(getComputedStyle(x).opacity);
    const ink = rgba(style.color);
    const color = over([...ink.slice(0, 3), ink[3] * opacity], bg);
    const [a, b] = [light(color), light(bg)].sort((x, y) => y - x);
    const ratio = (a + 0.05) / (b + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
    if (ratio < (large ? 3 : 4.5)) out.push(`${text.slice(0, 40)} (${ratio.toFixed(2)})`);
  }
  return [...new Set(out)];
});

const PLACES = ['verdict', 'result-one', 'result-note', 'verdict-text', 'flags', 'digits-first', 'details-panel', 'excluded-text', 'export-csv', 'chart-first2', 'digits-first2',
  'compare-table', 'compare-chart', 'compare-detail-table', 'explain-rate', 'explain-text', 'drop-zone', 'intro-card', 'paste-input', 'dataset-1'];

test('AK-34 kontrast textu aspoň 4,5 : 1', async ({ app, page }) => {
  await app.open();
  const found = [];
  const look = async (where) => { for (const x of await lowContrast(page)) found.push(`${where}: ${x}`); };
  await look('úvod');
  await app.show('drop-zone');
  await look('dáta');
  await app.import(ucty);
  await look('import');
  await app.get('import-column').selectOption('0');
  await expect(app.get('import-error')).toBeVisible();
  await look('chyba importu');
  await app.get('import-column').selectOption('1');
  await app.confirm('ucty.csv');
  await app.add(file('b.csv', 'x;suma\na;abc\nb;12\nc;13'));
  for (const name of PLACES) { await app.show(name); await look(name); }
  await app.openRows('digit-first-1');
  await look('riadky');
  expect([...new Set(found)]).toEqual([]);
});

test('AK-34 prefers-reduced-motion vypne animácie', async ({ app, page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await app.open();
  await app.add(ucty);
  const moving = async () => page.evaluate(() => {
    const longest = (value) => Math.max(...value.split(',').map((x) => parseFloat(x) * (/ms\s*$/.test(x) ? 1 : 1000)));
    const styled = [...document.querySelectorAll('*')].filter((n) => {
      const s = getComputedStyle(n);
      return longest(s.transitionDuration) > 10 || (s.animationName !== 'none' && longest(s.animationDuration) > 10) || s.scrollBehavior === 'smooth';
    }).map((n) => n.dataset?.testid || n.className?.baseVal || n.className || n.tagName);
    const running = document.getAnimations().filter((a) => a.effect.getComputedTiming().activeDuration > 10).length;
    return [...new Set(styled), ...(running ? [`bežiace animácie: ${running}`] : [])];
  });
  for (const name of ['drop-zone', 'verdict', 'chart-second', 'compare-empty', 'explain-chart', 'paste-input']) {
    await app.show(name);
    expect(await moving(), name).toEqual([]);
  }
});

// Vodorovný posun stránky a kotvy odrezané za okrajom. Vlastný posuvný rám je v poriadku.
const overflow = (page) => page.evaluate(() => {
  const width = document.documentElement.clientWidth;
  const out = [];
  const root = document.scrollingElement;
  if (root.scrollWidth > width) out.push(`stránka je široká ${root.scrollWidth} px`);
  for (const n of document.querySelectorAll('[data-testid], h1, h2, h3, p, button')) {
    if (!n.checkVisibility({ visibilityProperty: true })) continue;
    const box = n.getBoundingClientRect();
    if (box.width <= 1 || (box.left >= -1 && box.right <= width + 1)) continue;
    let framed = false;
    for (let x = n.parentElement; x && x !== document.body; x = x.parentElement) {
      if (/auto|scroll/.test(getComputedStyle(x).overflowX) && x.getBoundingClientRect().right <= width + 1) framed = true;
    }
    if (!framed) out.push(`${n.dataset.testid || n.tagName} siaha od ${Math.round(box.left)} po ${Math.round(box.right)} px`);
  }
  return out;
});

// 320 px je najužší bežný telefón a zároveň stránka 1280 px zväčšená na 400 %.
for (const narrow of [false, true]) test(`AK-35 žiadny vodorovný posun stránky, ani pri dlhých názvoch${narrow ? ', šírka 320 px' : ''}`, async ({ app, page }) => {
  test.skip(narrow && !app.mobile, 'úzka šírka sa skúša raz, v mobilnom projekte');
  if (narrow) await page.setViewportSize({ width: 320, height: 640 });
  const long = `${'DlhyNazovBezMedzier'.repeat(8)}.csv`;
  const cells = Array.from({ length: 9 }, (_, i) => `Stlpec${i}${'x'.repeat(40)}`);
  await app.open();
  const found = [];
  const look = async (where) => { for (const x of await overflow(page)) found.push(`${where}: ${x}`); };
  await look('úvod');
  await app.import(file(long, `suma;${cells.join(';')}\n${[15, 27, 'abc'].map((x) => `${x};${cells.join(';')}`).join('\n')}`));
  await look('import');
  await app.confirm(long);
  await look('záver');
  await app.add(dataset('faktury'));
  for (const name of PLACES.filter((x) => x !== 'excluded-text')) { await app.show(name); await look(name); }
  await (await app.show('dataset-1')).getByTestId('dataset-select').click();
  await app.show('excluded-text');
  await look('vyradené');
  await app.openRows('digit-first-1');
  await look('riadky');
  await app.upload(file(`${'zly'.repeat(60)}.xls`, ''));
  await expect(app.get('notice')).toBeVisible();
  await look('chyba');
  expect([...new Set(found)]).toEqual([]);
});

test('AK-35 na mobile majú ovládače aspoň 44 px', async ({ app, page }) => {
  test.skip(!app.mobile, 'platí pre dotykovú šírku');
  await app.open();
  await app.add(ucty);
  const small = new Set();
  const look = async () => {
    for (const x of await page.evaluate(() => [...document.querySelectorAll('button, select, input, textarea, [role="tab"], nav a')]
      .filter((n) => n.checkVisibility({ visibilityProperty: true }) && !n.closest('svg')
        // Pojem uprostred vety je výnimka „inline“ z WCAG 2.5.8; v popisoch a hlavičkách tabuliek má 44 px.
        && !n.matches('p .term'))
      .map((n) => {
        // Zaškrtávacie pole a skrytý výber súboru sa ovládajú aj cez popis.
        const boxes = [n, ...(n.labels || [])].map((x) => x.getBoundingClientRect());
        return [n.dataset.testid || n.textContent.trim().slice(0, 30), Math.max(...boxes.map((b) => b.width)), Math.max(...boxes.map((b) => b.height))];
      }).filter(([, w, h]) => w < 43.5 || h < 43.5).map(([name, w, h]) => `${name}: ${Math.round(w)}×${Math.round(h)}`))) small.add(x);
  };
  await look();
  for (const name of ['drop-zone', 'digits-first', 'details-toggle', 'export-csv', 'compare-empty', 'explain-rate']) { await app.show(name); await look(); }
  await app.openRows('digit-first-1');
  await look();
  await app.import(file('c.csv', 'a;b\n1;2\n3;4'));
  await look();
  expect([...small]).toEqual([]);
});
