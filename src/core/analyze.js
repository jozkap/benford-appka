// BF.analyze: vyhodnotenie jedného stĺpca (U-7).
// API: docs/SPEC.md, časť 6. Pravidlá: docs/MATH.md, časti 2.3, 3.3, 3.4, 7 a 8.
//
//   BF.analyze(cells, {firstRow, numberFormat, delimiter})
//     cells         bunky stĺpca bez hlavičky; chýbajúca bunka smie byť undefined
//     firstRow      číslo riadka prvej bunky, predvolene 1
//     numberFormat  'comma' | 'dot'; bez neho sa určí z buniek a oddeľovača súboru
//   Vráti časť Dataset, ktorá závisí len od čísel, a pole index pre výpis riadkov:
//     index.first[i]   prvá číslica bunky i, 0 = vyradená
//     index.first2[i]  prvé dve číslice bunky i, 0 = vyradená alebo preskočená
//
// BF.analyze.readCell, detectFormat, isOrdinal a digitMatcher sú vnútorné, pre engine; návrhy ich nepoužívajú.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const REASONS = ['empty', 'text', 'zero', 'date', 'format_conflict', 'boolean', 'error', 'formula_no_value'];
  const TEST_IDS = ['first', 'second', 'first2'];
  const MAX_EXAMPLES = 5;
  const MIN_FOR_HEURISTICS = 20;
  const MIN_FOR_ORDINAL = 3;
  const NARROW_ORDERS = 1.5;
  const UNSUITABLE = new Set(['narrow_range', 'sequential', 'same_length', 'years', 'leading_zeros']);
  // Dlhšie celé čísla sa pri kontrole poradových čísel nerozpisujú: exponent v texte môže byť 999999999.
  const MAX_INT_DIGITS = 1000;

  const fail = (reason) => ({ ok: false, reason });

  // Bunka ako číslo, alebo dôvod vyradenia (MATH.md 3.1 a 3.3).
  function readCell(cell, format) {
    switch (cell ? cell.t : '') {
      case 's': return BF.numbers.parse(cell.v, format);
      case 'n': return BF.numbers.fromDouble(Number(cell.v));
      case 'd': return fail('date');
      case 'b': return fail('boolean');
      case 'e': return fail('error');
      case 'f': return fail('formula_no_value');
      default: return fail('empty');
    }
  }

  // Číselné bunky XLSX sú jednoznačné, o formáte rozhodujú len textové.
  const detectFormat = (cells, delimiter = null) =>
    BF.numbers.detectFormat(cells.filter((c) => c && c.t === 's').map((c) => c.v), delimiter);

  // MATH.md 2.3: najväčší počet desatinných miest, ktorý má aspoň 5 % hodnôt.
  function resolution(values) {
    if (!values.length) return 0;
    const sorted = Float64Array.from(values, (v) => v.decimals).sort();
    return sorted[sorted.length - Math.max(1, Math.ceil(values.length / 20))];
  }

  // ---- rozsah hodnôt ----

  // sig nemá koncové nuly, preto sa pri rovnakom ráde dá porovnať ako text.
  const isLess = (a, b) => (a.exp10 !== b.exp10 ? a.exp10 < b.exp10 : a.sig < b.sig);
  const log10 = (v) => v.exp10 + Math.log10(Number(`${v.sig[0]}.${v.sig.slice(1, 17) || 0}`));

  function toDouble(v) {
    const x = Number(`${v.sig[0]}.${v.sig.slice(1) || 0}e${v.exp10}`);
    return Number.isFinite(x) && x > 0 ? x : null;
  }

  function quantile(sorted, q) {
    const at = (sorted.length - 1) * q;
    const i = Math.floor(at);
    const next = sorted[Math.min(i + 1, sorted.length - 1)];
    return sorted[i] + (at - i) * (next - sorted[i]);
  }

  function summarize(values) {
    if (!values.length) return { min: null, max: null, orders: null, spread90: null };
    let min = values[0];
    let max = values[0];
    for (const v of values) {
      if (isLess(v, min)) min = v;
      if (isLess(max, v)) max = v;
    }
    const logs = Float64Array.from(values, log10).sort();
    return {
      min: toDouble(min),
      max: toDouble(max),
      orders: log10(max) - log10(min),
      spread90: quantile(logs, 0.95) - quantile(logs, 0.05),
    };
  }

  // ---- vhodnosť dát, MATH.md časť 8; podiely sa porovnávajú v celých číslach ----

  function count(values, test) {
    let n = 0;
    for (const v of values) if (test(v)) n++;
    return n;
  }

  // Hodnoty celočíselného stĺpca ako Number, ak sa doň zmestia presne, inak ako BigInt.
  // null je číslo dlhšie než MAX_INT_DIGITS; s ničím sa nerovná.
  function toIntegers(values) {
    if (values.every((v) => v.exp10 < 15)) {
      return values.map((v) => v.sign * Number(v.sig.padEnd(v.exp10 + 1, '0')));
    }
    return values.map((v) => (v.exp10 < MAX_INT_DIGITS
      ? BigInt(v.sign) * BigInt(v.sig.padEnd(v.exp10 + 1, '0')) : null));
  }

  // x sú Number, alebo BigInt a null z toIntegers.
  function isSequential(x, countDistinct = () => new Set(x).size) {
    const n = x.length;
    const step = (i) => (x[i] === null || x[i - 1] === null ? null : x[i] - x[i - 1]);

    // Krok, ktorý má 90 % dvojíc, je väčšinový. Nájde ho jeden prechod bez ukladania všetkých rozdielov.
    let candidate = null;
    let votes = 0;
    for (let i = 1; i < n; i++) {
      const d = step(i);
      if (votes === 0) candidate = d;
      votes += d === candidate ? 1 : -1;
    }
    if (candidate !== null && candidate != 0) { // 0 aj 0n
      let same = 0;
      for (let i = 1; i < n; i++) if (step(i) === candidate) same++;
      if (same * 10 >= (n - 1) * 9) return true;
    }

    if (x.includes(null)) return false;
    let min = x[0];
    let max = x[0];
    for (const v of x) {
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return Number(max - min) + 1 <= 1.1 * n && countDistinct() * 100 >= n * 95;
  }

  const isYearNumber = (x) => x >= 1800 && x <= 2100;
  const isYear = (v) => v.exp10 === 3 && v.sign > 0 && isYearNumber(Number(v.sig.padEnd(4, '0')));

  const isPriceEnding = (v) => (v.decimals === 2 && /9[59]$/.test(v.sig)) || (v.decimals === 1 && v.sig.endsWith('9'));

  // Poradové čísla alebo letopočty; len na predvoľbu stĺpca, preto stačí menej čísel než pri upozornení.
  // Volá sa aj na desiatky stĺpcov: desatinné číslo ukončí čítanie hneď a bežné celé číslo sa nerozoberá.
  function isOrdinal(cells, format) {
    const x = [];
    let hasLong = false;    // číslo nad 15 číslic; bez neho sa počíta v Number
    for (const cell of cells) {
      if ((cell.t === 's' || cell.t === 'n') && /^[1-9]\d{0,14}$/.test(cell.v)) {
        x.push(Number(cell.v));
        continue;
      }
      const value = readCell(cell, format);
      if (!value.ok) continue;
      if (value.decimals > 0) return false;
      const [integer] = toIntegers([value]);
      if (typeof integer !== 'number') hasLong = true;
      x.push(integer);
    }
    const n = x.length;
    if (n < MIN_FOR_ORDINAL) return false;
    if (count(x, isYearNumber) * 100 >= n * 95) return true;
    return isSequential(hasLong ? x.map((v) => (v === null ? null : BigInt(v))) : x);
  }

  function dataWarnings(values, spread90) {
    const n = values.length;
    if (n < MIN_FOR_HEURISTICS) return [];
    const found = [];
    const atLeast = (part, percent) => part * 100 >= n * percent;

    const repeats = new Map();
    let mostRepeated = 0;
    for (const v of values) {
      const key = `${v.sign}|${v.sig}|${v.exp10}`;
      const times = (repeats.get(key) || 0) + 1;
      repeats.set(key, times);
      if (times > mostRepeated) mostRepeated = times;
    }

    if (spread90 < NARROW_ORDERS) found.push('narrow_range');
    if (values.every((v) => v.decimals === 0)) {
      if (isSequential(toIntegers(values), () => repeats.size)) found.push('sequential');
      const lengths = new Map();
      for (const v of values) lengths.set(v.exp10 + 1, (lengths.get(v.exp10 + 1) || 0) + 1);
      if ([...lengths].some(([length, times]) => length >= 5 && atLeast(times, 95))) found.push('same_length');
      if (atLeast(count(values, isYear), 95)) found.push('years');
    }
    if (atLeast(count(values, (v) => v.leadingZero), 5)) found.push('leading_zeros');
    if (atLeast(mostRepeated, 10) || repeats.size * 4 < n) found.push('duplicates');
    if (atLeast(count(values, isPriceEnding), 30)) found.push('price_endings');
    const negative = count(values, (v) => v.sign < 0);
    if (atLeast(Math.min(negative, n - negative), 10)) found.push('mixed_signs');
    return found;
  }

  // ---- záver, MATH.md časť 7 ----

  // Testy, v ktorých sa ukazuje odchýlka, hoci hlavný záver ju nehlási ako výraznú.
  function localDeviations(tests, code) {
    if (code === 'deviation' || code === 'too_few') return [];
    return ['second', 'first2'].filter((id) => {
      const t = tests[id];
      return t.verdict !== 'too_few' && t.chi2.p < BF.stats.NOTE_ALPHA
        && (t.verdict === 'deviation' || t.digits.some((d) => d.flag));
    });
  }

  function analyze(cells, { firstRow = 1, numberFormat, delimiter = null } = {}) {
    const format = numberFormat || detectFormat(cells, delimiter).used;
    const total = cells.length;
    const values = [];
    const positions = [];
    const byReason = new Map();
    for (let i = 0; i < total; i++) {
      const value = readCell(cells[i], format);
      if (value.ok) {
        values.push(value);
        positions.push(i);
        continue;
      }
      let group = byReason.get(value.reason);
      if (!group) byReason.set(value.reason, group = { reason: value.reason, count: 0, examples: [] });
      group.count++;
      if (group.examples.length < MAX_EXAMPLES) {
        group.examples.push({ row: firstRow + i, raw: cells[i] ? cells[i].v : '' });
      }
    }
    const n = values.length;

    // Číslice a početnosti
    const counts = Object.fromEntries(TEST_IDS.map((id) => [id, new Array(BF.stats.TESTS[id].labels.length).fill(0)]));
    const index = { first: new Uint8Array(total), first2: new Uint8Array(total) };
    const r = resolution(values);
    let skipped = 0;
    values.forEach((v, i) => {
      const first = BF.stats.digitOf(v.sig, 'first');
      index.first[positions[i]] = first;
      counts.first[first - 1]++;
      const sig = v.sig.length < 2 && v.exp10 + r >= 1 ? `${v.sig}0` : v.sig;   // MATH.md 2.3
      const first2 = BF.stats.digitOf(sig, 'first2');
      if (first2 === null) {
        skipped++;
        return;
      }
      index.first2[positions[i]] = first2;
      counts.first2[first2 - 10]++;
      counts.second[BF.stats.digitOf(sig, 'second')]++;
    });
    const tests = Object.fromEntries(TEST_IDS.map((id) =>
      [id, BF.stats.evaluate(counts[id], id, id === 'first' ? 0 : skipped)]));

    // Upozornenia v poradí zo SPEC, časť 5
    const summary = summarize(values);
    const warnings = dataWarnings(values, summary.spread90).map((code) => ({ code, params: {} }));
    const unsuitable = warnings.some((w) => UNSUITABLE.has(w.code));
    if (n > 0 && n < BF.stats.TESTS.first.recommendedN) warnings.push({ code: 'small_sample', params: {} });
    // Aj test s n = 0, ak nejaké číslo v dátach je: z „1e-7“ sa druhá číslica zistiť nedá.
    const low = n > 0 ? TEST_IDS.filter((id) => tests[id].n < BF.stats.TESTS[id].minN) : [];
    if (low.length) warnings.push({ code: 'low_expected', params: { tests: low } });
    const empty = byReason.has('empty') ? byReason.get('empty').count : 0;
    const bad = total - n - empty;
    if (bad > 0 && bad * 10 >= n + bad) warnings.push({ code: 'many_excluded', params: {} });

    const { mad, chi2 } = tests.first;
    const { code, conflict } = BF.stats.verdict('first', n, mad.value, chi2.p);
    return {
      counts: { total, used: n, excluded: total - n },
      excluded: REASONS.filter((reason) => byReason.has(reason)).map((reason) => byReason.get(reason)),
      summary,
      warnings,
      tests,
      verdict: {
        code,
        conflict,
        params: { n, min: BF.stats.TESTS.first.minN, unsuitable, alsoIn: localDeviations(tests, code) },
      },
      index,
    };
  }

  // Funkcia, ktorá o bunke s poradím i povie, či má v danom teste túto číslicu.
  function digitMatcher(index, testId, digit) {
    if (!BF.stats.TESTS[testId].labels.includes(digit)) throw new RangeError(`Test ${testId} nemá číslicu ${digit}`);
    if (testId === 'first') return (i) => index.first[i] === digit;
    if (testId === 'first2') return (i) => index.first2[i] === digit;
    return (i) => index.first2[i] !== 0 && index.first2[i] % 10 === digit;
  }

  BF.analyze = Object.assign(analyze, { readCell, detectFormat, isOrdinal, digitMatcher });
})();
