"""Vygeneruje reference.json a datasets/*.txt. Spustenie: python3 generate.py
Ocakavania v PARSE, DOUBLES, COLUMNS a STATES su napisane rucne z pravidiel v docs/MATH.md a skript
ich porovna s referencnou implementaciou; pri nezhode skonci chybou."""
import hashlib
import json
import math
import os
from mpmath import mpf, erfinv, sqrt as msqrt, findroot
import benford_ref as b
import datasets

HERE = b.__file__.rsplit(os.sep, 1)[0]
S = "\u00a0"
N = "\u202f"
# (vstup, konvencia, stav, prva cislica, druha cislica bez ohladu na sposobilost, rad prvej cislice)
PARSE = [
    ("123", "comma", "ok", 1, 2, 2), ("-4,5", "comma", "ok", 4, 5, 0), ("\u22124,5", "comma", "ok", 4, 5, 0),
    ("0.00123", "dot", "ok", 1, 2, -3), ("0,00123", "comma", "ok", 1, 2, -3), ("1e-7", "dot", "ok", 1, 0, -7),
    ("1E-7", "comma", "ok", 1, 0, -7), ("6,02e23", "comma", "ok", 6, 0, 23), ("999.99", "dot", "ok", 9, 9, 2),
    ("1.20", "dot", "ok", 1, 2, 0), ("1.2", "dot", "ok", 1, 2, 0), ("5", "dot", "ok", 5, 0, 0),
    ("5.0", "dot", "ok", 5, 0, 0), ("1000", "dot", "ok", 1, 0, 3), ("00123", "dot", "ok", 1, 2, 2),
    (".5", "dot", "ok", 5, 0, -1), ("+7", "dot", "ok", 7, 0, 0),
    ("0", "comma", "zero", None, None, None), ("0,00", "comma", "zero", None, None, None), ("-0", "comma", "zero", None, None, None),
    ("0e5", "comma", "zero", None, None, None),
    ("1 234,50", "comma", "ok", 1, 2, 3), (f"1{S}234,50", "comma", "ok", 1, 2, 3), (f"12{N}345", "comma", "ok", 1, 2, 4),
    ("1.234.567,8", "comma", "ok", 1, 2, 6), ("1,234,567.8", "dot", "ok", 1, 2, 6), ("1'234.5", "dot", "ok", 1, 2, 3),
    ("1.234", "comma", "ok", 1, 2, 3), ("1.234", "dot", "ok", 1, 2, 0), ("1,234", "comma", "ok", 1, 2, 0), ("1,234", "dot", "ok", 1, 2, 3),
    ("1.23", "comma", "format_conflict", None, None, None), ("1,23", "dot", "format_conflict", None, None, None),
    ("0.123", "comma", "format_conflict", None, None, None),
    ("(1 250,00)", "comma", "ok", 1, 2, 3), ("(-5)", "comma", "text", None, None, None), ("250-", "comma", "ok", 2, 5, 2),
    ("€ 12,50", "comma", "ok", 1, 2, 1), ("12,50 €", "comma", "ok", 1, 2, 1), ("-$12.50", "dot", "ok", 1, 2, 1),
    ("$-12.50", "dot", "ok", 1, 2, 1), ("1 500 Kč", "comma", "ok", 1, 5, 3), ("35,-", "comma", "ok", 3, 5, 1),
    ("12,5 %", "comma", "ok", 1, 2, 1), ("0.35%", "dot", "ok", 3, 5, -1),
    ("", "comma", "empty", None, None, None), ("  ", "comma", "empty", None, None, None),
    ("abc", "comma", "text", None, None, None), ("N/A", "comma", "text", None, None, None), ("-", "comma", "text", None, None, None),
    ("NaN", "comma", "text", None, None, None), ("Infinity", "comma", "text", None, None, None),
    ("#DIV/0!", "comma", "text", None, None, None), ("12 kg", "comma", "text", None, None, None), ("5.", "comma", "text", None, None, None),
    ("12 34", "comma", "text", None, None, None), ("0x1F", "comma", "text", None, None, None),
    ("1.2.2024", "comma", "date", None, None, None), ("24. 12. 2023", "comma", "date", None, None, None), ("2024-02-01", "comma", "date", None, None, None),
    ("2024-02-01T10:00", "comma", "date", None, None, None), ("3/4/2024", "dot", "date", None, None, None), ("10:30", "comma", "date", None, None, None),
    ("24.12.", "comma", "date", None, None, None), ("2024-02-01 10:30 PM", "comma", "date", None, None, None),
    ("2024-02-01 poznamka", "comma", "text", None, None, None), ("€      12,50", "comma", "ok", 1, 2, 1), ("12,50    Kč", "comma", "ok", 1, 2, 1),
    ("1e99999999999999999999", "dot", "text", None, None, None), ("3e-400", "dot", "ok", 3, 0, -400),
    ("0.30000000000000004", "dot", "ok", 3, 0, -1), ("0.09999999999999998", "dot", "ok", 1, 0, -1),
    ("1.9999999999999998", "dot", "ok", 2, 0, 0), ("19999999999999999999", "dot", "ok", 1, 9, 19),
    (str(2 ** 1000), "dot", "ok", 1, 0, 301),
]
# (js vyraz, hodnota, prva, druha, rad)
DOUBLES = [
    ("0.1+0.2", 0.1 + 0.2, 3, 0, -1), ("1-0.9", 1 - 0.9, 1, 0, -1), ("4.35*100", 4.35 * 100, 4, 3, 2),
    ("0.07*100", 0.07 * 100, 7, 0, 0), ("0.57*100", 0.57 * 100, 5, 7, 1), ("999.99", 999.99, 9, 9, 2),
    ("-0.00123", -0.00123, 1, 2, -3), ("1e-7", 1e-7, 1, 0, -7), ("1e21", 1e21, 1, 0, 21), ("1e22", 1e22, 1, 0, 22),
    ("123456789012345680", 123456789012345680.0, 1, 2, 17), ("5e-324", 5e-324, 4, 9, -324),
    ("1000000000000005", 1000000000000005.0, 1, 0, 15), ("9999999999999995", 9999999999999995.0, 1, 0, 16),
    ("1.7976931348623157e308", 1.7976931348623157e308, 1, 7, 308),
] + [(f"1e{k}", float(f"1e{k}"), 1, 0, k) for k in range(-10, 16)]
# (nazov, tokeny, oddelovac suboru, konvencia, pytat sa, dovod)
COLUMNS = [
    ("jednoznacne slovensky", ["1.234", "12,5", "1 000,25"], None, "comma", False, "decisive"),
    ("jednoznacne anglicky", ["1,234", "12.5", "7"], None, "dot", False, "decisive"),
    ("len bodky, tri miesta", ["1.234", "5.678", "12.345"], None, "comma", True, "ambiguousOnly"),
    ("len ciarky, tri miesta", ["1,234", "5,678"], None, "dot", True, "ambiguousOnly"),
    ("ciarky v subore s bodkociarkou", ["1,234", "5,678"], ";", "comma", True, "ambiguousOnly"),
    ("bodky v subore s ciarkou", ["1.234", "5.678"], ",", "dot", True, "ambiguousOnly"),
    ("bodka aj ciarka, obe nejednoznacne", ["1.234", "1,234"], None, "comma", True, "ambiguousOnly"),
    ("bez oddelovacov", ["12", "345", "1 234"], None, "comma", False, "noSeparator"),
    ("konflikt 1 z 3", ["1,5", "2,5", "3.75"], None, "comma", True, "conflict"),
    ("preklep 1 z 21", ["1,5"] * 20 + ["3.75"], None, "comma", False, "conflict"),
]
STATES = [
    ("first", 109, .001, .9, "too_few"), ("first", 110, .001, .9, "consistent"),
    ("first", 1000, .012, .05, "consistent"), ("first", 1000, .012, .0499, "small_deviation"),
    ("first", 1000, .0121, .05, "inconclusive"), ("first", 1000, .015, .0499, "small_deviation"),
    ("first", 1000, .0151, .0499, "deviation"), ("first", 1000, .0151, .05, "inconclusive"),
    ("first", 1000000, .001, 1e-9, "small_deviation"),
    ("second", 58, .001, .9, "too_few"), ("second", 2000, .010, .9, "consistent"),
    ("second", 2000, .0115, .01, "small_deviation"), ("second", 2000, .0121, .01, "deviation"),
    ("first2", 1145, .001, .9, "too_few"), ("first2", 3000, .0018, .9, "consistent"),
    ("first2", 3000, .0022, .01, "small_deviation"), ("first2", 3000, .0023, .01, "deviation"),
]
VECTORS = [
    ("first", "zaokruhleny Benford n=1000", [301, 176, 125, 97, 79, 67, 58, 51, 46]),
    ("first", "rovnomerne n=900", [100] * 9), ("first", "same jednotky n=110", [110] + [0] * 8),
    ("first", "mala vzorka n=30", [9, 5, 4, 3, 2, 2, 2, 2, 1]),
    ("first", "velke n, mala odchylka", [303030, 175091, 124939, 96910, 79181, 66947, 57992, 51153, 44757]),
    ("second", "rovnomerne n=1000", [100] * 10),
    ("second", "zaokruhleny Benford n=1000", [120, 114, 109, 104, 100, 97, 93, 90, 88, 85]),
    ("first2", "rovnomerne n=9000", [100] * 90),
]


