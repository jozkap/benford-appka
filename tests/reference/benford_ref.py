"""Referencna implementacia pravidiel z docs/MATH.md. Zamerne nezavisla od kodu appky."""
import math
import re
from decimal import Decimal, ROUND_HALF_UP, localcontext
from mpmath import mp, mpf, log10 as mlog10, gammainc, erfc, sqrt as msqrt

mp.dps = 40
ALPHA = 0.05
LABELS = {"first": list(range(1, 10)), "second": list(range(10)), "first2": list(range(10, 100))}
MAD_LIMITS = {"first": (0.006, 0.012, 0.015), "second": (0.008, 0.010, 0.012),
              "first2": (0.0012, 0.0018, 0.0022)}
MIN_N = {"first": 110, "second": 59, "first2": 1146}
RECOMMENDED_N = {"first": 1000, "second": 2000, "first2": 3000}
CONVENTION_MINORITY = 0.05


def probs(test):
    if test == "second":
        return [sum(mlog10(1 + mpf(1) / (10 * k + d)) for k in range(1, 10)) for d in range(10)]
    return [mlog10(1 + mpf(1) / d) for d in LABELS[test]]


P = {t: probs(t) for t in LABELS}

# ---------------------------------------------------------------- parsovanie
CUR = r"(?:€|\$|£|¥|₹|zł|Kč|Ft|EUR|USD|GBP|CHF|CZK|SKK|PLN|HUF|Sk)"
TIME = r"[0-9]{1,2}:[0-9]{2}(?::[0-9]{2})?"
# za datumom smie byt len cas (zlomok sekundy, AM/PM, pasmo); iny text robi z bunky text
AFTER = rf"(?:[ T]{TIME}(?:[.,][0-9]+)?(?: ?[AP]M)?(?: ?(?:Z|[+-][0-9]{{2}}:?[0-9]{{2}}))?)?"
DATES = [rf"[0-9]{{1,2}}\. ?[0-9]{{1,2}}\.(?: ?[0-9]{{2}}(?:[0-9]{{2}})?)?{AFTER}", rf"[0-9]{{4}}-[0-9]{{1,2}}-[0-9]{{1,2}}{AFTER}",
         rf"[0-9]{{1,2}}/[0-9]{{1,2}}/[0-9]{{2}}(?:[0-9]{{2}})?{AFTER}", rf"[0-9]{{4}}/[0-9]{{1,2}}/[0-9]{{1,2}}{AFTER}", TIME]


def clean(raw):
    """Normalizuje token. Vrati (stav, znamienko, jadro)."""
    s = re.sub(r"[\u00a0\u2000-\u200a\u202f\u205f\t]", " ", raw)
    s = re.sub(r"[\ufeff\u200b]", "", s)
    s = re.sub(r"[\u2212\u2013\u2014]", "-", s).replace("\u2019", "'").strip()
    if s == "":
        return "empty", 1, ""
    if any(re.fullmatch(d, s, re.I) for d in DATES):
        return "date", 1, s
    sign = 1
    m = re.fullmatch(r"\((.*)\)", s)
    if m:
        sign, s = -1, m.group(1).strip()
    signs = 1 if sign < 0 else 0

    def take_sign(s, sign, signs):
        if s[:1] in "+-" and s:
            return s[1:].strip(), (-sign if s[0] == "-" else sign), signs + 1
        return s, sign, signs
    s, sign, signs = take_sign(s, sign, signs)
    s = re.sub(rf"^{CUR} *", "", s, flags=re.I)
    s, sign, signs = take_sign(s, sign, signs)
    s = re.sub(rf" *(?:{CUR}|%|‰)$", "", s, flags=re.I)
    s = re.sub(r"[.,]-$", "", s)              # 5,-
    if s.endswith("-"):                       # 123-
        s, sign, signs = s[:-1].strip(), -sign, signs + 1
    if signs > 1:
        return "text", 1, s
    return "ok", sign, s


def match(core, conv):
    dec, grp = (",", r"[ .']") if conv == "comma" else (r"\.", r"[ ,']")
    if re.fullmatch(rf"(?:[0-9]+(?:{dec}[0-9]+)?|{dec}[0-9]+)(?:[eE][+-]?[0-9]+)?", core):
        return core.replace(",", ".") if conv == "comma" else core
    if re.fullmatch(rf"[1-9][0-9]{{0,2}}({grp})[0-9]{{3}}(?:\1[0-9]{{3}})*(?:{dec}[0-9]+)?", core):
        d = "," if conv == "comma" else "."
        i, _, f = core.partition(d)
        return re.sub(r"[ .,']", "", i) + ("." + f if f else "")
    return None


def classify(raw):
    st, sign, core = clean(raw)
    if st != "ok":
        return st
    a, b = match(core, "comma"), match(core, "dot")
    if a is None and b is None:
        return "text"
    if a is None:
        return "dot"
    if b is None:
        return "comma"
    return "neutral" if a == b else "ambiguous"


