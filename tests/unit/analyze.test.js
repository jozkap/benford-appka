'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, ROOT } = require('../helpers/bf');

const BF = load('numbers', 'stats', 'table', 'analyze');
const REF = path.join(ROOT, 'tests/reference');
const ref = JSON.parse(fs.readFileSync(path.join(REF, 'reference.json'), 'utf8'));
const TESTS = ['first', 'second', 'first2'];

const text = (v) => (v === '' ? { t: '', v } : { t: 's', v });
const num = (v) => ({ t: 'n', v: String(v) });
const run = (tokens, options) => BF.analyze(tokens.map(text), { numberFormat: 'dot', ...options });
const codes = (result) => result.warnings.map((w) => w.code);
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

const near = (got, want, eps, what) => assert.ok(Math.abs(got - want) <= eps, `${what}: ${got} != ${want}`);
const nearRelative = (got, want, eps, what) => near(got, want, eps * Math.abs(want), what);

function checkTest(got, want, what) {
  assert.equal(got.n, want.n, what);
  assert.equal(got.verdict, want.state, what);
  nearRelative(got.chi2.value, want.chi2, 1e-9, `${what} chi2`);
  assert.equal(got.chi2.df, want.df);
  if (want.p >= 1e-300) nearRelative(got.chi2.p, want.p, 1e-8, `${what} p`);
  near(got.mad.value, want.mad, 1e-12, `${what} MAD`);
  near(got.mad.expectedByChance, want.madExpectedByChance, 1e-12, `${what} MAD0`);
  assert.equal(got.mad.level, want.madClass, what);
  got.digits.forEach((d, i) => near(d.z, want.z[i], 1e-9, `${what} z ${d.digit}`));
  assert.deepEqual(got.digits.filter((d) => d.flag).map((d) => d.digit), want.flaggedDigits, what);
}

for (const [name, want] of Object.entries(ref.datasets)) {
  test(`referenčný dataset ${name}`, () => {
    const { rows, delimiter } = BF.table.parse(fs.readFileSync(path.join(REF, want.file), 'utf8'));
    const got = BF.analyze(rows.map((r) => r[0]), { delimiter });
    assert.deepEqual(got.counts, { total: want.n, used: want.n, excluded: 0 });
    for (const id of TESTS) {
      assert.deepEqual(got.tests[id].digits.map((d) => d.count), want.counts[id], id);
      checkTest(got.tests[id], want.results[id], `${name} ${id}`);
    }
    assert.equal(got.tests.first.skipped, 0);
    assert.equal(got.tests.second.skipped, want.counts.tooShort);
    assert.equal(got.tests.first2.skipped, want.counts.tooShort);
    near(got.summary.spread90, want.heuristics.spread90, 1e-9, 'spread90');
    assert.deepEqual(codes(got).sort(), [...want.heuristics.warnings].sort());
    assert.deepEqual(got.warnings.find((w) => w.code === 'low_expected')?.params.tests ?? [], want.heuristics.lowExpectedTests);
    assert.deepEqual(got.verdict, {
      code: want.verdict.state,
      conflict: want.verdict.conflict,
      params: { n: want.n, min: 110, unsuitable: want.verdict.suitabilityWarning, alsoIn: want.verdict.extraDeviationIn },
    });
  });
}

test('hraničné vstupy z referencie', () => {
  for (const want of ref.edgeInputs) {
    const got = run(want.tokens, { numberFormat: want.convention });
    assert.deepEqual(got.counts, { total: want.total, used: want.valid, excluded: want.total - want.valid }, want.name);
    assert.deepEqual(Object.fromEntries(got.excluded.map((e) => [e.reason, e.count])), want.excluded, want.name);
    for (const id of TESTS) assert.deepEqual(got.tests[id].digits.map((d) => d.count), want.counts[id], want.name);
    assert.equal(got.tests.second.skipped, want.counts.tooShort, want.name);
    assert.equal(got.verdict.code, want.state);
    assert.deepEqual(codes(got).sort(), [...want.warnings].sort(), want.name);
    assert.deepEqual(got.warnings.find((w) => w.code === 'low_expected')?.params.tests ?? [], want.lowExpectedTests, want.name);
    assert.doesNotMatch(JSON.stringify(got, (_, v) => (Number.isNaN(v) ? 'NaN' : v)), /NaN/);
  }
});

