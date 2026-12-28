// Nezavisla krizova kontrola reference.json v JavaScripte: p-hodnota, rozdelenie, datasety, cislice z double.
// Zaroven dokazuje, ze pozadovane tolerancie su v prehliadaci dosiahnutelne. Spustenie: node crosscheck.mjs
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const dir = new URL('./', import.meta.url);
const ref = JSON.parse(readFileSync(new URL('reference.json', dir)));
let bad = 0, n = 0;
const near = (got, want, rel, abs, what) => { n++; if (!(Math.abs(got - want) <= Math.max(abs, rel * Math.abs(want)))) { bad++; console.log('NEZHODA', what, got, want); } };
const same = (a, b, what) => { n++; if (JSON.stringify(a) !== JSON.stringify(b)) { bad++; console.log('NEZHODA', what, a, b); } };

// --- regularizovana horna neuplna gama Q(a, x): rad pre x < a+1, inak retazovy zlomok (Lentz)
const LG = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function lnGamma(z) {            // a >= 0.5
  z -= 1; let s = LG[0]; for (let i = 1; i < 9; i++) s += LG[i] / (z + i);
  const t = z + 7.5; return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(s);
}
export function gammaQ(a, x) {
  if (!(x > 0)) return 1;
  const pre = Math.exp(a * Math.log(x) - x - lnGamma(a));
  if (x < a + 1) {
    let t = 1 / a, s = t; for (let k = 1; k < 10000; k++) { t *= x / (a + k); s += t; if (t < s * 1e-17) break; }
    return Math.max(0, 1 - pre * s);
  }
  let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
  for (let i = 1; i < 10000; i++) {
    const an = -i * (i - a); b += 2;
    d = 1 / (an * d + b); c = b + an / c; const q = d * c; h *= q; if (Math.abs(q - 1) < 1e-15) break;
  }
  return pre * h;
}
let worst = 0;
for (const r of ref.chi2Sf) {
  const g = gammaQ(r.df / 2, r.x / 2);
  if (r.p > 1e-300) { worst = Math.max(worst, Math.abs(g / r.p - 1)); near(g, r.p, 1e-8, 0, `Q df=${r.df} x=${r.x}`); }
}
console.log('najvacsia relativna chyba p:', worst);

const p1 = d => Math.log1p(1 / d) / Math.LN10;
const prob = {
  first: ref.labels.first.map(p1), first2: ref.labels.first2.map(p1),
  second: ref.labels.second.map(d => { let s = 0; for (let k = 1; k < 10; k++) s += p1(10 * k + d); return s; }),
};
for (const t in prob) prob[t].forEach((q, i) => near(q, ref.probabilities[t][i], 0, 1e-12, t + i));
function checkCounts(t, c, e, what) {
  const N = c.reduce((a, b) => a + b, 0); if (!N) return; let chi = 0, mad = 0;
  c.forEach((o, i) => {
    const q = prob[t][i], dlt = Math.abs(o / N - q), cc = 1 / (2 * N); chi += (o - N * q) ** 2 / (N * q); mad += dlt / c.length;
    const z = (dlt > cc ? dlt - cc : dlt) / Math.sqrt(q * (1 - q) / N); near(z, Math.abs(e.z[i]), 0, 1e-9, what + ' z' + i);
    if (e.pBonferroni[i] > 1e-300) near(Math.min(1, c.length * gammaQ(0.5, z * z / 2)), e.pBonferroni[i], 1e-8, 0, what + ' pB' + i);
  });
  near(chi, e.chi2, 1e-9, 0, what + ' chi2'); near(mad, e.mad, 0, 1e-12, what + ' mad');
  if (e.p > 1e-300) near(gammaQ(e.df / 2, chi / 2), e.p, 1e-8, 0, what + ' p');
}
for (const v of ref.vectors) checkCounts(v.test, v.counts, v.expected, v.name);

for (const r of ref.doubles) {
  const x = Math.abs(Function(`return ${r.js}`)()); const [m, e] = x.toExponential(14).split('e');
  same([+m[0], +m[2], +e], [r.first, r.second, r.exp10], r.js);
}

// --- datasety: bitovo rovnake ako v Pythone
const rng = a => () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t = (t ^ (t + Math.imul(t ^ (t >>> 7), t | 61))) >>> 0; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const cents = c => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;
const pay = (s, k) => { const r = rng(s); return Array.from({ length: k }, () => { let x = 100; for (let i = 0; i < 8; i++) x = x * (0.3 + 1.7 * r()); return cents(Math.floor(x * 100 + 0.5)); }); };
const S = 20250101; const gen = {
  mocniny: Array.from({ length: 1000 }, (_, i) => String(2n ** BigInt(i + 1))),
  fibonacci: (() => { let a = 1n, b = 1n; return Array.from({ length: 1000 }, () => { const o = String(a); [a, b] = [b, a + b]; return o; }); })(),
  platby: pay(S, 3000),
  faktury: (() => { const o = pay(S + 1, 3000), r = rng(S + 1001); for (let i = 0; i < 150; i++) o.push(cents(47500 + Math.floor(2500 * r()))); return o; })(),
  nahodne: (() => { const r = rng(S + 2); return Array.from({ length: 2000 }, () => String(1 + Math.floor(9999 * r()))); })(),
  vysky: (() => { const r = rng(S + 3); return Array.from({ length: 1000 }, () => { let s = 0; for (let i = 0; i < 12; i++) s += r(); return String(Math.floor(172 + 9 * (s - 6) + 0.5)); }); })(),
  poradie: Array.from({ length: 1500 }, (_, i) => String(100001 + i)),
};
for (const [k, d] of Object.entries(ref.datasets)) {
  const file = readFileSync(new URL(d.file, dir), 'utf8'); const toks = file.trim().split('\n');
  same(createHash('sha256').update(file).digest('hex'), d.sha256, k + ' sha');
  if (gen[k]) same(createHash('sha256').update(gen[k].join('\n') + '\n').digest('hex'), d.sha256, k + ' generator');
  const c = Array(9).fill(0); toks.forEach(t => c[+t.match(/[1-9]/)[0] - 1]++); same(c, d.counts.first, k + ' prva cislica');
  for (const t of ['first', 'second', 'first2']) checkCounts(t, d.counts[t], d.results[t], k + ' ' + t);
}
console.log(`${n} kontrol, ${bad} nezhod`); process.exit(bad ? 1 : 0);
