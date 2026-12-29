'use strict';
// AK-16 až AK-23: záver, testy, podrobnosti, počty, upozornenia, nápadné číslice a riadky.
const { test, expect, BF, t, msg, fmt, TESTS, DIGITS } = require('./helpers');
const { reference, file, dataset, firstDigit, ucty, uctyRows, vyradene, fixture } = require('../fixtures/e2e/data');

// Tolerancie z MATH.md, časť 11; p pod 1e-300 sa porovnáva len rádovo.
const TOLERANCE = {
  chi2: (x) => 1e-9 * x,
  p: (x) => (x >= 1e-300 ? 1e-8 * x : 1e-300),
  mad: () => 1e-12,
};
// MATH.md, časť 8: pravdepodobne nevhodné dáta
const UNSUITABLE = ['narrow_range', 'sequential', 'same_length', 'years', 'leading_zeros'];
// Poradie hlavného upozornenia: presnejší dôvod prvý (SPEC, AK-21).
const MAIN_ORDER = ['years', 'sequential', 'leading_zeros', 'narrow_range', 'same_length', 'many_excluded'];
const flat = (text) => text.replace(/\s+/g, ' ').trim();

// Celý záver, aký má podľa referencie vyjsť.
// Nezávislý výpočet číslice, o ktorej má hovoriť veta pri výsledku: z-skóre s korekciou na spojitosť a Bonferroniho hranicou.
function notableOf({ n, counts: { first }, verdict }) {
  if (['consistent', 'too_few'].includes(verdict.state)) return null;
  const list = first.map((count, i) => {
    const p = Math.log10(1 + 1 / (i + 1));
    const diff = Math.abs(count / n - p);
    const c = 1 / (2 * n);
    return { digit: i + 1, p, share: count / n, diff, z: (diff > c ? diff - c : diff) / Math.sqrt(p * (1 - p) / n) };
  }).filter((x) => x.z > 2.7730);          // kvantil 1 − 0,05/18
  return list.sort((a, b) => b.diff - a.diff)[0] || null;
}

function verdictOf(name) {
  const ref = reference.datasets[name];
  return BF.verdictText({ verdict: {
    code: ref.verdict.state,
    conflict: ref.verdict.conflict,
    params: { n: ref.n, min: BF.stats.TESTS.first.minN, unsuitable: ref.verdict.suitabilityWarning, alsoIn: ref.verdict.extraDeviationIn },
  } });
}