test('upozornenia na vhodnosť z referencie', () => {
  for (const want of ref.heuristics) {
    const got = run(want.tokens);
    near(got.summary.spread90, want.spread90, 1e-9, want.name);
    assert.deepEqual(codes(got).filter((c) => c !== 'low_expected').sort(), [...want.warnings].sort(), want.name);
  }
});

test('rozlíšenie stĺpca a preskočené krátke čísla z referencie', () => {
  for (const want of ref.resolution) {
    const got = run(want.tokens);
    assert.equal(got.tests.second.skipped, want.tooShort, want.name);
    assert.equal(got.tests.first2.n, want.tokens.length - want.tooShort, want.name);
    assert.equal(got.tests.first.n, want.tokens.length);
  }
});

test('hranice upozornení', () => {
  const has = (tokens, code) => codes(run(tokens)).includes(code);
  const spread = (n) => range(n, (i) => `${(1.7 ** i).toFixed(3)}1`);   // široký rozsah, nič iné

  // Menej než 20 čísel sa nehodnotí.
  assert.equal(has(range(19, (i) => String(i + 1)), 'sequential'), false);
  assert.equal(has(range(20, (i) => String(i + 1)), 'sequential'), true);
  // 90 % rovnakých krokov: 21 čísel má 20 krokov.
  const steps = (bad) => range(21, (i) => String(1000 + 70 * i + (i > 20 - bad ? i * i * 1000 : 0)));
  assert.equal(has(steps(2), 'sequential'), true);
  assert.equal(has(steps(3), 'sequential'), false);
  assert.equal(has(range(20, () => '7'), 'sequential'), false, 'nulový krok');
  // Desatinné čísla nie sú poradové.
  assert.equal(has(range(20, (i) => `${i + 1}.5`), 'sequential'), false);
  // duplicates 10 %: 2 z 20 áno, 2 z 21 nie
  assert.equal(has([...spread(19), spread(1)[0]], 'duplicates'), true);
  assert.equal(has([...spread(20), spread(1)[0]], 'duplicates'), false);
  // mixed_signs 10 %
  assert.equal(has(spread(20).map((v, i) => (i < 2 ? `-${v}` : v)), 'mixed_signs'), true);
  assert.equal(has(spread(20).map((v, i) => (i < 1 ? `-${v}` : v)), 'mixed_signs'), false);
  // leading_zeros 5 %
  assert.equal(has([...spread(19), '0123'], 'leading_zeros'), true);
  assert.equal(has([...spread(20), '0123'], 'leading_zeros'), false);
  // price_endings 30 %; 9.95, 9.99 a 9.9
  const prices = ['5.95', '17.99', '301.9', '4.99', '88.95', '1000.99'];
  assert.equal(has([...spread(14), ...prices], 'price_endings'), true);
  assert.equal(has([...spread(15), ...prices], 'price_endings'), false);
  // many_excluded 10 % neprázdnych; prázdne sa nerátajú
  assert.equal(has([...spread(9), 'x', '', '', ''], 'many_excluded'), true);
  assert.equal(has([...spread(10), 'x', ''], 'many_excluded'), false);
  // small_sample
  const many = range(1000, (i) => String(3 ** (i % 30) + i));
  assert.equal(has(many, 'small_sample'), false);
  assert.equal(has(many.slice(1), 'small_sample'), true);
});

test('roky nie sú záporné čísla ani čísla mimo 1800 až 2100', () => {
  const years = (f) => codes(run(range(40, f))).includes('years');
  assert.equal(years((i) => String(1800 + (i * 37) % 301)), true);
  assert.equal(years((i) => `-${1800 + (i * 37) % 301}`), false);
  assert.equal(years((i) => String(2101 + (i * 37) % 301)), false);
  assert.equal(years((i) => (i % 2 ? '1800' : '2100')), true, 'okraje patria dnu');
});