def check(got, want, what):
    if got != want:
        raise SystemExit(f"NEZHODA {what}: ocakavane {want}, vypocitane {got}")


def pv(v): return (None, None, None) if v["status"] != "ok" else (b.first_digit(v), b.second_digit(v), v["exp10"])


def crit(df): return float(findroot(lambda x: b.chi2_sf(x, df) - mpf("0.05"), df + 2 * df ** .5))


ref = {"meta": {
    "generator": "tests/reference/generate.py", "spec": "docs/MATH.md",
    "tolerance": {"probability": 1e-12, "chi2Relative": 1e-9, "madAbsolute": 1e-12, "zAbsolute": 1e-9,
                  "pRelative": 1e-8, "pBelow1e-300": "app moze vratit 0", "counts": 0, "spread90Absolute": 1e-9}},
    "alpha": b.ALPHA, "noteAlpha": b.NOTE_ALPHA, "minN": b.MIN_N, "recommendedN": b.RECOMMENDED_N, "madLimits": b.MAD_LIMITS,
    "labels": b.LABELS, "probabilities": {t: [float(x) for x in b.P[t]] for t in b.LABELS},
    "chi2Critical05": {t: crit(len(b.LABELS[t]) - 1) for t in b.LABELS},
    "zCritical05Bonferroni": {t: float(msqrt(2) * erfinv(1 - mpf("0.05") / len(b.LABELS[t]))) for t in b.LABELS}}
