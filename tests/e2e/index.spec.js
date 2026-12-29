'use strict';
// AK-36: rozcestník predstaví päť návrhov, otvorí ich a prepína jazyk. Beží len v projektoch rozcestnik-*.
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('playwright/test');
const { ROOT } = require('../helpers/bf');

const DESIGNS = [
  ['1-rukopis', 'Rukopis', 'Manuscript'], ['2-laboratorium', 'Laboratórium', 'Laboratory'], ['3-vyprava', 'Výprava', 'Expedition'],
  ['4-spis', 'Spis', 'Case file'], ['5-porovnavac', 'Porovnávač', 'File comparer'],
];
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

test.beforeEach(async ({ page, context }, testInfo) => {
  testInfo.problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) testInfo.problems.push(m.text()); });
  page.on('pageerror', (e) => testInfo.problems.push(String(e)));
  page.on('request', (r) => { if (!/^(?:file|blob|data):/.test(r.url())) testInfo.problems.push(`požiadavka ${r.url()}`); });
  await context.setOffline(true);
  await page.goto(testInfo.project.metadata.url);
});
test.afterEach(async ({}, testInfo) => { expect(testInfo.problems, 'chyby v konzole a sieťové požiadavky').toEqual([]); });

// Čo je na stránke vidieť alebo počuť, v poradí v dokumente.
const words = (page) => page.evaluate(() => {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const out = [];
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (node.parentElement.closest('script, .lang') || !/\p{L}/u.test(node.data)) continue;
    out.push(node.data.trim());
  }
  return [...out, ...[...document.images].map((n) => n.alt)];
});

test('AK-36 každý návrh má jednu vetu o sebe, náhľad a odkaz na existujúci súbor', async ({ page }) => {
  for (const [i, [id, name]] of DESIGNS.entries()) {
    const item = page.getByTestId(`design-${i + 1}`);
    await expect(item.getByRole('heading', { level: 2 })).toHaveText(new RegExp(`${i + 1}\\s*${name}`));
    await expect(item.locator('p.gist')).toHaveCount(1);
    expect(await item.locator('p.gist').innerText()).toMatch(/^[^.]{20,100}\.$/);
    await expect(item.locator('p[data-t^="who"]')).toHaveText(/^Pre vás, ak [^.]{10,80}\.$/);
    await expect(item.locator('p.tip')).toHaveCount(id === '3-vyprava' ? 1 : 0);
    const image = item.getByRole('img');
    await expect(image).toHaveAttribute('alt', new RegExp(name));
    expect(await image.evaluate(async (n) => { await n.decode(); return [n.naturalWidth, n.naturalHeight]; }), 'náhľad')
      .toEqual([Number(await image.getAttribute('width')), Number(await image.getAttribute('height'))]);
    const link = item.getByRole('link');
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute('href', `navrhy/${id}.html`);
    expect(fs.existsSync(path.join(ROOT, 'navrhy', `${id}.html`))).toBe(true);
  }
  await expect(page.locator('.design')).toHaveCount(DESIGNS.length);
});

for (const [i, [id]] of DESIGNS.entries()) {
  test(`AK-36 klik na odkaz aj na náhľad otvorí ${id} a dá sa vrátiť`, async ({ page }, testInfo) => {
    const target = pathToFileURL(path.join(ROOT, 'navrhy', `${id}.html`)).href;
    const item = page.getByTestId(`design-${i + 1}`);
    await item.getByRole('link').click();
    await expect(page).toHaveURL(target);
    await expect(page.getByTestId('app')).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(testInfo.project.metadata.url);
    await item.getByRole('img').scrollIntoViewIfNeeded();
    const image = await item.getByRole('img').boundingBox();
    await page.mouse.click(image.x + image.width / 2, image.y + image.height / 2);
    await expect(page).toHaveURL(target);
  });
}

test('AK-36 prepínač preloží celú stránku, zapamätá si jazyk a preberie ho návrh', async ({ page }) => {
  const sk = await words(page);
  await page.getByTestId('lang-en').click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByTestId('lang-en')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('lang-sk')).toHaveAttribute('aria-pressed', 'false');
  await expect(page).toHaveTitle("Benford's law: five designs of one app");
  const en = await words(page);
  expect(en).toHaveLength(sk.length);
  expect(en.filter((text, i) => text === sk[i]), 'nepreložené texty').toEqual([]);
  expect(en.filter((text) => /undefined|[áäčďéíĺľňóôŕšťúýž]/i.test(text))).toEqual([]);
  for (const [i, [, , name]] of DESIGNS.entries()) await expect(page.getByTestId(`design-${i + 1}`)).toContainText(name);

  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByTestId('design-1').getByRole('link').click();
  await expect(page.getByTestId('app')).toBeVisible();
  await expect(page.locator('html'), 'návrh prevezme jazyk rozcestníka').toHaveAttribute('lang', 'en');
  await page.getByTestId('lang-sk').click();
  await page.goBack();
  await expect(page.locator('html'), 'aj naopak').toHaveAttribute('lang', 'sk');
  expect(await words(page)).toEqual(sk);
});

test('AK-36 klávesnica: jazyk, potom návrhy v poradí, fokus vidno', async ({ page }) => {
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('lang-sk')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('lang-en')).toBeFocused();
  for (let i = 1; i <= DESIGNS.length; i++) {
    const item = page.getByTestId(`design-${i}`);
    await page.keyboard.press('Tab');
    await expect(item.getByRole('link')).toBeFocused();
    expect(await item.evaluate((n) => getComputedStyle(n).outlineStyle)).toBe('solid');
    await expect(item).toBeInViewport();
  }
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/navrhy\/5-porovnavac\.html$/);
});

test('AK-36 bez vodorovného posunu a s dotykovými prvkami aspoň 44 px', async ({ page }) => {
  for (const lang of ['sk', 'en']) {
    await page.getByTestId(`lang-${lang}`).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), lang).toBeLessThanOrEqual(0);
    for (const control of await page.locator('button, a').all()) {
      const box = await control.boundingBox();
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(43.9);
    }
  }
});

test('AK-36 CSP zakáže sieť a jej hash patrí skriptu, čo je na stránke', () => {
  const csp = /http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
  const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
  expect(scripts).toHaveLength(1);
  const hash = createHash('sha256').update(scripts[0][2], 'utf8').digest('base64');
  expect(csp, 'po zmene skriptu spusti node tools/nahlady.cjs --hash').toBe(
    `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'`);
  expect(html).not.toMatch(/\son\w+\s*=\s*["']|\b(?:src|href)="(?:https?:)?\/\//i);
});

test('AK-36 navrch je jedna veta, čo je Benfordov zákon', async ({ page }) => {
  await expect(page.locator('header p')).toHaveText(/^Podľa Benfordovho zákona [^.]*30 čísel zo 100[^.]*5\.$/);
  await expect(page.locator('header p')).toBeInViewport();
});

test('AK-36 podiely v páse sú očakávané podiely zo zákona', async ({ page }) => {
  const shares = await page.locator('.law li').evaluateAll((list) => list.map((n) => [n.textContent, Number(n.style.getPropertyValue('--share'))]));
  expect(shares).toEqual(Array.from({ length: 9 }, (_, i) => [String(i + 1), Number((100 * Math.log10(1 + 1 / (i + 1))).toFixed(3))]));
});
