'use strict';
// AK-38 až AK-42: appka je na prvý pohľad jednoduchá. Merateľné pravidlá sú v SPEC, časť 7, „Čo je vidno hneď“.
// Beží v oboch šírkach a jazykoch.
const { test, expect, t, fmt } = require('./helpers');
const { file, dataset, ucty } = require('../fixtures/e2e/data');

const LANGS = ['sk', 'en'];
const flat = (text) => text.replace(/\s+/g, ' ').trim();

// Viditeľný text vrátane popisov v grafe, bez skrytých častí, možností výberu a textu len pre čítačku.
const visibleText = (locator) => locator.evaluate((root) => {
  const out = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const box = n.parentElement.getBoundingClientRect();
    if (box.width <= 2 || box.height <= 2 || n.parentElement.closest('option, title, style, script')) continue;
    if (n.data.trim() && n.parentElement.checkVisibility({ visibilityProperty: true })) out.push(n.data.trim());
  }
  return out.join(' ').replace(/\s+/g, ' ');
});
// Slovo má aspoň jedno písmeno; čísla na osi a hodnoty sa nerátajú.
const words = (text) => text.split(/\s+/).filter((x) => /\p{L}/u.test(x)).length;

// Odborné výrazy, ktoré patria až do podrobností.
const JARGON = /χ|\bMAD\b|p-hodnota|p-value|z-sk[óo]re|z-score|ch[ií]-(?:kvadr|square)|log₁₀|\bn = |pozorovan|observed|hypot[éh]|signifikan|significan|smerodajn|stupn\w* voľnosti|degrees of freedom/iu;
const SECOND = /druh(?:á|ej|ú) číslic|dve číslice|second digit|first two digits/i;

const inView = async (locator, page, what) => {
  const box = await locator.boundingBox();
  const { height } = page.viewportSize();
  expect(box.y, `${what}: horný okraj`).toBeGreaterThanOrEqual(-1);
  expect(box.y + box.height, `${what}: dolný okraj`).toBeLessThanOrEqual(height + 1);
};

