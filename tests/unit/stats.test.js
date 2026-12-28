'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');
const ref = require('../reference/reference.json');

const { stats } = load('stats');
const tol = ref.meta.tolerance;
const IDS = ['first', 'second', 'first2'];

function near(got, want, { abs = 0, rel = 0 }, what) {
  assert.ok(Math.abs(got - want) <= Math.max(abs, rel * Math.abs(want)), `${what}: ${got}, má byť ${want}`);
}
function nearP(got, want, what) {
  if (want >= 1e-300) near(got, want, { rel: tol.pRelative }, what);
  else assert.ok(got >= 0 && got <= 1e-300, `${what}: ${got}`);
}

function checkResult(got, want, what) {
  assert.equal(got.n, want.n, what);
  assert.equal(got.chi2.df, want.df, what);
  near(got.chi2.value, want.chi2, { rel: tol.chi2Relative }, `${what} chi2`);
  nearP(got.chi2.p, want.p, `${what} p`);
  near(got.mad.value, want.mad, { abs: tol.madAbsolute }, `${what} MAD`);
  near(got.mad.expectedByChance, want.madExpectedByChance, { abs: tol.madAbsolute }, `${what} MAD náhodou`);
  assert.equal(got.mad.level, want.madClass, what);
  assert.equal(got.verdict, want.state, what);
  assert.equal(got.digits.length, want.z.length);
  got.digits.forEach((d, i) => {
    near(d.z, want.z[i], { abs: tol.zAbsolute }, `${what} z ${d.digit}`);
    nearP(d.p, want.pBonferroni[i], `${what} p ${d.digit}`);
  });
  assert.deepEqual(got.digits.filter((d) => d.flag).map((d) => d.digit), want.flaggedDigits, `${what} nápadné`);
}

test('reference.json: konštanty', () => {
  assert.equal(stats.ALPHA, ref.alpha);
  assert.equal(stats.NOTE_ALPHA, ref.noteAlpha);
  for (const id of IDS) {
    const t = stats.TESTS[id];
    assert.deepEqual([...t.labels], ref.labels[id]);
    assert.equal(t.minN, ref.minN[id]);
    assert.equal(t.recommendedN, ref.recommendedN[id]);
    assert.deepEqual([...t.madLimits], ref.madLimits[id]);
    near(t.critical, ref.chi2Critical05[id], { rel: tol.chi2Relative }, `${id} kritická hodnota`);
    nearP(stats.chi2p(t.critical, t.labels.length - 1), ref.alpha, `${id} p kritickej hodnoty`);
    // Bonferroniho hranica z sa nikde neukladá, vychádza z p-hodnoty číslice.
    nearP(t.labels.length * stats.chi2p(ref.zCritical05Bonferroni[id] ** 2, 1), ref.alpha, `${id} hranica z`);
  }
});

test('reference.json: očakávané podiely', () => {
  for (const id of IDS) {
    const got = stats.expected(id);
    assert.equal(got.length, ref.probabilities[id].length);
    got.forEach((p, i) => near(p, ref.probabilities[id][i], { abs: tol.probability }, `${id} ${i}`));
    near(got.reduce((a, b) => a + b, 0), 1, { abs: 1e-12 }, `${id} súčet`);
  }
});

test('expected vráti kópiu, volajúci nepokazí výpočet', () => {
  stats.expected('first')[0] = 5;
  near(stats.expected('first')[0], ref.probabilities.first[0], { abs: tol.probability }, 'P(1)');
});

test('reference.json: chi2Sf', () => {
  assert.ok(ref.chi2Sf.length > 0);
  for (const { df, x, p } of ref.chi2Sf) nearP(stats.chi2p(x, df), p, `df ${df}, x ${x}`);
});

test('chi2p: krajné hodnoty', () => {
  assert.equal(stats.chi2p(0, 8), 1);
  assert.equal(stats.chi2p(Infinity, 8), 0);
  assert.equal(stats.chi2p(1e9, 8), 0);
  assert.throws(() => stats.chi2p(NaN, 8), RangeError);
  assert.throws(() => stats.chi2p(1, 0), RangeError);
});

test('reference.json: vectors', async (t) => {
  assert.ok(ref.vectors.length > 0);
  for (const v of ref.vectors) {
    await t.test(`${v.test}: ${v.name}`, () => checkResult(stats.evaluate(v.counts, v.test, 0), v.expected, v.name));
  }
});

test('reference.json: výsledky ukážok z ich početností', async (t) => {
  for (const [name, d] of Object.entries(ref.datasets)) {
    await t.test(name, () => {
      for (const id of IDS) checkResult(stats.evaluate(d.counts[id], id, 0), d.results[id], `${name} ${id}`);
    });
  }
});

test('reference.json: states', () => {
  assert.ok(ref.states.length > 0);
  for (const s of ref.states) {
    assert.equal(stats.verdict(s.test, s.n, s.mad, s.p).code, s.state, JSON.stringify(s));
  }
});