test('veľké a obrovské čísla: presné kroky a žiadne rozpísanie exponentu', () => {
  // Kroky pod presnosťou double.
  const big = range(100, (i) => String(10n ** 20n + BigInt(i) * 3n));
  assert.ok(codes(run(big)).includes('sequential'));
  const started = Date.now();
  const huge = run(range(50, (i) => `${i + 1}e999999999`));
  assert.equal(huge.counts.used, 50);
  assert.equal(huge.summary.min, null);
  assert.equal(huge.summary.max, null);
  near(huge.summary.orders, Math.log10(50), 1e-6, 'orders');
  assert.ok(!codes(huge).includes('sequential'));
  assert.equal(run(range(50, (i) => `${i + 1}e-999999999`)).summary.max, null);
  assert.ok(Date.now() - started < 1000);
});

test('min a max sú z absolútnych hodnôt', () => {
  const { summary } = run(['-250', '3', '1200', '-0.5']);
  assert.equal(summary.min, 0.5);
  assert.equal(summary.max, 1200);
  near(summary.orders, Math.log10(2400), 1e-12, 'orders');
  assert.deepEqual(run(['x']).summary, { min: null, max: null, orders: null, spread90: null });
});

test('bunky podľa typu a prehľad vyradených', () => {
  const cells = [num(36.3), { t: 'd', v: '2024-01-01' }, { t: 'b', v: 'TRUE' }, { t: 'e', v: '#DIV/0!' }, { t: 'f', v: '=A1' },
    num(0), text('1 234,56'), undefined, text(''), text('1,234.5'), text('12 kg'), num('1.5e+300')];
  const got = BF.analyze(cells, { firstRow: 2, numberFormat: 'comma' });
  assert.deepEqual(got.counts, { total: 12, used: 3, excluded: 9 });
  assert.deepEqual(got.excluded, [
    { reason: 'empty', count: 2, examples: [{ row: 9, raw: '' }, { row: 10, raw: '' }] },
    { reason: 'text', count: 1, examples: [{ row: 12, raw: '12 kg' }] },
    { reason: 'zero', count: 1, examples: [{ row: 7, raw: '0' }] },
    { reason: 'date', count: 1, examples: [{ row: 3, raw: '2024-01-01' }] },
    { reason: 'format_conflict', count: 1, examples: [{ row: 11, raw: '1,234.5' }] },
    { reason: 'boolean', count: 1, examples: [{ row: 4, raw: 'TRUE' }] },
    { reason: 'error', count: 1, examples: [{ row: 5, raw: '#DIV/0!' }] },
    { reason: 'formula_no_value', count: 1, examples: [{ row: 6, raw: '=A1' }] },
  ]);
  assert.equal(got.excluded.reduce((sum, e) => sum + e.count, 0), got.counts.excluded);
  const many = run(range(9, () => 'x')).excluded[0];
  assert.equal(many.count, 9);
  assert.deepEqual(many.examples.map((e) => e.row), [1, 2, 3, 4, 5]);
});

test('formát sa bez zadania určí z textových buniek a oddeľovača', () => {
  const max = (tokens, delimiter) => BF.analyze(tokens.map(text), { delimiter }).summary.max;
  assert.equal(max(['1,234', '5,678'], ';'), 5.678);
  assert.equal(max(['1,234', '5,678'], ','), 5678);
  // Číselné bunky XLSX majú bodku vždy, o formáte textov nerozhodujú.
  const mixed = BF.analyze([num('2.5'), num('3.5'), text('12,5')], {});
  assert.equal(mixed.counts.used, 3);
  assert.equal(mixed.summary.max, 12.5);
});

test('index: súčet buniek pod číslicou sa rovná počtu v tabuľke', () => {
  const tokens = range(3000, (i) => (i % 11 === 0 ? 'x' : String((i * 7919) % 5000)));
  const got = run(tokens);
  for (const id of TESTS) {
    for (const d of got.tests[id].digits) {
      const matches = BF.analyze.digitMatcher(got.index, id, d.digit);
      assert.equal(tokens.filter((_, i) => matches(i)).length, d.count, `${id} ${d.digit}`);
    }
  }
  assert.throws(() => BF.analyze.digitMatcher(got.index, 'first', 0), RangeError);
});