def decide(tokens, delimiter=None):
    """Rozhodnutie o formate na urovni stlpca."""
    c = {k: 0 for k in ("comma", "dot", "ambiguous", "neutral")}
    dot = comma = 0
    for t in tokens:
        k = classify(t)
        if k in c:
            c[k] += 1
        if k == "ambiguous":
            dot += "." in t
            comma += "," in t
    sk, en = c["comma"], c["dot"]
    if sk or en:
        minority = min(sk, en) / (sk + en)
        return {"convention": "comma" if sk >= en else "dot", "ask": minority > CONVENTION_MINORITY,
                "reason": "decisive" if minority == 0 else "conflict", "counts": c}
    if c["ambiguous"]:
        if delimiter == ";":
            conv = "comma"
        elif delimiter == ",":
            conv = "dot"
        else:
            conv = "dot" if comma and not dot else "comma"     # predpokladaj oddelovac tisicov
        return {"convention": conv, "ask": True, "reason": "ambiguousOnly", "counts": c}
    return {"convention": "comma", "ask": False, "reason": "noSeparator", "counts": c}


def from_plain(s, sign=1):
    """Kladny zapis 'ddd.ddd[e±x]' -> cislice bez krajnych nul + rad prvej cislice."""
    mant, _, ex = s.lower().partition("e")
    i, _, f = mant.partition(".")
    e = int(ex) if ex else 0
    allv = i + f
    lead = len(allv) - len(allv.lstrip("0"))
    sig = allv.lstrip("0")
    if sig == "":
        return {"status": "zero"}
    exp10 = len(i) - 1 - lead + e
    if abs(exp10) > 2 ** 53 - 1:                 # rad by v JavaScripte nebol presny
        return {"status": "text"}
    if (f or e < 0) and len(sig) > 15:           # sum pohyblivej ciarky v texte
        n = int(sig[:15]) + (sig[15] >= "5")
        sig = str(n)
        if len(sig) > 15:
            exp10 += 1
    sig = sig.rstrip("0")
    return {"status": "ok", "sign": sign, "sig": sig, "exp10": exp10,
            "decimals": max(0, len(sig) - 1 - exp10), "raw": None}


def parse_text(raw, conv):
    st, sign, core = clean(raw)
    if st != "ok":
        return {"status": st}
    m = match(core, conv)
    if m is None:
        other = match(core, "dot" if conv == "comma" else "comma")
        return {"status": "format_conflict" if other else "text"}
    r = from_plain(m, sign)
    r["leadingZero"] = bool(re.fullmatch(r"0[0-9]+", core))
    return r


def parse_double(x):
    """Ciselna bunka XLSX: IEEE 754 -> 15 platnych cislic ako Excel."""
    if not math.isfinite(x):
        return {"status": "text"}
    if x == 0:
        return {"status": "zero"}
    d = Decimal(abs(x))                          # presna hodnota double
    q = Decimal(1).scaleb(d.adjusted() - 14)
    with localcontext() as c:
        c.prec = 1100
        r = d.quantize(q, rounding=ROUND_HALF_UP)   # presna polovica nahor, ako toExponential v ECMAScripte
    return from_plain(f"{r:E}", -1 if x < 0 else 1)


def first_digit(v): return int(v["sig"][0])
def second_digit(v): return int((v["sig"] + "0")[1])


def resolution(vals):
    need = max(1, math.ceil(0.05 * len(vals)))
    ds = sorted((v["decimals"] for v in vals), reverse=True)
    return ds[need - 1] if ds else 0


def has_two(v, r): return len(v["sig"]) >= 2 or v["exp10"] + r >= 1


def counts(vals):
    r = resolution(vals)
    c1, c2, c12 = [0] * 9, [0] * 10, [0] * 90
    short = 0
    for v in vals:
        c1[first_digit(v) - 1] += 1
        if has_two(v, r):
            c2[second_digit(v)] += 1
            c12[first_digit(v) * 10 + second_digit(v) - 10] += 1
        else:
            short += 1
    return {"resolution": r, "tooShort": short, "first": c1, "second": c2, "first2": c12}


# ---------------------------------------------------------------- statistika
def chi2_sf(x, df): return gammainc(mpf(df) / 2, mpf(x) / 2, regularized=True)


def mad_class(test, mad):
    for name, lim in zip(("close", "acceptable", "marginal"), MAD_LIMITS[test]):
        if mad <= lim:
            return name
    return "nonconforming"


def state(test, n, mad, p):
    if n < MIN_N[test]:
        return "too_few"
    c = mad_class(test, mad)
    sig = p < ALPHA
    if c in ("close", "acceptable"):
        return "small_deviation" if sig else "consistent"
    if not sig:
        return "inconclusive"
    return "small_deviation" if c == "marginal" else "deviation"


