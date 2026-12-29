'use strict';
// AK-37 (a časť AK-18): každý návrh sa ovláda podľa SPEC, časť 8. Jediný súbor s podmienkou podľa návrhu;
// kotvy, ktoré patria len jednému návrhu, sú v SPEC, časť 7.
const { test, expect, t, msg, fmt, drop, TESTS } = require('./helpers');
const { reference, file, dataset, powers, ucty } = require('../fixtures/e2e/data');

const visibleNow = (app, names) => app.page.evaluate((list) => list.filter((name) =>
  !document.querySelector(`[data-testid="${name}"]`)?.checkVisibility({ visibilityProperty: true })), names);
const top = async (locator) => (await locator.boundingBox()).y;
// Rastúca postupnosť v tvare 3,70: dosť rôznych čísel, žiadne upozornenie na opakovanie.
const growing = (n) => Array.from({ length: n }, (_, i) => (3.7 * 1.013 ** i).toFixed(2).replace('.', ',')).join('\n');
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

test.describe('1 Rukopis: tabuľky', () => {
  only('1-rukopis');

  test('AK-35 slovo „Nejednoznačný“ sa v tabuľkách nezalomí', async ({ app }) => {
    await app.open();
    await app.add(dataset('obyvatelstvo'));
    expect(reference.datasets.obyvatelstvo.results.first.state).toBe('inconclusive');
    await app.show('dataset-1');
    // Každý výskyt slova na stránke: tabuľka dát aj tabuľka testov.
    const lines = await app.page.evaluate((word) => {
      const found = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const at = n.data.indexOf(word);
        if (at === -1 || !n.parentElement.closest('td') || !n.parentElement.checkVisibility()) continue;
        const range = document.createRange();
        range.setStart(n, at);
        range.setEnd(n, at + word.length);
        found.push(new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size);
      }
      return found;
    }, 'Nejednoznačný');
    expect(lines.length, 'tabuľka dát aj testov').toBeGreaterThanOrEqual(2);
    expect(lines.filter((x) => x !== 1), 'zalomené výskyty').toEqual([]);
  });
});

