// Výpočet k vysvetleniu zákona (U-8). API: docs/SPEC.md, časť 6.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const MAD_LIMIT = 0.012;     // odtiaľ je odchýlka viditeľná; hranica „acceptable“ pre prvú číslicu
  const MIN_ORDERS = 5;

  // Postupnosť 1, q, q², … s q = 1 + ratePct/100; steps je počet jej členov vrátane jednotky.
  // Prvá číslica sa berie z desatinnej časti logaritmu, preto postupnosť nemôže pretiecť.
  // orders: cez koľko rádov prešla. note: ktorá veta explain.<note> patrí k výsledku, alebo null.
  //   slow       odchyľuje sa a prešla cez málo rádov
  //   repeating  odchyľuje sa, hoci rádov prešla dosť: prvé číslice sa opakujú v krátkom cykle
  function growth({ ratePct, steps = 500 }) {
    if (!Number.isFinite(ratePct) || ratePct < 0) throw new RangeError(`Neplatné tempo rastu: ${ratePct}`);
    if (!Number.isSafeInteger(steps) || steps < 1) throw new RangeError(`Neplatný počet krokov: ${steps}`);
    const log = Math.log1p(ratePct / 100) / Math.LN10;
    const counts = new Array(9).fill(0);
    for (let i = 0; i < steps; i++) {
      const position = i * log;
      // 1e-9 opraví zaokrúhlenie pri presných hodnotách, napríklad 2 · 2 = 4.
      const lead = Math.floor(10 ** (position - Math.floor(position)) + 1e-9);
      counts[lead >= 10 ? 0 : lead - 1]++;
    }
    const shares = counts.map((c) => c / steps);
    const expected = BF.stats.expected('first');
    const mad = shares.reduce((sum, s, i) => sum + Math.abs(s - expected[i]), 0) / 9;
    const orders = (steps - 1) * log;
    const note = mad <= MAD_LIMIT ? null : orders < MIN_ORDERS ? 'slow' : 'repeating';
    return { counts, shares, mad, orders, note };
  }

  BF.explain = { growth };
})();