for t in b.LABELS:
    check(math.ceil(5 / float(min(b.P[t]))), b.MIN_N[t], "minN " + t)

ref["chi2Sf"] = [{"df": df, "x": x, "p": float(b.chi2_sf(x, df))} for df in (8, 9, 89)
                 for x in (0, 1e-6, .5, 1, 5, 8, 9, 15.507313055865453, 16.918977604620448, 30, 60, 89, 91, 112.02198574980785, 150, 300, 700, 1300)]
ref["parse"] = []
for raw, conv, st, d1, d2, e in PARSE:
    v = b.parse_text(raw, conv)
    check((v["status"],) + pv(v), (st, d1, d2, e), repr(raw) + conv)
    ref["parse"].append({"raw": raw, "convention": conv, "status": st, "first": d1, "second": d2, "exp10": e, "sign": v.get("sign")})
ref["doubles"] = []
for ex, x, d1, d2, e in DOUBLES:
    check(pv(b.parse_double(x)), (d1, d2, e), ex)
    ref["doubles"].append({"js": ex, "first": d1, "second": d2, "exp10": e})
ref["columns"] = []
for name, toks, delim, conv, ask, why in COLUMNS:
    r = b.decide(toks, delim)
    check((r["convention"], r["ask"], r["reason"]), (conv, ask, why), name)
    ref["columns"].append({"name": name, "tokens": toks, "delimiter": delim, "convention": conv, "ask": ask, "reason": why})
