"""Odovodnenie prahu NARROW_RANGE: najhorsie MAD prvej cislice pre presne lognormalne data podla 90 % rozpatia v radoch."""
import numpy as np
from scipy.stats import norm
P = np.log10(1 + 1 / np.arange(1, 10))
edges = np.log10(np.arange(1, 11))
for spread in (0.5, 1.0, 1.25, 1.5, 1.75, 2.0):
    s = spread / (2 * norm.isf(.05)); k = np.arange(-12, 13)[:, None]; w = 0
    for mu in np.linspace(0, 1, 400, endpoint=False):
        q = np.diff(norm.cdf((edges + k - mu) / s), axis=1).sum(0); w = max(w, abs(q - P).mean())
    print(f"rozpatie {spread:4} radu  sigma {s:.3f}  najhorsie MAD {w:.6f}")
