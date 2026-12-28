'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');
const ref = require('../reference/reference.json');

const { numbers } = load('numbers');
const label = (s) => JSON.stringify(s.length > 40 ? `${s.slice(0, 40)}…` : s);

// Hodnota poskladaná späť z číslic; na kontrolu, že sa sig a exp10 nerozišli.
const value = (r) => r.sign * Number(`${r.sig[0]}.${r.sig.slice(1) || 0}e${r.exp10}`);

test('reference.json: parse', async (t) => {
  assert.ok(ref.parse.length > 0);
  for (const r of ref.parse) {
    await t.test(`${label(r.raw)} ako ${r.convention}`, () => {
      const got = numbers.parse(r.raw, r.convention);
      if (r.status !== 'ok') return assert.deepEqual(got, { ok: false, reason: r.status });
      assert.equal(got.ok, true);
      assert.deepEqual(
        [Number(got.sig[0]), Number(got.sig[1] ?? 0), got.exp10, got.sign],
        [r.first, r.second, r.exp10, r.sign],
      );
    });
  }
});

test('reference.json: doubles', () => {
  assert.ok(ref.doubles.length > 0);
  for (const r of ref.doubles) {
    const x = Function(`return ${r.js}`)();
    const got = numbers.fromDouble(x);
    assert.equal(got.ok, true, r.js);
    assert.deepEqual([Number(got.sig[0]), Number(got.sig[1] ?? 0), got.exp10], [r.first, r.second, r.exp10], r.js);
    assert.equal(got.sign, x < 0 ? -1 : 1, r.js);
  }
});

test('reference.json: columns', async (t) => {
  assert.ok(ref.columns.length > 0);
  for (const r of ref.columns) {
    await t.test(r.name, () => {
      assert.deepEqual(numbers.detectFormat(r.tokens, r.delimiter), { used: r.convention, ambiguous: r.ask });
    });
  }
});

test('tvar úspešného výsledku je presne podľa SPEC', () => {
  assert.deepEqual(numbers.parse('-1 234,50', 'comma'),
    { ok: true, sig: '12345', exp10: 3, decimals: 1, sign: -1, leadingZero: false });
  assert.deepEqual(numbers.fromDouble(-1234.5),
    { ok: true, sig: '12345', exp10: 3, decimals: 1, sign: -1, leadingZero: false });
});

test('AK-10: tri zápisy toho istého čísla', () => {
  for (const [raw, format] of [['1 234,56', 'comma'], ['1.234,56', 'comma'], ['1,234.56', 'dot']]) {
    assert.equal(numbers.detectFormat([raw], null).used, format);
    assert.equal(value(numbers.parse(raw, format)), 1234.56);
  }
});

test('sig z tabuľky v MATH.md 2.2 a decimals', () => {
  for (const [x, sig, exp10, decimals] of [
    [0.00123, '123', -3, 5], [1e-7, '1', -7, 7], [999.99, '99999', 2, 2], [0.1 + 0.2, '3', -1, 1],
    [1 - 0.9, '1', -1, 1], [4.35 * 100, '435', 2, 0], [1000, '1', 3, 0], [2.9999999999999996, '3', 0, 0],
  ]) {
    const got = numbers.fromDouble(x);
    assert.deepEqual([got.sig, got.exp10, got.decimals], [sig, exp10, decimals], String(x));
  }
});

test('text s desatinnou časťou sa zaokrúhli na 15 číslic, celé číslo zostáva presné', () => {
  assert.equal(numbers.parse('123456789012345678', 'dot').sig, '123456789012345678');
  assert.equal(numbers.parse('1.23456789012345678', 'dot').sig, '123456789012346');
  assert.equal(numbers.parse('123456789012345678e-5', 'dot').sig, '123456789012346');
  const carry = numbers.parse('9.9999999999999999', 'dot');
  assert.deepEqual([carry.sig, carry.exp10], ['1', 1]);
});

test('text a double dajú to isté pre bežné hodnoty', () => {
  for (const s of ['0.5', '12.34', '100', '99999.99', '0.000071', '5e-7', '123456789.125']) {
    assert.deepEqual(numbers.parse(s, 'dot'), numbers.fromDouble(Number(s)), s);
  }
});

test('fromDouble: nula, NaN a nekonečno', () => {
  for (const x of [0, -0]) assert.deepEqual(numbers.fromDouble(x), { ok: false, reason: 'zero' });
  for (const x of [NaN, Infinity, -Infinity]) assert.deepEqual(numbers.fromDouble(x), { ok: false, reason: 'text' });
});

