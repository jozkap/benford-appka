'use strict';
// AK-43: odborné pojmy vo Výprave majú vysvetlivku pri ukázaní myšou, z klávesnice aj po ťuknutí.
const { test, expect } = require('./helpers');
const { ucty, file } = require('../fixtures/e2e/data');

test.beforeEach(({ app }) => { test.skip(app.id !== '3-vyprava', 'vysvetlivky má len Výprava'); });

const KEYS = ['chi2', 'critical', 'df', 'p', 'mad', 'chance', 'level', 'limits', 'z', 'bonferroni', 'alpha', 'independent',
  'n', 'skipped', 'observed', 'expected', 'diff', 'flag'];
const term = (app, key) => app.get('details-panel').locator(`[data-term="${key}"]`).first();

for (const lang of ['sk', 'en']) {
  test(`AK-43 každý pojem je označený a vysvetlený (${lang})`, async ({ app, page }) => {
    await app.open();
    if (lang === 'en') await app.lang('en');
    await app.add(ucty);
    await app.openDetails();
    const said = new Set();
    for (const key of KEYS) {
      const node = term(app, key);
      await expect(node, key).toBeVisible();
      await node.scrollIntoViewIfNeeded();
      await node.click();
      const tip = app.get('term-tip');
      await expect(tip, key).toBeVisible();
      const text = (await tip.locator('span').innerText()).trim();
      expect(text.length, key).toBeGreaterThan(20);
      expect(text).not.toMatch(/ui\.term|undefined/);
      said.add(text);
      // Celá bublina je v okne a neprekrýva pojem, ktorý vysvetľuje.
      const [a, b] = [await tip.boundingBox(), await node.boundingBox()];
      const size = page.viewportSize();
      expect(a.x >= 0 && a.y >= 0 && a.x + a.width <= size.width && a.y + a.height <= size.height, `${key}: ${JSON.stringify(a)}`).toBe(true);
      expect(a.y + a.height <= b.y + 1 || a.y >= b.y + b.height - 1, `${key} je zakrytý`).toBe(true);
      // To isté dostane čítačka obrazovky.
      await expect(node).toHaveAccessibleDescription(text.replace(/\s+/g, ' '));
      await page.keyboard.press('Escape');
      await expect(tip).toBeHidden();
    }
    expect(said.size).toBe(KEYS.length);
  });
}

test('AK-43 myšou stačí ukázať a na vysvetlivku sa dá prejsť', async ({ app, page }) => {
  test.skip(app.mobile, 'dotyková šírka myš nemá');
  await app.open();
  await app.add(ucty);
  await app.openDetails();
  const tip = app.get('term-tip');
  await term(app, 'chi2').hover();
  await expect(tip).toContainText('kritickou hodnotou');
  await tip.hover();
  await page.waitForTimeout(400);
  await expect(tip).toBeVisible();
  await page.mouse.move(2, 2);
  await expect(tip).toBeHidden();
});

test('AK-43 klávesnicou sa vysvetlivka ukáže pri prechode tabulátorom', async ({ app, page }) => {
  await app.open();
  await app.add(ucty);
  await app.openDetails();
  await term(app, 'chi2').focus();
  await page.keyboard.press('Tab');
  await expect(app.get('term-tip')).toBeVisible();
  await expect(app.get('term-tip').locator('strong')).toHaveText('Stupne voľnosti');
});

test('AK-43 pojmy sú aj v podrobnom porovnaní a zmena dát bublinu zavrie', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await app.add(file('b.csv', Array.from({ length: 150 }, (_, i) => (1.07 ** (i + 1)).toFixed(3)).join('\n')));
  await app.show('compare-detail-table');
  await app.get('compare-detail-table').locator('[data-term="p"]').click();
  await expect(app.get('term-tip')).toBeVisible();
  await app.get('nav-data').click();
  await expect(app.get('term-tip')).toBeHidden();
});