for (const name of ['platby', 'obyvatelstvo', 'faktury', 'nahodne', 'vysky']) {
  test(`AK-16 AK-21 záver a upozornenia: ${name}`, async ({ app }) => {
    const ref = reference.datasets[name];
    await app.open();
    await app.add(dataset(name));
    // Základ bez kliknutia: krátky záver, jedna veta, jednotka, počet a najviac jedno upozornenie.
    const code = ref.verdict.state;
    const verdict = app.get('verdict');
    await expect(verdict).toBeVisible();
    await expect(verdict).toHaveAttribute('data-code', code);
    await expect(verdict).toContainText(t(`verdictShort.${code}`));
    const { suitabilityWarning } = ref.verdict;
    await expect(verdict).toContainText(t(`verdictPlain.${code}${code === 'deviation' && suitabilityWarning ? '.warned' : ''}`, { min: 110 }));
    const notable = notableOf(ref);
    const { digit, share, p } = notable || { digit: 1, share: ref.counts.first[0] / ref.n, p: Math.log10(2) };
    const places = notable && fmt.pct(share, 0) === fmt.pct(p, 0) ? 1 : 0;
    await expect(app.get('result-one')).toBeVisible();
    await expect(app.get('result-one')).toHaveText(t(notable ? 'result.notable' : 'result.one', {
      ...(notable && { digit: String(digit) }), observed: fmt.pct(share, places), expected: fmt.pct(p, places) }));
    await expect(app.get('result-one')).toHaveAttribute('data-code', String(digit));
    await app.expectValue('result-one', share);
    await expect(app.get('count-used')).toBeVisible();
    await expect(app.get('count-used')).toHaveAttribute('data-value', String(ref.n));
    await expect(app.get('result-note')).toHaveText(t('verdictNote.always'));
    const unsuitable = ref.heuristics.warnings.filter((x) => UNSUITABLE.includes(x));
    expect(unsuitable.length > 0).toBe(ref.verdict.suitabilityWarning);
    const main = MAIN_ORDER.find((x) => ref.heuristics.warnings.includes(x)) || (ref.n < 1000 && !['too_few', 'inconclusive'].includes(code) ? 'small_sample' : null);
    if (main) await expect(app.get('main-warning')).toHaveText(t(`mainWarning.${main}`));
    else await expect(app.get('main-warning').filter({ visible: true })).toHaveCount(0);
    await expect(app.page.locator('[data-testid^="warning-"]').filter({ visible: true })).toHaveCount(0);

    // Podrobnosti: všetky vety v poradí, vhodnosť pred záverom, stála veta za ním.
    const { before, main: sentence, after } = verdictOf(name);
    const text = flat(await (await app.show('verdict-text')).textContent());
    let at = -1;
    for (const part of [...before, sentence, ...after].map(flat)) {
      const next = text.indexOf(part);
      expect(next, `v závere chýba alebo je na zlom mieste: ${part}\nzáver: ${text}`).toBeGreaterThan(at);
      at = next;
    }
    if (!before.length) expect(text).not.toContain(flat(t('verdictNote.unsuitable')));
    expect(text).toContain(flat(t('verdictNote.always')));

    // Tým istým klikom sa ukážu všetky upozornenia a žiadne nie je navyše.
    for (const w of ref.heuristics.warnings) {
      const params = w === 'low_expected' ? { tests: ref.heuristics.lowExpectedTests } : {};
      await expect(app.get(`warning-${w}`)).toBeVisible();
      await expect(app.get(`warning-${w}`)).toContainText(msg('warning', { code: w, params }));
    }
    const shown = await app.page.locator('[data-testid^="warning-"]').filter({ visible: true })
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.testid.slice('warning-'.length)));
    expect(shown.sort()).toEqual([...ref.heuristics.warnings].sort());
  });
}

test('AK-16 AK-21 jediné číslo: málo dát, ale výpočet prebehne', async ({ app }) => {
  await app.open();
  await app.paste('42');
  await app.confirm(t('input.pastedName'));
  await expect(app.get('verdict')).toHaveAttribute('data-code', 'too_few');
  await expect(app.get('verdict')).toContainText(t('verdictPlain.too_few', { min: 110 }));
  await expect(app.get('main-warning').filter({ visible: true }), 'málo čísel povedal už záver').toHaveCount(0);
  await expect(await app.show('verdict-text')).toContainText(msg('verdict', { code: 'too_few', params: { n: 1 } }));
  await expect(await app.show('digit-first-4')).toHaveAttribute('data-count', '1');
  await expect(await app.show('flags')).toContainText(t('flags.too_few', { min: BF.stats.TESTS.first.minN }));
  await app.expectValue('df-first', 8);
  await expect(app.get('app')).not.toContainText(/NaN|undefined|Infinity/);
});

test('AK-16 AK-18 test bez jediného čísla ukáže pomlčky, nie nuly ani NaN', async ({ app }) => {
  await app.open();
  await app.paste('5\n7\n3');
  await app.confirm(t('input.pastedName'));
  await app.expectValue('skipped-second', 3);
  await expect(await app.show('chi2-second')).toHaveAttribute('data-value', '');
  await expect(await app.show('chi2-second')).toContainText('–');
  await expect(await app.show('p-second')).toContainText('–');
  await app.selectTest('second');
  await expect(app.get('app')).not.toContainText(/NaN|undefined|Infinity/);
});