for (const lang of LANGS) {
  test(`AK-38 úvodná karta je hneď vidno a vysvetlí zákon bez kliknutia (${lang})`, async ({ app, page }) => {
    await app.open();
    if (lang === 'en') await app.lang('en');
    const card = app.get('intro-card');
    await expect(card).toBeVisible();
    for (const key of ['title', 'look', 'surprise', 'why']) {
      await expect(card.getByText(t(`intro.${key}`), { exact: true }), key).toBeVisible();
    }
    // Na počítači celá, na mobile aspoň nadpis a najdôležitejšia veta.
    expect(await page.evaluate(() => scrollY), 'stránka sa po otvorení neposunula').toBe(0);
    if (!app.mobile) await inView(card, page, 'karta');
    else for (const key of ['title', 'surprise']) await inView(card.getByText(t(`intro.${key}`), { exact: true }), page, key);

    // Graf zákona: deväť stĺpcov, hodnoty len pri 1 a 9, textová náhrada, nič na klikanie.
    const chart = card.getByRole('img', { name: t('chart.intro') });
    await expect(chart).toBeVisible();
    const text = await visibleText(chart);
    for (const part of ['1', '9', fmt.pct(Math.log10(2), 0), fmt.pct(Math.log10(10 / 9), 0)]) expect(text).toContain(flat(part));
    expect(text.match(/%/g)).toHaveLength(2);
    await expect(card.locator('button, a, input, [tabindex="0"]')).toHaveCount(0);
    expect(await visibleText(card)).not.toMatch(JARGON);
  });

  test(`AK-38 stránka s dátami má najviac 230 slov a dlhé texty pod tlačidlom (${lang})`, async ({ app, page }) => {
    await app.open();
    if (lang === 'en') await app.lang('en');
    await app.show('drop-zone');
    const text = await visibleText(app.get('view-data'));
    expect(words(text), text).toBeLessThanOrEqual(230);
    expect(text).not.toMatch(JARGON);
    expect(text).toContain(t('app.privacy'));
    for (const name of ['paste-input', 'paste-submit']) await expect(app.get(name).filter({ visible: true }), name).toHaveCount(0);
    await expect(app.page.locator('[data-testid^="about-"]').filter({ visible: true })).toHaveCount(0);
    await expect(app.get('paste-open')).toHaveAttribute('aria-expanded', 'false');
    const samples = await page.evaluate(() => BF.samples.map(({ id, short, about }) => ({ id, short, about })));
    for (const { id, short, about } of samples) {
      await expect(await app.show(`sample-${id}`)).toBeVisible();
      expect(text, id).toContain(flat(short[lang]));
      expect(words(short[lang]), id).toBeLessThanOrEqual(8);
      expect(text, id).not.toContain(flat(about[lang]));
    }
  });

  for (const [name, input] of [['platby', dataset('platby')], ['obyvatelstvo', dataset('obyvatelstvo')], ['vysky', dataset('vysky')],
    ['faktury', dataset('faktury')], ['málo čísel', file('malo.csv', '11\n12\n23')]]) {
    test(`AK-39 základný výsledok: ${name} (${lang})`, async ({ app, page }) => {
      await app.open();
      if (lang === 'en') await app.lang('en');
      await app.add(input);
      const view = app.get('view-result');
      for (const anchor of ['verdict', 'result-one', 'count-used', 'chart-first', 'result-note', 'details-toggle', 'export-png', 'export-report', 'another-file']) {
        await expect(app.get(anchor), anchor).toBeVisible();
      }
      await expect(app.get('details-toggle')).toHaveAttribute('aria-expanded', 'false');
      expect(await app.page.locator('[data-testid="main-warning"]').filter({ visible: true }).count()).toBeLessThanOrEqual(1);

      const text = await visibleText(view);
      expect(words(text), text).toBeLessThanOrEqual(110);
      expect(text).not.toMatch(JARGON);
      expect(text).not.toMatch(SECOND);
      for (const key of ['chart.yours', 'chart.law', 'details.show', 'verdictNote.always']) expect(text, key).toContain(flat(t(key)));
      for (const heading of await view.getByRole('heading').filter({ visible: true }).allInnerTexts()) expect(heading).not.toMatch(/rozdelen|distribution/i);
      for (const id of ['second', 'first2']) await expect(app.get(`chart-${id}`).filter({ visible: true })).toHaveCount(0);

      // Poradie a záber: záver, veta o jednotke, graf, podrobnosti.
      await inView(app.get('verdict'), page, 'záver');
      if (!app.mobile) await inView(app.get('chart-first'), page, 'graf prvej číslice');
      const order = [];
      for (const anchor of ['verdict', 'result-one', 'chart-first', 'details-toggle']) order.push((await app.get(anchor).boundingBox()).y);
      if (app.mobile) expect(order, 'poradie na mobile').toEqual([...order].sort((a, b) => a - b));
      else expect(order[0], 'záver je nad tlačidlom').toBeLessThan(order[3]);
    });
  }
}

