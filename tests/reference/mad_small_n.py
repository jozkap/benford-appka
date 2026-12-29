"""Ako casto dostanu data presne podla zakona pasmo MAD "nezhoda" pri prvej cislici (MATH.md, cast 6)."""
import numpy as np

P = np.log10(1 + 1 / np.arange(1, 10.0))
rng = np.random.default_rng(1)
for n in (60, 110, 130, 1000):
    mad = np.abs(rng.multinomial(n, P, 20000) / n - P).mean(axis=1)
    print(f"n = {n}: {(mad > 0.015).mean():.1%}")
