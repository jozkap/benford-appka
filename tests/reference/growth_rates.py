"""Vysvetlenie zakona: kedy sa podiely prvych cislic postupnosti (1 + r)^i, i = 0..499, lisia od zakona aj pri velkom rozsahu."""
from mpmath import mp, mpf, log10, floor
mp.dps = 40
P = [log10(1 + mpf(1) / d) for d in range(1, 10)]
for pct in [mpf(k) / 10 for k in range(1, 10)] + list(range(1, 101)):
    g, c = log10(1 + mpf(pct) / 100), [0] * 9
    for i in range(500):
        x = i * g
        c[int(floor(mpf(10) ** (x - floor(x)) + mpf(10) ** -30)) - 1] += 1
    mad = sum(abs(mpf(o) / 500 - q) for o, q in zip(c, P)) / 9
    if mad > 0.012:
        q, best = min(((q, abs(g * q - round(g * q))) for q in range(1, 17)), key=lambda t: t[1])
        print(f"{float(pct):5} %  radov {float(499 * g):6.1f}  MAD {float(mad):.4f}  jednotka {c[0] / 5:.1f} %"
              + (f"  opakovanie po {q} krokoch: +{q * float(g):.4f} radu" if 499 * g > 5 else "  maly rozsah"))