test.describe('2 Laboratórium', () => {
  only('2-laboratorium');

  // Hranice pásiem MAD: docs/MATH.md, časť 4.2.
  const LIMITS = { first: [0.006, 0.012, 0.015], second: [0.008, 0.01, 0.012], first2: [0.0012, 0.0018, 0.0022] };
  const scale = (page) => page.locator('.scale').evaluate((root) => {
    const at = (n) => { const b = n.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
    const labels = [...root.querySelectorAll('*')].filter((n) => !n.children.length && n.textContent.trim()).map((n) => {
      const range = document.createRange();
      range.selectNodeContents(n);
      return { text: n.textContent, ...at(range) };
    });
    return { labels, box: at(root), first: at(root.querySelector('.band')), chance: at(root.querySelector('.chance')) };
  });

  test('AK-18 popisy hraníc na stupnici MAD sa neprekrývajú v žiadnom teste', async ({ app, page }) => {
    await app.open();
    await app.add(dataset('platby'));
    for (const id of TESTS) {
      await app.selectTest(id);
      const texts = LIMITS[id].map((x) => fmt.num(x, id === 'first2' ? 4 : 3));
      await expect.poll(async () => (await scale(page)).labels.map((x) => x.text), id).toEqual(texts);
      const { labels, box } = await scale(page);
      const hits = labels.flatMap((a, i) => labels.slice(i + 1)
        .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom - 3 && b.top < a.bottom - 3).map((b) => `${a.text} × ${b.text}`));
      expect(hits, id).toEqual([]);
      for (const x of labels) expect(x.right, `${id}: ${x.text} vytŕča zo stupnice`).toBeLessThanOrEqual(box.right + 1);
    }
  });

  test('AK-18 značka náhody je pri malom n na správnom mieste stupnice, nie na jej kraji', async ({ app, page }) => {
    await app.open();
    await app.add(file('malo.csv', growing(30)));
    await app.selectTest('first');
    const chance = await app.value('mad-chance-first');
    expect(chance, 'skúška potrebuje náhodné MAD za koncom bežnej stupnice').toBeGreaterThan(0.015 * 1.6);
    await expect.poll(async () => {
      const { box, first, chance: mark } = await scale(page);
      const expected = box.left + (first.right - first.left) * (chance / 0.006);
      return Math.abs((mark.left + mark.right) / 2 - expected);
    }, 'vzdialenosť značky od správneho miesta v px').toBeLessThan(3);
  });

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

  const guess = (app) => Promise.all([1, 2, 3, 4, 5, 6, 7, 8, 9].map(async (d) => Number(await app.get(`guess-bar-${d}`).getAttribute('aria-valuenow'))));
  async function draw(app, values) {
    for (const [i, value] of values.entries()) {
      await app.get(`guess-bar-${i + 1}`).focus();
      for (let k = 0; k < Math.floor(value / 5); k++) await app.page.keyboard.press('PageUp');
      for (let k = 0; k < value % 5; k++) await app.page.keyboard.press('ArrowUp');
    }
    expect(await guess(app)).toEqual(values);
  }

  test('AK-37 dorovnanie na 100 % zachová tvar odhadu, inak sa odmietne', async ({ app, page }) => {
    await app.open();
    // 26 zo súčtu 38 by po dorovnaní bolo 68 %, viac než strop stĺpca 40 %.
    const steep = [26, 4, 4, 4, 0, 0, 0, 0, 0];
    await draw(app, steep);
    await page.locator('[data-part="guess-balance"]').click();
    expect(await guess(app), 'odmietnuté dorovnanie nič nezmení').toEqual(steep);
    await expect(page.locator('[data-part="guess"]')).toContainText('Takto sa odhad dorovnať nedá');

    await page.reload();
    const gentle = [9, 6, 6, 3, 3, 3, 0, 0, 0];
    await draw(app, gentle);
    await page.locator('[data-part="guess-balance"]').click();
    await expect.poll(async () => (await guess(app))[0]).toBeGreaterThan(9);
    const scaled = await guess(app);
    expect(Math.abs(scaled.reduce((a, b) => a + b, 0) - 100), 'súčet').toBeLessThan(0.01);
    scaled.forEach((x, i) => expect(Math.abs(x - gentle[i] / 0.3), `číslica ${i + 1}: ${x}`).toBeLessThanOrEqual(0.1));
  });

  test('AK-34 počas odkrývania zákona sa fokus nestratí a potom je na odpovedi', async ({ app, page }) => {
    await app.open();
    await draw(app, [30, 20, 10, 10, 10, 5, 5, 5, 5]);
    // Vzorka v každej snímke od stlačenia až po dokreslenie odpovede.
    await page.evaluate(() => {
      globalThis.bfFocus = [];
      const look = () => {
        globalThis.bfFocus.push(document.activeElement.tagName);
        if (!document.querySelector('[data-part="answer-main"]')) requestAnimationFrame(look);
      };
      document.querySelector('[data-testid="guess-reveal"]').addEventListener('click', () => requestAnimationFrame(look));
    });
    await app.get('guess-reveal').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-part="answer-main"]')).toBeFocused();
    const seen = await page.evaluate(() => globalThis.bfFocus);
    expect(seen.length, 'odkrytie trvá viac snímok').toBeGreaterThan(5);
    expect(seen.filter((x) => x === 'BODY').length, `snímky bez fokusu z ${seen.length}`).toBe(0);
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

  test('AK-22 zhrnutie neposiela na číslice, ktoré nie sú nápadné', async ({ app }) => {
    await app.open();
    const summary = app.get('view-result');
    const cases = [
      ['nahodne.txt', dataset('nahodne'), 'Kam sa pozrieť najprv', 'Prvé číslice s najväčším rozdielom.'],
      ['mocniny.txt', file('mocniny.txt', powers(400).join('\n')), 'Najväčšie rozdiely', 'Žiadna z týchto číslic nie je nápadná, rozdiely môžu byť náhodné.'],
      ['malo.txt', file('malo.txt', growing(30)), 'Najväčšie rozdiely', 'Čísel je málo, rozdiely nič nedokazujú.'],
    ];
    for (const [name, input, title, hint] of cases) {
      await app.add(input);
      await app.show('verdict');
      await expect(summary, name).toContainText(title);
      await expect(summary, name).toContainText(hint);
      for (const [, , other] of cases) if (other !== title) await expect(summary, name).not.toContainText(other);
    }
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

  test('AK-7 rozpísaný text vo vkladaní prežije vyhodnotenie súboru, použitý sa vymaže', async ({ app }) => {
    await app.open();
    const input = await app.show('paste-input');
    await input.fill('12\n25\nešte dopíšem');
    await app.add(file('a.csv', growing(200)));
    await expect(await app.show('paste-input')).toHaveValue('12\n25\nešte dopíšem');
    await app.paste('11\n12\n23');
    await app.confirm(t('input.pastedName'));
    await expect(input).toHaveValue('');
  });

  test('AK-24 orezaný stĺpec má hodnotu aj pri poslednej číslici', async ({ app }) => {
    await app.open();
    // Dve tretiny čísel začínajú deviatkou, malý graf tak vysoký stĺpec oreže.
    await app.add(file('deviatky.csv', Array.from({ length: 300 }, (_, i) => (i % 3 ? `9${i}` : `1${i}`)).join('\n')));
    const chart = (await app.show('dataset-1')).locator('.c-digits svg, svg:has(.over)').first();
    const value = (await app.get('dataset-1')).locator('.over');
    await expect(value).toHaveText('67\u00a0%');
    const [outer, inner] = [await chart.boundingBox(), await value.boundingBox()];
    expect(inner.x, 'hodnota je v grafe').toBeGreaterThanOrEqual(outer.x - 1);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width + 1);
  });

  test('AK-24 pri málo číslach tabuľka pásmo MAD neukazuje', async ({ app }) => {
    await app.open();
    await app.add(file('malo.csv', growing(30)));
    await app.add(dataset('nahodne'));
    const levels = ['close', 'acceptable', 'marginal', 'nonconforming'].map((code) => msg('mad', { code }));
    const shown = async (n) => {
      const text = await (await app.show(`dataset-${n}`)).textContent();
      return levels.filter((x) => text.includes(x));
    };
    await expect(await app.show('dataset-1')).toContainText(t('verdictShort.too_few'));
    expect(await shown(1), 'málo čísel').toEqual([]);
    expect(await shown(2), 'dosť čísel').toEqual([msg('mad', { code: 'nonconforming' })]);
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