test('conflict platí len v riadkoch 3 a 4 rozhodovacej tabuľky', () => {
  const conflict = (n, mad, p) => stats.verdict('first', n, mad, p).conflict;
  assert.equal(conflict(109, 0.001, 0.01), false);     // too_few
  assert.equal(conflict(1000, 0.012, 0.05), false);    // consistent
  assert.equal(conflict(1000, 0.012, 0.0499), true);   // small_deviation, malé MAD
  assert.equal(conflict(1000, 0.0121, 0.05), true);    // inconclusive
  assert.equal(conflict(1000, 0.015, 0.0499), false);  // small_deviation, hraničné MAD
  assert.equal(conflict(1000, 0.0151, 0.0499), false); // deviation
  for (const [name, d] of Object.entries(ref.datasets)) {
    const r = d.results.first;
    assert.equal(stats.verdict('first', r.n, r.mad, r.p).conflict, d.verdict.conflict, name);
  }
});

test('hranica MAD patrí do lepšej kategórie', () => {
  for (const id of IDS) {
    ref.madLimits[id].forEach((limit, i) => {
      const levels = ['close', 'acceptable', 'marginal', 'nonconforming'];
      assert.equal(stats.madLevel(id, limit), levels[i]);
      assert.equal(stats.madLevel(id, limit + 1e-12), levels[i + 1]);
    });
  }
});

test('digitOf', () => {
  assert.deepEqual(IDS.map((id) => stats.digitOf('4071', id)), [4, 0, 40]);
  assert.deepEqual(IDS.map((id) => stats.digitOf('5', id)), [5, null, null]);
  assert.deepEqual(IDS.map((id) => stats.digitOf('50', id)), [5, 0, 50]);
  assert.equal(stats.digitOf('', 'first'), null);
  assert.throws(() => stats.digitOf('5', 'third'), RangeError);
});

test('evaluate: tvar podľa SPEC a odvodené polia', () => {
  const r = stats.evaluate([110, 0, 0, 0, 0, 0, 0, 0, 0], 'first', 7);
  assert.deepEqual(Object.keys(r), ['id', 'n', 'skipped', 'verdict', 'digits', 'chi2', 'mad']);
  assert.deepEqual(Object.keys(r.digits[0]),
    ['digit', 'count', 'expectedCount', 'observed', 'expected', 'diff', 'z', 'p', 'flag']);
  assert.deepEqual([r.id, r.n, r.skipped], ['first', 110, 7]);
  assert.deepEqual(r.digits.map((d) => d.flag), ['high', 'low', 'low', 'low', 'low', null, null, null, null]);
  near(r.chi2.minExpected, 110 * ref.probabilities.first[8], { rel: 1e-12 }, 'minExpected');
  assert.equal(r.chi2.significant, true);
  assert.equal(r.chi2.reliable, true);
  assert.deepEqual(r.mad.thresholds, ref.madLimits.first);
});

test('AK-22: pod minimom sa číslice neoznačia, ani keď je odchýlka obrovská', () => {
  const r = stats.evaluate([109, 0, 0, 0, 0, 0, 0, 0, 0], 'first', 0);
  assert.ok(r.digits[0].p < ref.alpha);
  assert.ok(r.digits.every((d) => d.flag === null));
  assert.equal(r.verdict, 'too_few');
  assert.equal(r.chi2.reliable, false);
});

test('n = 0 dá null, nikdy NaN', () => {
  for (const id of IDS) {
    const r = stats.evaluate(ref.labels[id].map(() => 0), id, 3);
    assert.deepEqual([r.n, r.skipped, r.verdict], [0, 3, 'too_few']);
    assert.deepEqual([r.chi2.value, r.chi2.p, r.chi2.minExpected, r.chi2.significant, r.chi2.reliable], [null, null, null, false, false]);
    assert.deepEqual([r.mad.value, r.mad.level, r.mad.expectedByChance], [null, null, null]);
    for (const d of r.digits) {
      assert.deepEqual([d.count, d.expectedCount, d.observed, d.diff, d.z, d.p, d.flag], [0, null, null, null, null, null, null]);
      assert.ok(d.expected > 0);
    }
  }
});

test('veľmi veľké početnosti zostanú konečné', () => {
  const r = stats.evaluate([5e6, 0, 0, 0, 0, 0, 0, 0, 0], 'first', 0);
  assert.equal(r.chi2.p, 0);
  for (const x of [r.chi2.value, r.mad.value, ...r.digits.flatMap((d) => [d.z, d.p])]) assert.ok(Number.isFinite(x));
});

test('chybné početnosti sú chyba programu', () => {
  for (const bad of [[1, 2, 3], [-1, 0, 0, 0, 0, 0, 0, 0, 0], [0.5, 0, 0, 0, 0, 0, 0, 0, 0], [NaN, 0, 0, 0, 0, 0, 0, 0, 0]]) {
    assert.throws(() => stats.evaluate(bad, 'first', 0), RangeError);
  }
  assert.throws(() => stats.evaluate([], 'third', 0), RangeError);
});
