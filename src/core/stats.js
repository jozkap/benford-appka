// Očakávané podiely, chí-kvadrát, MAD a z-skóre (U-2).
// API: docs/SPEC.md, časť 6. Vzorce a hranice: docs/MATH.md, časti 1 a 4 až 7.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const ALPHA = 0.05;
  const NOTE_ALPHA = 0.025;      // lokálna odchýlka, MATH.md časť 7

  const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const share = (d) => Math.log1p(1 / d) / Math.LN10;
  const sum = (values) => values.reduce((a, b) => a + b, 0);

  // critical je 95. percentil chí-kvadrát rozdelenia pre df = počet tried - 1.
  // Hranica 0,012 pri druhej číslici je sporná, pozri MATH.md, časť 4.2.
  const TESTS = {
    first: {
      labels: range(1, 9), expected: range(1, 9).map(share),
      minN: 110, recommendedN: 1000, critical: 15.507313055865454, madLimits: [0.006, 0.012, 0.015],
    },
    second: {
      labels: range(0, 9), expected: range(0, 9).map((d) => sum(range(1, 9).map((j) => share(10 * j + d)))),
      minN: 59, recommendedN: 2000, critical: 16.91897760462045, madLimits: [0.008, 0.010, 0.012],
    },
    first2: {
      labels: range(10, 99), expected: range(10, 99).map(share),
      minN: 1146, recommendedN: 3000, critical: 112.02198574980787, madLimits: [0.0012, 0.0018, 0.0022],
    },
  };
  for (const t of Object.values(TESTS)) {
    Object.values(t).forEach(Object.freeze);
    Object.freeze(t);
  }
  Object.freeze(TESTS);

  function getTest(testId) {
    if (!Object.hasOwn(TESTS, testId)) throw new RangeError(`Neznámy test: ${testId}`);
    return TESTS[testId];
  }

  const expected = (testId) => getTest(testId).expected.slice();

  function digitOf(sig, testId) {
    getTest(testId);
    if (testId === 'first') return sig.length < 1 ? null : Number(sig[0]);
    if (sig.length < 2) return null;
    return Number(testId === 'second' ? sig[1] : sig.slice(0, 2));
  }

  // --- p-hodnota: regularizovaná horná neúplná gama funkcia, MATH.md časť 5
  const LANCZOS = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];

  function lnGamma(a) {          // a >= 0,5
    const z = a - 1;
    let s = LANCZOS[0];
    for (let i = 1; i < LANCZOS.length; i++) s += LANCZOS[i] / (z + i);
    const t = z + 7.5;
    return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(s);
  }

  function gammaQ(a, x) {
    if (x <= 0) return 1;
    if (x === Infinity) return 0;
    const factor = Math.exp(a * Math.log(x) - x - lnGamma(a));
    if (x < a + 1) {
      let term = 1 / a;
      let series = term;
      for (let k = 1; term >= series * 1e-17; k++) {
        term *= x / (a + k);
        series += term;
      }
      return Math.max(0, 1 - factor * series);
    }
    // Reťazový zlomok (Lentz). Chvost sa počíta priamo, nie ako 1 - P, inak by sa malé p stratilo.
    let b = x + 1 - a;
    let c = Infinity;
    let d = 1 / b;
    let h = d;
    for (let i = 1; i < 10000; i++) {
      const an = -i * (i - a);
      b += 2;
      d = 1 / (an * d + b);
      c = b + an / c;
      h *= c * d;
      if (Math.abs(c * d - 1) < 1e-15) break;
    }
    return factor * h;
  }

  function chi2p(x, df) {
    if (Number.isNaN(x) || !(df >= 1)) throw new RangeError(`Neplatný vstup: x = ${x}, df = ${df}`);
    return gammaQ(df / 2, x / 2);
  }

  // --- pásmo MAD a záver
  function madLevel(testId, mad) {
    const [close, acceptable, marginal] = getTest(testId).madLimits;
    if (mad <= close) return 'close';
    if (mad <= acceptable) return 'acceptable';
    return mad <= marginal ? 'marginal' : 'nonconforming';
  }

  // MATH.md, časť 7: {code, conflict}. conflict = MAD a chí-kvadrát ukazujú opačným smerom.
  function verdict(testId, n, mad, p) {
    if (n < getTest(testId).minN) return { code: 'too_few', conflict: false };
    const level = madLevel(testId, mad);
    const small = level === 'close' || level === 'acceptable';
    const significant = p < ALPHA;
    if (small) return { code: significant ? 'small_deviation' : 'consistent', conflict: significant };
    if (!significant) return { code: 'inconclusive', conflict: true };
    return { code: level === 'marginal' ? 'small_deviation' : 'deviation', conflict: false };
  }

  function evaluateDigit(digit, count, n, P, classes, enough) {
    if (n === 0) {
      return { digit, count, expectedCount: null, observed: null, expected: P, diff: null, z: null, p: null, flag: null };
    }
    const observed = count / n;
    const diff = observed - P;
    const distance = Math.abs(diff);
    const correction = 1 / (2 * n);
    const absZ = (distance - (correction < distance ? correction : 0)) / Math.sqrt(P * (1 - P) / n);
    const p = Math.min(1, classes * chi2p(absZ * absZ, 1));
    const flagged = enough && p < ALPHA;
    return {
      digit, count, expectedCount: n * P, observed, expected: P, diff,
      z: diff < 0 ? -absZ : absZ,
      p,
      flag: flagged ? (diff > 0 ? 'high' : 'low') : null,
    };
  }

  // counts: početnosti v poradí tried testu. skipped: použité čísla s nedostatkom číslic.
  function evaluate(counts, testId, skipped = 0) {
    const test = getTest(testId);
    const P = test.expected;
    const k = P.length;
    if (counts.length !== k || !Array.from(counts).every((c) => Number.isSafeInteger(c) && c >= 0)) {
      throw new RangeError(`Test ${testId} potrebuje ${k} nezáporných celých početností`);
    }
    const n = sum(Array.from(counts));
    const enough = n >= test.minN;
    const digits = P.map((share, i) => evaluateDigit(test.labels[i], counts[i], n, share, k, enough));

    const chi2 = {
      value: null, df: k - 1, critical: test.critical, alpha: ALPHA,
      p: null, significant: false, minExpected: null, reliable: enough,
    };
    const mad = { value: null, level: null, thresholds: test.madLimits.slice(), expectedByChance: null };
    if (n > 0) {
      chi2.value = sum(digits.map((d) => (d.count - d.expectedCount) ** 2 / d.expectedCount));
      chi2.p = chi2p(chi2.value, chi2.df);
      chi2.significant = chi2.p < ALPHA;
      chi2.minExpected = Math.min(...digits.map((d) => d.expectedCount));
      mad.value = sum(digits.map((d) => Math.abs(d.diff))) / k;
      mad.level = madLevel(testId, mad.value);
      mad.expectedByChance = sum(P.map((q) => Math.sqrt(2 * q * (1 - q) / (Math.PI * n)))) / k;
    }
    return { id: testId, n, skipped, verdict: verdict(testId, n, mad.value, chi2.p).code, digits, chi2, mad };
  }

  // TESTS, NOTE_ALPHA, madLevel a verdict sú vnútorné, pre analyze; návrhy ich nepoužívajú.
  BF.stats = { expected, digitOf, evaluate, chi2p, TESTS, ALPHA, NOTE_ALPHA, madLevel, verdict };
})();
