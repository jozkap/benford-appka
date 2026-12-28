"""Deterministicke ukazkove datasety. Pouziva iba + - * a floor, takze JS a Python daju bitovo rovnaky vysledok.
Seed bol zvoleny vopred (20250101, +1 pre kazdy dalsi dataset) a nemenil sa podla vysledku."""
import csv
import math
import os

HERE = os.path.dirname(os.path.abspath(__file__))
SEED = 20250101


def mulberry32(a):
    def imul(x, y): return (x * y) & 0xFFFFFFFF

    def f():
        nonlocal a
        a = (a + 0x6D2B79F5) & 0xFFFFFFFF
        t = imul(a ^ (a >> 15), a | 1)
        t ^= (t + imul(t ^ (t >> 7), t | 61)) & 0xFFFFFFFF
        return (t ^ (t >> 14)) / 4294967296
    return f


def cents(c): return f"{c // 100}.{c % 100:02d}"


def payments(seed, n):
    r, out = mulberry32(seed), []
    for _ in range(n):
        x = 100.0
        for _ in range(8):
            x = x * (0.3 + 1.7 * r())
        out.append(cents(math.floor(x * 100 + 0.5)))
    return out


def threshold(seed, n, k):
    """payments + k platieb rovnomerne z 475,00 az 499,99, vlozenych na koniec"""
    out = payments(seed, n)
    r = mulberry32(seed + 1000)
    return out + [cents(47500 + math.floor(2500 * r())) for _ in range(k)]


def uniform(seed, n):
    r = mulberry32(seed)
    return [str(1 + math.floor(9999 * r())) for _ in range(n)]


def heights(seed, n):
    r, out = mulberry32(seed), []
    for _ in range(n):
        s = 0.0
        for _ in range(12):
            s = s + r()
        out.append(str(math.floor(172 + 9 * (s - 6) + 0.5)))
    return out


def fib(n):
    a, b, out = 1, 1, []
    for _ in range(n):
        out.append(str(a))
        a, b = b, a + b
    return out


def population():
    with open(os.path.join(HERE, "datasets", "obyvatelstvo.csv"), encoding="utf-8") as f:
        return [row["population"] for row in csv.DictReader(f)]


def build():
    return {
        "mocniny": [str(2 ** k) for k in range(1, 1001)],
        "fibonacci": fib(1000),
        "obyvatelstvo": population(),
        "platby": payments(SEED, 3000),
        "faktury": threshold(SEED + 1, 3000, 150),
        "nahodne": uniform(SEED + 2, 2000),
        "vysky": heights(SEED + 3, 1000),
        "poradie": [str(100001 + i) for i in range(1500)],
    }