def analyse(test, cnt):
    n = sum(cnt)
    if n == 0:
        return {"n": 0, "state": "too_few"}
    pr = P[test]
    chi = sum((o - n * q) ** 2 / (n * q) for o, q in zip(cnt, pr))
    mad = sum(abs(mpf(o) / n - q) for o, q in zip(cnt, pr)) / len(pr)
    p = chi2_sf(chi, len(pr) - 1)
    e0 = sum(msqrt(2 * q * (1 - q) / (mp.pi * n)) for q in pr) / len(pr)
    zs, pa = [], []
    for o, q in zip(cnt, pr):
        d = abs(mpf(o) / n - q)
        cc = mpf(1) / (2 * n)
        z = (d - cc if cc < d else d) / msqrt(q * (1 - q) / n)
        zs.append(float(z if mpf(o) / n >= q else -z))
        pa.append(float(min(mpf(1), len(pr) * erfc(z / msqrt(2)))))
    return {"n": n, "chi2": float(chi), "df": len(pr) - 1, "p": float(p), "mad": float(mad),
            "madClass": mad_class(test, mad), "madExpectedByChance": float(e0),
            "z": zs, "pBonferroni": pa,
            "flaggedDigits": [l for l, a in zip(LABELS[test], pa) if a < ALPHA] if n >= MIN_N[test] else [],
            "state": state(test, n, mad, p)}


# ---------------------------------------------------------------- vhodnost dat (heuristika)
def quantile(s, q):
    h = (len(s) - 1) * q
    i = math.floor(h)
    return s[i] + (h - i) * (s[min(i + 1, len(s) - 1)] - s[i])


def as_int(v): return v["sign"] * int(v["sig"]) * 10 ** (v["exp10"] - len(v["sig"]) + 1)


def heuristics(vals, bad=0):
    """bad = pocet vyradenych neprazdnych buniek"""
    n, w = len(vals), []
    if bad and bad >= .10 * (n + bad):
        w.append("many_excluded")
    if n == 0:
        return {"spread90": None, "warnings": w}
    logs = sorted(v["exp10"] + math.log10(float(v["sig"][0] + "." + (v["sig"][1:17] or "0"))) for v in vals)
    spread = quantile(logs, .95) - quantile(logs, .05)
    if n < RECOMMENDED_N["first"]:
        w.append("small_sample")
    if n >= 20 and spread < 1.5:
        w.append("narrow_range")
    ints = [v for v in vals if v["decimals"] == 0]
    allint = len(ints) == n
    if n >= 20 and allint:
        x = [as_int(v) for v in vals]
        diffs = [b - a for a, b in zip(x, x[1:])]
        best = max((diffs.count(d) for d in set(diffs) if d), default=0)
        uniq = len(set(x))
        if best >= .9 * len(diffs) or (uniq >= .95 * n and max(x) - min(x) + 1 <= 1.1 * n):
            w.append("sequential")
        if sum(1800 <= a <= 2100 for a in x) >= .95 * n:
            w.append("years")
        lens = [v["exp10"] + 1 for v in vals]
        top = max(set(lens), key=lens.count)
        if top >= 5 and lens.count(top) >= .95 * n:
            w.append("same_length")
    if n >= 20 and sum(bool(v.get("leadingZero")) for v in vals) >= .05 * n:
        w.append("leading_zeros")
    keys = {}
    for v in vals:
        k = (v["sign"], v["sig"], v["exp10"])
        keys[k] = keys.get(k, 0) + 1
    if n >= 20 and (max(keys.values()) >= .10 * n or len(keys) < .25 * n):
        w.append("duplicates")

    def ending(v):
        d = v["decimals"]
        return (d == 2 and v["sig"][-2:] in ("99", "95")) or (d == 1 and v["sig"][-1] == "9")
    if n >= 20 and sum(map(ending, vals)) >= .30 * n:
        w.append("price_endings")
    neg = sum(v["sign"] < 0 for v in vals)
    if n >= 20 and min(neg, n - neg) >= .10 * n:
        w.append("mixed_signs")
    return {"spread90": spread, "warnings": w}


UNSUITABLE = {"sequential", "years", "leading_zeros", "same_length", "narrow_range"}


NOTE_ALPHA = 0.025   # Bonferroni pre dva doplnkove testy


def overall(res, heur):
    main = res["first"]["state"]
    extra = []
    if main not in ("deviation", "too_few"):
        for t in ("second", "first2"):
            r = res[t]
            if r["state"] != "too_few" and r["p"] < NOTE_ALPHA and (r["state"] == "deviation" or r["flaggedDigits"]):
                extra.append(t)
    return {"state": main, "suitabilityWarning": bool(UNSUITABLE & set(heur["warnings"])), "extraDeviationIn": extra,
            "conflict": main != "too_few" and (res["first"]["madClass"] in ("close", "acceptable")) == (res["first"]["p"] < ALPHA)}


def full(vals, bad=0):
    c = counts(vals)
    res = {t: analyse(t, c[t]) for t in LABELS}
    h = heuristics(vals, bad)
    low = [t for t in LABELS if vals and res[t]["n"] < MIN_N[t]]
    if low:
        h["warnings"].append("low_expected")
    h["lowExpectedTests"] = low
    return {"counts": c, "results": res, "heuristics": h, "verdict": overall(res, h)}