for (const id of TESTS) {
  test(`AK-17 AK-19 AK-22 graf a tabuľka: ${id}`, async ({ app }) => {
    const { counts, results } = reference.datasets.faktury;
    const { n, flaggedDigits } = results[id];
    const expected = BF.stats.expected(id);
    await app.open();
    await app.add(dataset('faktury'));
    await app.selectTest(id);
    await expect(await app.show(`chart-${id}`)).toBeVisible();
    await expect(await app.show(`digits-${id}`)).toBeVisible();
    const inOrder = await app.get(`digits-${id}`).locator(`[data-testid^="digit-${id}-"]`)
      .evaluateAll((nodes) => nodes.map((x) => [x.dataset.testid, x.dataset.count, x.dataset.flag || null]));
    const direction = (d, i) => (flaggedDigits.includes(d) ? (counts[id][i] / n > expected[i] ? 'high' : 'low') : null);
    expect(inOrder.sort()).toEqual(DIGITS[id].map((d, i) => [`digit-${id}-${d}`, String(counts[id][i]), direction(d, i)]).sort());
    const bars = await app.get(`chart-${id}`).locator(`[data-testid^="bar-${id}-"]`).count();
    expect(bars, 'stĺpce v grafe').toBe(DIGITS[id].length);

    const texts = await app.get(`digits-${id}`).locator('tr').evaluateAll((rows, prefix) => Object.fromEntries(rows
      .map((r) => [r.querySelector(`[data-testid^="${prefix}"]`)?.dataset.testid,
        [r.textContent, ...[...r.querySelectorAll('[aria-label]')].map((x) => x.getAttribute('aria-label'))].join(' ').replace(/\s+/g, ' ')])
      .filter(([key]) => key)), `digit-${id}-`);
    DIGITS[id].forEach((d, i) => {
      const observed = counts[id][i] / n;
      const row = texts[`digit-${id}-${d}`];
      expect(row, `číslica ${d} nemá riadok tabuľky`).toBeTruthy();
      for (const part of [fmt.int(counts[id][i]), fmt.pct(observed), fmt.pct(expected[i]), fmt.pp(observed - expected[i])]) {
        expect(row, `riadok číslice ${d}`).toContain(flat(part));
      }
      for (const flag of ['high', 'low']) {
        if (direction(d, i) === flag) expect(row, `smer pri číslici ${d}`).toContain(t(`flag.${flag}`));
        else expect(row, `smer pri číslici ${d}`).not.toContain(t(`flag.${flag}`));
      }
    });

    // Súhrn nápadných číslic patrí zvolenému testu.
    const flags = await app.show('flags');
    for (const d of flaggedDigits) {
      const i = DIGITS[id].indexOf(d);
      await expect(flags).toContainText(t('flags.item', { digit: d, observed: fmt.pct(counts[id][i] / n), expected: fmt.pct(expected[i]) }));
      await expect(flags).toContainText(t(`flag.${direction(d, i)}`));
    }
    await expect(flags).not.toContainText(/podozriv/i);
  });
}

test('AK-22 bez nápadných číslic to appka povie', async ({ app }) => {
  await app.open();
  await app.add(dataset('platby'));
  await expect(await app.show('flags')).toContainText(t('flags.none'));
  await app.show('digits-first');
  await expect(app.get('digits-first').locator('[data-flag]')).toHaveCount(0);
});