# sposobilost pre druhu cislicu: (nazov, tokeny EN, rozlisenie, kolko je prikratkych)
ref["resolution"] = []
for name, toks, res, short in [
        ("pocty kusov", ["5", "7", "12", "100"], 0, 2), ("ceny v centoch", ["5.00", "5", "0.05", "12.34"], 2, 1),
        ("1.20 a 1.2", ["1.20", "1.2"], 1, 0), ("samotna 5", ["5"], 0, 1), ("samotne 5.0", ["5.0"], 0, 1), ("samotne 1e-7", ["1e-7"], 7, 1),
        ("jedna desatinna hodnota medzi 100", ["5"] * 99 + ["3.5"], 0, 99)]:
    c = b.counts([b.parse_text(t, "dot") for t in toks])
    check((c["resolution"], c["tooShort"]), (res, short), name)
    ref["resolution"].append({"name": name, "tokens": toks, "resolution": res, "tooShort": short})
ref["states"] = []
for t, n, m, p, s in STATES:
    check(b.state(t, n, m, p), s, (t, n, m, p))
    ref["states"].append({"test": t, "n": n, "mad": m, "p": p, "state": s})
ref["vectors"] = [{"test": t, "name": nm, "counts": c, "expected": b.analyse(t, c)} for t, nm, c in VECTORS]
ref["heuristics"] = []
for name, toks, want in [
        ("PSC", [f"{(i * 7919) % 899:03d} {(i * 31) % 90 + 10}".replace(" ", "") for i in range(100)], ["leading_zeros"]),
        ("premiesane ID", [str(5000 + (i * 37) % 100) for i in range(100)], ["sequential"]), ("roky", [str(1900 + (i * i) % 120) for i in range(100)], ["years"]),
        ("ceny .99", [f"{3 ** (i % 9)}.99" for i in range(100)], ["price_endings"]),
        ("zmiesane znamienka", [("-" if i % 3 == 0 else "") + str(3 ** (i % 30)) for i in range(100)], ["mixed_signs"]),
        ("sestmiestne kody", [str(100000 + (i * i * 7919) % 900000) for i in range(100)], ["same_length"])]:
    h = b.heuristics([b.parse_text(t, "dot") for t in toks])
    if not set(want) <= set(h["warnings"]):
        raise SystemExit(f"NEZHODA heuristika {name}: {h}")
    ref["heuristics"].append({"name": name, "tokens": toks, "spread90": h["spread90"], "warnings": h["warnings"]})

ref["edgeInputs"] = []
for name, toks in [("prazdny subor", []), ("jedna hodnota", ["42"]), ("same nuly", ["0", "0.0", "0"]), ("0.00123", ["0.00123"]),
                   ("1e-7", ["1e-7"]), ("999.99", ["999.99"]), ("mocniny 10", [f"1e{k}" for k in range(-5, 16)]),
                   ("zmes", ["12", "", "abc", "0", "2024-02-01", "-3.5", "1,5"])]:
    vs = [b.parse_text(t, "dot") for t in toks]
    ok = [v for v in vs if v["status"] == "ok"]
    ex = {}
    for v in vs:
        if v["status"] != "ok":
            ex[v["status"]] = ex.get(v["status"], 0) + 1
    f = b.full(ok, sum(c for k, c in ex.items() if k != "empty"))
    ref["edgeInputs"].append({"name": name, "tokens": toks, "convention": "dot", "total": len(toks), "valid": len(ok), "excluded": ex,
                              "counts": f["counts"], "state": f["verdict"]["state"], "warnings": f["heuristics"]["warnings"], "lowExpectedTests": f["heuristics"]["lowExpectedTests"]})
ref["datasets"] = {}
for name, toks in datasets.build().items():
    txt = "\n".join(toks) + "\n"
    with open(os.path.join(HERE, "datasets", name + ".txt"), "w", newline="") as f:
        f.write(txt)
    v = [b.parse_text(t, "dot") for t in toks]
    check({x["status"] for x in v}, {"ok"}, name)
    ref["datasets"][name] = {"file": f"datasets/{name}.txt", "n": len(toks), "first3": toks[:3], "last": toks[-1],
                             "sha256": hashlib.sha256(txt.encode()).hexdigest(), **b.full(v)}
with open(os.path.join(HERE, "reference.json"), "w", encoding="utf-8") as f:
    json.dump(ref, f, ensure_ascii=False, indent=1, allow_nan=False)
    f.write("\n")
print("OK", {k: len(v) for k, v in ref.items() if isinstance(v, (list, dict))})
