'use strict';
// Rast vo vysvetlení zákona. Tempá a hranice viet určil matematik (tests/reference/growth_rates.py).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');

const BF = load('stats', 'explain');
const { growth } = BF.explain;

test('počty sedia s presným výpočtom v celých číslach', () => {
  // (100 + r)^i má rovnaké prvé číslice ako (1 + r/100)^i.
  for (const ratePct of [1, 7, 25, 50, 52, 99, 100, 900]) {
    const counts = new Array(9).fill(0);
    let value = 1n;
    for (let i = 0; i < 500; i++) {
      counts[Number(String(value)[0]) - 1]++;
      value *= BigInt(100 + ratePct);
    }
    assert.deepEqual(growth({ ratePct }).counts, counts, `${ratePct} %`);
  }
});

test('počet členov, podiely a rozsah', () => {
  const g = growth({ ratePct: 100, steps: 4 });     // 1, 2, 4, 8
  assert.deepEqual(g.counts, [1, 1, 0, 1, 0, 0, 0, 1, 0]);
  assert.deepEqual(g.shares, [0.25, 0.25, 0, 0.25, 0, 0, 0, 0.25, 0]);
  assert.ok(Math.abs(g.orders - Math.log10(8)) < 1e-12);
  assert.equal(growth({ ratePct: 7 }).counts.reduce((a, b) => a + b), 500);
  assert.ok(Number.isFinite(growth({ ratePct: 5000, steps: 100000 }).mad));
});

test('AK-30 pri 52 % sa podiely odchyľujú, hoci čísla prešli cez desiatky rádov', () => {
  const g = growth({ ratePct: 52 });
  assert.equal(g.mad.toFixed(4), '0.0319');
  assert.equal(g.shares[0], 0.364);
  assert.ok(g.orders > 90);
  assert.equal(g.note, 'repeating');
});

test('AK-30 veta k výsledku: opakovanie, malý rozsah alebo žiadna', () => {
  for (const ratePct of [39, 52, 54, 78, 93]) assert.equal(growth({ ratePct }).note, 'repeating', `${ratePct} %`);
  for (const ratePct of [0, 0.1, 0.3]) assert.equal(growth({ ratePct }).note, 'slow', `${ratePct} %`);
  // Podiely tu zákonu zodpovedajú, preto sa o pomalom raste nehovorí ani pri malom rozsahu.
  for (const ratePct of [2, 7, 50, 100]) assert.equal(growth({ ratePct }).note, null, `${ratePct} %`);
  assert.ok(growth({ ratePct: 2 }).orders < 5);
});

test('nezmyselný vstup je chyba, nie NaN', () => {
  for (const ratePct of [-1, NaN, Infinity, '5', undefined]) assert.throws(() => growth({ ratePct }), RangeError);
  for (const steps of [0, 1.5, -3, NaN]) assert.throws(() => growth({ ratePct: 5, steps }), RangeError);
});