for (const name of ['obyvatelstvo', 'faktury', 'nahodne']) {
  test(`AK-18 AK-19 podrobnosti sa zhodujú s referenciou: ${name}`, async ({ app }) => {
    const ref = reference.datasets[name];
    await app.open();
    await app.add(dataset(name));
    for (const id of TESTS) {
      const r = ref.results[id];
      const text = async (anchor, expected) => expect(await app.show(`${anchor}-${id}`)).toContainText(expected);
      await app.expectValue(`chi2-${id}`, r.chi2, TOLERANCE.chi2(r.chi2));
      await text('chi2', fmt.num(r.chi2, 3));
      await app.expectValue(`df-${id}`, r.df);
      await app.expectValue(`p-${id}`, r.p, TOLERANCE.p(r.p));
      await text('p', fmt.p(r.p));
      await app.expectValue(`mad-${id}`, r.mad, TOLERANCE.mad());
      await text('mad', fmt.num(r.mad, 5));
      await app.expectValue(`mad-chance-${id}`, r.madExpectedByChance, TOLERANCE.mad());
      await text('mad-chance', fmt.num(r.madExpectedByChance, 5));
      await app.expectValue(`skipped-${id}`, id === 'first' ? 0 : ref.counts.tooShort);
      await expect(await app.show(`level-${id}`)).toHaveAttribute('data-code', r.madClass);
      await text('level', msg('mad', { code: r.madClass }));
      await expect(await app.show(`verdict-${id}`)).toHaveAttribute('data-code', r.state);
      // Kritická hodnota a hranice pásiem sú v podrobnostiach toho istého testu.
      await expect(app.get('details-panel')).toContainText(fmt.num(BF.stats.TESTS[id].critical, 3));
      for (const limit of BF.stats.TESTS[id].madLimits) await expect(app.get('details-panel')).toContainText(fmt.num(limit));
    }
  });
}

test('AK-18 podrobnosti sa rozbalia a obsahujú vzorce, zdroj hraníc a obmedzenia', async ({ app }) => {
  await app.open();
  await app.add(dataset('platby'));
  const toggle = await app.show('details-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(app.get('details-panel').filter({ visible: true })).toHaveCount(0);
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  const panel = app.get('details-panel');
  await expect(panel).toBeVisible();
  // Rukopis sádže dolný index ako <sub>i</sub>.
  const plain = (text) => flat(text).replace(/ᵢ/g, 'i');
  const text = plain(await panel.textContent());
  for (const key of ['formula.first', 'formula.chi2', 'formula.mad', 'formula.madChance', 'method.mad', 'limits.chance', 'limits.bounds']) {
    expect(text, key).toContain(plain(t(key)));
  }
  await app.closeDetails();
});

test('AK-20 počty a vyradené hodnoty podľa dôvodu s príkladmi', async ({ app, page }) => {
  await app.open();
  await app.add(vyradene.file);
  await app.expectValue('count-total', vyradene.total);
  await app.expectValue('count-used', vyradene.used);
  await app.expectValue('count-excluded', vyradene.total - vyradene.used);
  for (const [reason, examples] of Object.entries(vyradene.excluded)) {
    await app.expectValue(`excluded-${reason}`, examples.length);
    const item = await app.show(`excluded-${reason}`);
    await expect(item).toContainText(msg('reason', { code: reason }));
    for (const { row, raw } of examples) {
      await expect(item).toContainText(raw === '' ? t('excluded.exampleEmpty', { row }) : t('excluded.example', { row, value: raw }));
      if (raw === '') await expect(item, 'visiaca dvojbodka').not.toContainText(`${t('excluded.exampleEmpty', { row })}:`);
    }
  }
  const shown = await page.locator('[data-testid^="excluded-"]').filter({ visible: true }).count();
  expect(shown).toBe(Object.keys(vyradene.excluded).length);
});

test('AK-23 nadpis riadkov rozlíši prvú číslicu, druhú číslicu a dvojicu', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  for (const lang of ['sk', 'en']) {
    await app.lang(lang);
    for (const [id, digit] of [['first', 1], ['second', 0], ['first2', 10]]) {
      await app.selectTest(id);
      await app.openRows(`digit-${id}-${digit}`);
      await expect(app.get('rows-panel')).toContainText(t(`rows.title.${id}`, { digit: String(digit) }));
    }
  }
});

