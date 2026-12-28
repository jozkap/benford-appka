"""Monte Carlo vlastnosti pravidiel (nie presne hodnoty). Vystup: simulation.json. Seed 20250101."""
import json
import os
import numpy as np
from scipy.stats import chi2, norm
import benford_ref as b

rng = np.random.default_rng(20250101)
REPS = 20000


def run(test, n, q=None):
    pr = np.array([float(x) for x in b.P[test]]); pr /= pr.sum()
    q = pr if q is None else q
    st, mads, fam, rej = {}, [], 0, 0
    crit = norm.isf(0.05 / (2 * len(pr)))
    lo, mid, hi = b.MAD_LIMITS[test]
    for _ in range(REPS // 2000):
        o = rng.multinomial(n, q, size=2000)
        d = np.abs(o / n - pr); mad = d.mean(1); mads.append(mad)
        p = chi2.sf(((o - n * pr) ** 2 / (n * pr)).sum(1), len(pr) - 1)
        cc = 1 / (2 * n)
        fam += (np.where(d > cc, d - cc, d) / np.sqrt(pr * (1 - pr) / n) > crit).any(1).sum()
        s = p < .05; rej += s.sum()
        for k, m in (("consistent", (mad <= mid) & ~s), ("small_deviation", (mad <= hi) & s),
                     ("inconclusive", (mad > mid) & ~s), ("deviation", (mad > hi) & s)):
            st[k] = st.get(k, 0) + int(m.sum())
    mads = np.concatenate(mads)
    return {"n": n, "meanMad": float(mads.mean()), "p95Mad": float(np.quantile(mads, .95)),
            "chi2Reject": rej / REPS, "anyDigitFlagged": fam / REPS, "states": {k: v / REPS for k, v in st.items()}}


NS = {"first": [110, 200, 300, 500, 1000, 2000, 5000, 100000], "second": [59, 200, 500, 1000, 2000, 5000],
      "first2": [1146, 1500, 2000, 3000, 5000, 10000]}
out = {"reps": REPS, "note": "Odhady simulaciou, standardna chyba podielu najviac 0.0036.", "benford": {}, "alternatives": {}}
for t, ns in NS.items():
    out["benford"][t] = [run(t, n) for n in ns]
pr = np.array([float(x) for x in b.P["first"]]); pr /= pr.sum()
out["alternatives"]["first: 80 % Benford + 20 % rovnomerne cislice"] = [run("first", n, .8 * pr + .2 / 9) for n in NS["first"]]
out["alternatives"]["first: rovnomerne cislice"] = [run("first", n, np.full(9, 1 / 9)) for n in NS["first"]]
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "simulation.json"), "w"), indent=1, ensure_ascii=False)
for g in ("benford", "alternatives"):
    for t, rows in out[g].items():
        print(t)
        for r in rows:
            print("  ", r["n"], *(f"{r[k]:.5f}" for k in ("meanMad", "p95Mad", "chi2Reject", "anyDigitFlagged")), r["states"])
