// Rozpoznanie formátu a čítanie čísel (U-2).
// API: docs/SPEC.md, časť 6. Pravidlá: docs/MATH.md, časti 2.1, 3.1 a 3.2.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const CONFLICT_SHARE = 0.05;   // menšina rozhodných buniek, od ktorej sa treba opýtať na formát
  const SIG_DIGITS = 15;         // presnosť Excelu

  const CURRENCY = '(?:€|\\$|£|¥|₹|zł|Kč|Ft|EUR|USD|GBP|CHF|CZK|SKK|PLN|HUF|Sk)';
  const CURRENCY_START = new RegExp(`^${CURRENCY}`, 'i');
  const UNIT_END = new RegExp(`(?:${CURRENCY}|%|‰)$`, 'i');

  const TIME = '\\d{1,2}:\\d{2}(?::\\d{2})?';
  // Čas za dátumom smie mať aj zlomok sekundy, AM/PM a časové pásmo.
  const AFTER_DATE = `(?:(?: |T)${TIME}(?:[.,]\\d+)?(?: ?[AP]M)?(?: ?(?:Z|[+-]\\d{2}:?\\d{2}))?)?`;
  const DATE = new RegExp('^(?:' + [
    `\\d{1,2}\\. ?\\d{1,2}\\.(?: ?\\d{2}(?:\\d{2})?)?${AFTER_DATE}`,
    `\\d{4}-\\d{1,2}-\\d{1,2}${AFTER_DATE}`,
    `\\d{1,2}/\\d{1,2}/\\d{2}(?:\\d{2})?${AFTER_DATE}`,
    `\\d{4}/\\d{1,2}/\\d{1,2}${AFTER_DATE}`,
    TIME,
  ].join('|') + ')$', 'i');

  // Zápis čísla pre daný desatinný znak a povolené oddeľovače tisícov.
  function patterns(decimal, group) {
    return {
      plain: new RegExp(`^(?:\\d+(?:${decimal}\\d+)?|${decimal}\\d+)(?:e[+-]?\\d+)?$`, 'i'),
      grouped: new RegExp(`^[1-9]\\d{0,2}(${group})\\d{3}(?:\\1\\d{3})*(?:${decimal}\\d+)?$`),
    };
  }
  const FORMATS = {
    comma: { decimal: ',', groups: /[ '.]/g, ...patterns(',', "[ '.]") },
    dot: { decimal: '.', groups: /[ ',]/g, ...patterns('\\.', "[ ',]") },
  };

  const fail = (reason) => ({ ok: false, reason });

  // Zbaví bunku znamienka, meny a percenta. Vráti {sign, core} alebo {reason}.
  function clean(raw) {
    let s = (raw == null ? '' : String(raw))
      .replace(/[\u00a0\u2000-\u200a\u202f\u205f\t]/g, ' ')
      .replace(/[\ufeff\u200b]/g, '')
      .replace(/[\u2212\u2013\u2014]/g, '-')
      .replace(/\u2019/g, "'")
      .trim();
    if (s === '') return { reason: 'empty' };
    if (DATE.test(s)) return { reason: 'date' };

    let sign = 1;
    let signs = 0;
    const takeSign = () => {
      if (s[0] !== '-' && s[0] !== '+') return;
      if (s[0] === '-') sign = -sign;
      signs++;
      s = s.slice(1).trim();
    };

    const brackets = /^\((.*)\)$/.exec(s);
    if (brackets) {
      sign = -1;
      signs = 1;
      s = brackets[1].trim();
    }
    takeSign();
    s = s.replace(CURRENCY_START, '').trimStart();
    takeSign();
    s = s.replace(UNIT_END, '').trimEnd();
    s = s.replace(/[,.]-$/, '');            // 35,-
    if (s.endsWith('-')) {                  // 250-
      sign = -sign;
      signs++;
      s = s.slice(0, -1).trimEnd();
    }
    return signs > 1 ? { reason: 'text' } : { sign, core: s };
  }

  // Zápis s desatinnou bodkou a bez oddeľovačov tisícov, alebo null.
  function toPlain(core, format) {
    const f = FORMATS[format];
    if (f.plain.test(core)) return core.replace(',', '.');
    if (f.grouped.test(core)) return core.replace(f.groups, '').replace(f.decimal, '.');
    return null;
  }

  // MATH.md 2.1: platné číslice bez krajných núl a rád prvej z nich.
  function fromPlain(plain, sign, leadingZero) {
    const [mantissa, exponent] = plain.toLowerCase().split('e');
    const [int, frac = ''] = mantissa.split('.');
    const e = exponent ? Number(exponent) : 0;
    const all = int + frac;
    let sig = all.replace(/^0+/, '');
    if (sig === '') return fail('zero');
    let exp10 = int.length - 1 - (all.length - sig.length) + e;
    if (!Number.isSafeInteger(exp10)) return fail('text');   // rád by už nebol presný

    if ((frac !== '' || e < 0) && sig.length > SIG_DIGITS) {
      // Šum pohyblivej čiarky z iného programu. 15 číslic sa do Number zmestí presne.
      sig = String(Number(sig.slice(0, SIG_DIGITS)) + (sig[SIG_DIGITS] >= '5' ? 1 : 0));
      if (sig.length > SIG_DIGITS) exp10++;
    }
    let end = sig.length;                   // slučka namiesto /0+$/, ktorý je na dlhých číslach kvadratický
    while (sig[end - 1] === '0') end--;
    sig = sig.slice(0, end);
    return { ok: true, sig, exp10, decimals: Math.max(0, sig.length - 1 - exp10), sign, leadingZero };
  }

  function parse(raw, format) {
    if (!Object.hasOwn(FORMATS, format)) throw new RangeError(`Neznámy formát čísla: ${format}`);
    const { reason, sign, core } = clean(raw);
    if (reason) return fail(reason);
    const plain = toPlain(core, format);
    if (plain === null) {
      return fail(toPlain(core, format === 'comma' ? 'dot' : 'comma') === null ? 'text' : 'format_conflict');
    }
    return fromPlain(plain, sign, /^0\d+$/.test(core));
  }

  // Číselná bunka XLSX. x musí byť Number; NaN a nekonečno nie sú čísla.
  function fromDouble(x) {
    if (!Number.isFinite(x)) return fail('text');
    return fromPlain(Math.abs(x).toExponential(SIG_DIGITS - 1), x < 0 ? -1 : 1, false);
  }

  // MATH.md 3.2: formát pre celý stĺpec. delimiter je oddeľovač súboru, alebo null.
  function detectFormat(strings, delimiter) {
    let comma = 0;
    let dot = 0;
    let ambiguous = 0;
    let withDot = false;                    // nejednoznačná bunka s bodkou
    for (const raw of strings) {
      const { reason, core } = clean(raw);
      if (reason) continue;
      const asComma = toPlain(core, 'comma');
      const asDot = toPlain(core, 'dot');
      if (asComma === asDot) continue;      // neutrálna, alebo nie je číslo
      if (asDot === null) comma++;
      else if (asComma === null) dot++;
      else {
        ambiguous++;
        if (core.includes('.')) withDot = true;
      }
    }
    if (comma || dot) {
      return {
        used: comma >= dot ? 'comma' : 'dot',
        ambiguous: Math.min(comma, dot) / (comma + dot) > CONFLICT_SHARE,
      };
    }
    if (!ambiguous) return { used: 'comma', ambiguous: false };
    if (delimiter === ';') return { used: 'comma', ambiguous: true };
    if (delimiter === ',') return { used: 'dot', ambiguous: true };
    return { used: withDot ? 'comma' : 'dot', ambiguous: true };   // znak je oddeľovač tisícov
  }

  BF.numbers = { detectFormat, parse, fromDouble };
})();