test('AK-23 riadky číslice: počet, obsah, stránkovanie po 50 a zavretie', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  const ones = uctyRows.filter((r) => firstDigit(r.sum) === 1);
  await expect(await app.show('digit-first-1')).toHaveAttribute('data-count', String(ones.length));
  await app.openRows('digit-first-1');
  await expect(app.get('rows-panel')).toBeInViewport();
  await expect(await app.show('digit-first-1')).toHaveAttribute('aria-pressed', 'true');
  await expect(await app.show('digit-first-3')).toHaveAttribute('aria-pressed', 'false');
  await app.expectValue('rows-total', ones.length);
  const seen = [];
  for (const size of [50, 50, 20]) {
    await expect(app.get('rows-item')).toHaveCount(size);
    const page = await app.rows();
    page.forEach(({ row, text }, i) => {
      const source = ones[seen.length + i];
      expect(row).toBe(source.row);
      for (const part of [String(source.row), source.sum, source.name, source.pieces]) expect(text).toContain(part);
    });
    seen.push(...page);
    if (seen.length < ones.length) {
      await app.get('rows-next').click();
      await expect(app.get('rows-item').first()).toHaveAttribute('data-row', String(ones[seen.length].row));
    }
  }
  expect(seen).toHaveLength(ones.length);
  await expect(app.get('rows-next').filter({ visible: true }).and(app.page.locator(':enabled'))).toHaveCount(0);
  await app.get('rows-prev').click();
  await expect(app.get('rows-item').first()).toHaveAttribute('data-row', String(ones[50].row));
  await app.get('rows-prev').click();
  await expect(app.get('rows-item').first()).toHaveAttribute('data-row', String(ones[0].row));
  await expect(app.get('rows-prev').filter({ visible: true }).and(app.page.locator(':enabled'))).toHaveCount(0);
  await app.get('rows-close').click();
  await expect(app.get('rows-panel').filter({ visible: true })).toHaveCount(0);
});

test('AK-23 klik na stĺpec grafu ukáže tie isté riadky, aj pre dvojicu', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await app.openRows('bar-first-3');
  await app.expectValue('rows-total', uctyRows.filter((r) => firstDigit(r.sum) === 3).length);
  await expect(app.get('rows-item').first()).toContainText('Firma 013');

  await app.selectTest('first2');
  const pairs = uctyRows.filter((r) => r.sum.startsWith('11'));
  await expect(await app.show('digit-first2-11')).toHaveAttribute('data-count', String(pairs.length));
  await app.openRows('digit-first2-11');
  await app.expectValue('rows-total', pairs.length);
  await expect(app.get('rows-item').first()).toContainText(pairs[0].name);
});

test('AK-23 číslica bez výskytu ukáže prázdny stav', async ({ app }) => {
  await app.open();
  await app.add(ucty);
  await expect(await app.show('digit-first-9')).toHaveAttribute('data-count', '0');
  await app.openRows('digit-first-9');
  await expect(app.get('rows-empty')).toBeVisible();
  await expect(app.get('rows-empty')).toContainText(t('rows.empty'));
  await expect(app.get('rows-item').filter({ visible: true })).toHaveCount(0);
});

test('AK-23 najviac 8 ďalších stĺpcov a zmena dát riadky zavrie', async ({ app }) => {
  await app.open();
  const names = Array.from({ length: 12 }, (_, i) => `s${i + 1}`);
  await app.add(file('siroky.csv', `suma;${names.join(';')}\n${[15, 27].map((x) => `${x};${names.map((s) => `${s}hodnota`).join(';')}`).join('\n')}`));
  await app.openRows('digit-first-1');
  await expect(app.get('rows-item')).toHaveCount(1);
  await expect(app.get('rows-item')).toContainText('s8hodnota');
  await expect(app.get('rows-item')).not.toContainText('s9hodnota');
  await app.add(fixture('csv/utf8.csv'));
  await expect(app.get('rows-item').filter({ hasText: 's8hodnota' }).filter({ visible: true })).toHaveCount(0);
});
