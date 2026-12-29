'use strict';
// AK-1 až AK-4: spustenie zo súboru, prázdny stav, jazyk.
const { test, expect, fmt } = require('./helpers');
const { file, ucty, powers } = require('../fixtures/e2e/data');

const AREAS = ['data', 'result', 'compare', 'explain'];

// Viditeľné texty stránky vrátane popisov pre čítačku. Názvy jazykov smú zostať v pôvodnom jazyku.
const visibleTexts = (page) => page.evaluate(() => {
  const skip = 'script, style, template, [data-testid="lang-sk"], [data-testid="lang-en"], [lang]:not(html)';
  const out = [document.title];
  const seen = (n) => n.checkVisibility({ visibilityProperty: true });
  for (const n of document.querySelectorAll('*')) {
    if (n.closest(skip) || !seen(n.tagName === 'OPTION' ? n.closest('select') : n)) continue;
    for (const child of n.childNodes) if (child.nodeType === 3 && child.data.trim()) out.push(child.data);
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) if (n.getAttribute(a)) out.push(n.getAttribute(a));
  }
  return out.map((x) => x.replace(/\s+/g, ' ').trim());
});

// Časti slovenských textov (aj vlastných textov návrhu), ktoré sa v angličtine nevyskytujú.
const slovakParts = (page) => page.evaluate(() => {
  const { keys, raw } = BF.i18n;
  const english = keys('en').map((k) => raw('en', k)).join('\n');
  const parts = keys('sk').flatMap((k) => raw('sk', k).split(/\{[^{}]*\}/))
    .map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) => /\p{L}{3}/u.test(x) && !english.includes(x));
  return [...new Set(parts)];
});

async function visit(app, withData, look) {
  for (const area of AREAS.filter((a) => withData || a !== 'result')) {
    await app.get(`nav-${area}`).click();
    await expect(app.get(`view-${area}`)).toBeVisible();
    await look(area);
  }
}

test('AK-1 navigácia otvorí každú oblasť, bez dát aj s dátami', async ({ app }) => {
  await app.open();
  await expect(app.get('nav-result')).toBeVisible();
  await visit(app, false, (area) => expect(app.get(`view-${area}`)).toBeInViewport());
  await app.add(ucty);
  await visit(app, true, (area) => expect(app.get(`view-${area}`)).toBeInViewport());
  expect(await app.duplicates(), 'kotvy v DOM viackrát').toEqual([]);
});

test('AK-2 bez dát je vidno, čo appka robí, a možnosti vstupu, nie prázdne výsledky', async ({ app, page }) => {
  await app.open();
  await expect(app.get('app')).toContainText(/Benford/);
  await app.expectEmptyState();
  await expect(app.get('file-input')).toBeEnabled();
  const samples = await page.evaluate(() => BF.samples.map((s) => s.id));
  expect(samples.length).toBeGreaterThan(0);
  for (const id of samples) await app.show(`sample-${id}`);
  await expect(app.get('import-panel').filter({ visible: true })).toHaveCount(0);
  await expect(app.get('notice').filter({ visible: true })).toHaveCount(0);
  await visit(app, false, async (area) => {
    const text = (await visibleTexts(page)).join(' | ');
    expect(text, area).not.toMatch(/NaN|undefined|\bnull\b|Infinity|\[object/);
  });
});

test('AK-3 prvé otvorenie je po slovensky, EN preloží všetky texty aj formát čísel', async ({ app, page }) => {
  await app.open();
  await expect(page.locator('html')).toHaveAttribute('lang', 'sk');
  await app.add(file('data.csv', `kod;suma\n${powers(200).map((x) => `x;${x}`).join('\n')}`));
  const ones = powers(200).filter((x) => x[0] === '1').length / 200;
  await expect(await app.digitRow('first', 1)).toContainText(fmt.pct(ones));
  const parts = await slovakParts(page);
  expect(parts.length).toBeGreaterThan(100);
  const untranslated = async () => {
    const texts = await visibleTexts(page);
    return parts.filter((part) => {
      const word = new RegExp(`(?<![\\p{L}\\d])${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\d])`, 'u');
      return texts.some((x) => word.test(x));
    });
  };
  expect((await untranslated()).length, 'kontrola nájde slovenčinu v slovenskej verzii').toBeGreaterThan(5);

  await app.lang('en');
  await expect(await app.digitRow('first', 1)).toContainText(fmt.pct(ones));
  await app.openDetails();
  await app.openRows('digit-first-1');
  const seen = [];
  const look = async (where) => {
    for (const x of await untranslated()) seen.push(`${where}: ${x}`);
    const keys = (await visibleTexts(page)).filter((x) => page.i18nKeys.has(x));
    for (const x of keys) seen.push(`${where}: nepreložený kľúč ${x}`);
  };
  page.i18nKeys = new Set(await page.evaluate(() => BF.i18n.keys('sk')));
  await look('riadky');
  await visit(app, true, look);
  for (const name of ['verdict', 'flags', 'details-panel', 'chart-second', 'digits-first2', 'export-png']) {
    await app.show(name);
    await look(name);
  }
  expect([...new Set(seen)]).toEqual([]);

  await app.lang('sk');
  await expect(await app.digitRow('first', 1)).toContainText(fmt.pct(ones));
});

test('AK-3 zmena jazyka nezahodí rozpracovaný import', async ({ app }) => {
  await app.open();
  await app.import(file('dva.csv', 'mesto;spolu;rok\nNitra;1,5;2,5\nMartin;x;3,5\nSnina;7,5;8,5'));
  await expect(app.get('import-column')).toHaveValue('2');
  await app.get('import-column').selectOption('1');
  await expect(app.get('import-count')).toHaveAttribute('data-value', '2');
  await app.lang('en');
  await expect(app.get('import-panel')).toBeVisible();
  await expect(app.get('import-column')).toHaveValue('1');
  await expect(app.get('import-count')).toHaveAttribute('data-value', '2');
  await app.confirm('dva.csv');
  await app.expectValue('count-used', 2);
});

test('AK-3 zmena jazyka nezahodí dáta, zvolený test ani otvorené riadky', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await app.selectTest('second');
  await app.openRows('digit-second-0');
  const total = await app.value('rows-total');
  expect(total).toBeGreaterThan(0);
  await app.lang('en');
  await expect(app.get('rows-panel')).toBeVisible();
  await expect(app.get('rows-total')).toHaveAttribute('data-value', String(total));
  await expect(await app.show('digit-second-0')).toHaveAttribute('aria-pressed', 'true');
  await app.expectValue('count-used', 130);
});

test('AK-4 jazyk sa po obnovení zachová, dáta nie', async ({ app, page }) => {
  await app.open();
  await app.lang('en');
  await app.add(ucty);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await app.expectEmptyState();
  await app.add(ucty);   // hlásenie o dokončení čaká po anglicky
});

test('AK-4 bez localStorage appka funguje a po obnovení je po slovensky', async ({ app, page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(globalThis, 'localStorage', { get() { throw new DOMException('zakázané', 'SecurityError'); } });
  });
  await app.open();
  await app.lang('en');
  await app.add(ucty);
  await app.expectValue('count-used', 130);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'sk');
});