test('leadingZero platí len pre celé číslo začínajúce nulou', () => {
  assert.equal(numbers.parse('01001', 'comma').leadingZero, true);
  for (const s of ['1001', '0,5', '00,5']) assert.equal(numbers.parse(s, 'comma').leadingZero, false, s);
});

test('dátumy zo všetkých zápisov v MATH.md 3.1', () => {
  for (const s of ['1.2.', '1. 2.', '1.2.24', '1. 2. 2024', '1.2.2024 10:30', '2024-2-1', '2024-02-01 10:30:59',
    '2024-02-01T10:30:59.123Z', '2024-02-01T10:30+01:00', '3/4/24', '3/4/2024 10:30 PM', '2024/2/1', '9:05', '10:30:59']) {
    for (const f of ['comma', 'dot']) assert.deepEqual(numbers.parse(s, f), { ok: false, reason: 'date' }, s);
  }
  for (const s of ['2024-02-01 poznámka', '1.2.2024x']) assert.equal(numbers.parse(s, 'comma').reason, 'text', s);
});

test('meny, znamienka a prázdne znaky', () => {
  for (const [s, v] of [
    ['zł 5,5', 5.5], ['5,5 ZŁ', 5.5], ['100 skk', 100], ['SKK 100', 100], ['100 Sk', 100], ['7 ‰', 7],
    ['12 500 Ft', 12500], ['€      12,50', 12.5], ['12,50\u00a0\u00a0€', 12.5], ['35.-', 35], ['35,- €', 35],
    ['-35,-', -35], ['(12,50 €)', -12.5], ['- 5', -5], ['1’234', 1234], ['\ufeff42', 42], ['\u200b42\t', 42],
  ]) {
    const got = numbers.parse(s, 'comma');
    assert.ok(got.ok, s);
    assert.equal(value(got), v, s);
  }
  for (const s of ['--5', '-5-', '(5-)', '+-5', '-€-5', '€', '%', ',-', '()', '1 2345', '1 234.567,8', '0 123', '1.23.456', '5e', 'e5']) {
    assert.equal(numbers.parse(s, 'comma').reason, 'text', s);
  }
});

test('nezmyselný exponent nevyrobí Infinity ani NaN', () => {
  for (const s of ['1e99999999999999999999', `1e-${'9'.repeat(400)}`]) {
    assert.deepEqual(numbers.parse(s, 'dot'), { ok: false, reason: 'text' });
  }
  assert.equal(numbers.parse('0e99999999999999999999', 'dot').reason, 'zero');
});

test('neznámy formát je chyba programu', () => {
  for (const f of [undefined, 'toString']) assert.throws(() => numbers.parse('1', f), RangeError);
});

test('detectFormat: prah 5 %, rovnosť a cudzie bunky', () => {
  const mix = (comma, dot) => numbers.detectFormat([...Array(comma).fill('1,5'), ...Array(dot).fill('1.5')], null);
  assert.deepEqual(mix(19, 1), { used: 'comma', ambiguous: false });   // presne 5 %
  assert.deepEqual(mix(18, 1), { used: 'comma', ambiguous: true });
  assert.deepEqual(mix(1, 19), { used: 'dot', ambiguous: false });
  assert.deepEqual(mix(2, 2), { used: 'comma', ambiguous: true });
  assert.deepEqual(numbers.detectFormat([], null), { used: 'comma', ambiguous: false });
  // Dátumy, texty a prázdne bunky o formáte nerozhodujú.
  assert.deepEqual(numbers.detectFormat(['1.2.2024', 'a.b', '', '2.5'], null), { used: 'dot', ambiguous: false });
  // Rozhodná bunka má prednosť pred oddeľovačom súboru.
  assert.deepEqual(numbers.detectFormat(['1,234', '2.5'], ';'), { used: 'dot', ambiguous: false });
  assert.deepEqual(numbers.detectFormat(['1,234'], '\t'), { used: 'dot', ambiguous: true });
});

test('dlhé nezmyselné bunky sa spracujú v lineárnom čase', () => {
  const n = 200000;
  const cells = [`5${' '.repeat(n)}x`, `${'1'.repeat(n)}x`, `1${'0'.repeat(n)}1`, `1${' 000'.repeat(n / 4)}x`, '('.repeat(n), `1,${'0'.repeat(n)}x`];
  const start = performance.now();
  for (const c of cells) for (const f of ['comma', 'dot']) numbers.parse(c, f);
  assert.ok(performance.now() - start < 2000);
});