test('AK-40 jeden klik na details-toggle ukáže všetky podrobnosti', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await app.get('details-toggle').click();
  await expect(app.get('details-panel')).toBeVisible();
  const now = ['verdict-text', 'count-total', 'count-excluded', 'flags', 'test-first', 'test-second', 'test-first2', 'digits-first',
    'chi2-first', 'p-first', 'mad-first', 'mad-chance-first', 'level-first', 'export-csv', 'warning-small_sample'];
  for (const anchor of now) await expect(app.get(anchor), anchor).toBeVisible();
  const panel = app.get('details-panel');
  const plain = (text) => flat(text).replace(/ᵢ/g, 'i');      // Rukopis sádže dolný index ako <sub>i</sub>
  const text = plain(await panel.textContent());
  for (const key of ['details.lead', 'formula.chi2', 'method.mad', 'limits.chance']) expect(text, key).toContain(plain(t(key)));
  // Pomenované časti, aby sa v podrobnostiach dalo vyznať.
  expect(await panel.getByRole('heading').filter({ visible: true }).count()).toBeGreaterThanOrEqual(5);
  // Ostatné testy sú najviac o jeden klik ďalej.
  for (const id of ['second', 'first2']) {
    await app.get(`test-${id}`).click();
    for (const anchor of [`chart-${id}`, `digits-${id}`, `chi2-${id}`]) await expect(app.get(anchor), anchor).toBeVisible();
  }
});

test('AK-40 podrobnosti sa zatvoria po každom novom vyhodnotení, prepnutie jazyka ich nechá', async ({ app }) => {
  const closed = async () => {
    await expect(app.get('details-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(app.get('details-panel').filter({ visible: true })).toHaveCount(0);
  };
  await app.open();
  await app.add(ucty);
  await closed();
  await app.openDetails();
  await app.lang('en');
  await expect(app.get('details-panel')).toBeVisible();
  await app.lang('sk');
  await app.add(dataset('platby'));
  await expect(app.get('verdict')).toBeVisible();
  await closed();
  await app.openDetails();
  await (await app.show('dataset-1')).getByTestId('dataset-select').click();
  await expect(app.get('verdict')).toBeVisible();
  await closed();
});

test('AK-41 od prázdnej stránky k výsledku vlastného súboru vedú dva kliky', async ({ app, page }) => {
  await app.open();
  // Prvý klik: ovládač výberu súboru, ktorý vidno hneď po otvorení. Klik na popis poľa ho otvorí tiež.
  const opener = await page.evaluateHandle(() => {
    const input = document.querySelector('[data-testid="file-input"]');
    const seen = (n) => n.checkVisibility({ visibilityProperty: true }) && n.getBoundingClientRect().width > 2;
    return [...document.querySelectorAll('[data-part="file-open"]'), ...input.labels, input].find(seen) || null;
  });
  expect(await opener.evaluate((n) => n !== null), 'výber súboru je vidno bez kliknutia').toBe(true);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), opener.asElement().click()]);
  await chooser.setFiles([ucty]);
  await expect(app.get('import-panel')).toBeVisible();
  // Druhý klik
  await app.get('import-confirm').click();
  await expect(app.get('verdict')).toBeInViewport();
  await expect(app.get('verdict')).toContainText(t('verdictShort.deviation'));
});

test('AK-41 „Skúsiť iný súbor“ vráti k výberu súboru a dáta nechá', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await app.get('another-file').click();
  await expect(app.get('drop-zone')).toBeInViewport();
  await app.expectValue('count-used', 130);
});

test('AK-42 základ porovnania a vysvetlenia je bez odborných výrazov', async ({ app }) => {
  await app.open();
  for (const name of ['platby', 'nahodne']) await app.add(dataset(name));
  for (const lang of LANGS) {
    await app.lang(lang);
    for (const [anchor, area] of [['compare-table', 'view-compare'], ['explain-text', 'view-explain']]) {
      await app.show(anchor);
      const text = await visibleText(app.get(area));
      expect(text, `${area} ${lang}`).not.toMatch(JARGON);
      expect(text, `${area} ${lang}`).not.toMatch(SECOND);
    }
    await expect(app.get('compare-more')).toHaveAttribute('aria-expanded', 'false');
  }
});

test('AK-23 klik na stĺpec v základnom pohľade ukáže riadky bez otvorenia podrobností', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await expect(app.get('view-result')).toContainText(t('rows.hintChart'));
  await app.openRows('bar-first-3');
  await expect(app.get('rows-panel')).toBeInViewport();
  await app.expectValue('rows-total', 10);
  await expect(app.get('details-toggle')).toHaveAttribute('aria-expanded', 'false');
});

test('AK-35 nastavenia importu so širokou tabuľkou neroztiahnu stránku', async ({ app, page }) => {
  const line = (i) => ['Stavebná spoločnosť Novák a synovia', 'Predmet zmluvy s dlhým názvom', 'Bratislava', '2024', `${1.07 ** i}`].join(';');
  await app.open();
  await app.import(file('siroka.csv', `dodávateľ;predmet;mesto;rok;suma\n${Array.from({ length: 120 }, (_, i) => line(i + 1)).join('\n')}`));
  await app.show('import-preview');
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const box = await app.get('import-column').boundingBox();
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width);
});

test('AK-40 po otvorení podrobností je hneď vidno ich začiatok', async ({ app, page }) => {
  await app.open();
  await app.sample(await app.firstSample());
  await (await app.show('details-toggle')).click();
  await expect(app.get('details-panel')).toBeVisible();
  await expect.poll(async () => page.viewportSize().height - (await app.get('details-panel').boundingBox()).y,
    'viditeľná výška podrobností').toBeGreaterThan(200);
});

test('AK-41 pri kontrole ďalšieho súboru nevedie iné tlačidlo na výsledok predošlého', async ({ app }) => {
  const numbers = Array.from({ length: 200 }, (_, i) => 1.05 ** (i + 1)).join('\n');
  await app.open();
  await app.add(file('prvy.csv', `suma\n${numbers}`));
  await app.import(file('druhy.csv', `suma\n${numbers}`));
  const next = app.get('step-next');
  if (await next.count()) await expect(next).toBeDisabled();
});

test('AK-39 upozornenie stojí hneď pod vetou o výsledku', async ({ app }) => {
  await app.open();
  await app.add(dataset('vysky'));
  const one = await app.get('result-one').boundingBox();
  const warning = await app.get('main-warning').boundingBox();
  const gap = warning.y - (one.y + one.height);
  expect(gap).toBeGreaterThanOrEqual(-1);
  expect(gap).toBeLessThan(60);
});

test('AK-40 dlhé podrobnosti sa dajú zavrieť aj na konci', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await app.openDetails();
  test.skip(!await app.get('details-close').count(), 'Spis zatvára podrobnosti záložkou Zhrnutie, ktorá je stále na dohľad');
  await app.get('details-close').click();
  await expect(app.get('details-panel').filter({ visible: true })).toHaveCount(0);
  await expect(app.get('details-toggle')).toHaveAttribute('aria-expanded', 'false');
  await expect(app.get('details-toggle')).toBeFocused();
});

test('AK-26 odstránené dáta sa dajú vrátiť na pôvodné miesto', async ({ app, page }) => {
  await app.open();
  await app.add(dataset('platby'));
  await app.add(ucty);
  await (await app.show('dataset-1')).getByTestId('dataset-remove').click();
  await expect(page.getByTestId('dataset-remove')).toHaveCount(1);
  await expect(app.get('removed-undo')).toBeInViewport();
  await app.get('removed-undo').click();
  await expect(page.getByTestId('dataset-remove')).toHaveCount(2);
  await expect(app.get('dataset-1')).toContainText('platby');
  await expect(app.get('removed-undo')).toHaveCount(0);
});

test('AK-24 prázdne porovnanie povie, čo treba, a vedie k pridaniu dát', async ({ app, page }) => {
  await app.open();
  await app.get('nav-compare').click();
  await expect(app.get('compare-empty')).toBeInViewport();
  test.skip(await page.locator('[data-testid="drop-zone"]:visible').count() > 0, 'nahrávanie je na tej istej stránke');
  await page.getByRole('button', { name: /^Pridať (dáta|súbor)$/ }).filter({ visible: true }).first().click();
  await expect(app.get('drop-zone')).toBeInViewport();
});
