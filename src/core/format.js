// Formát čísel podľa jazyka (U-5). API: docs/SPEC.md, časť 6; pravidlá zobrazenia: MATH.md, časť 5.
// Len na zobrazenie: kategórie a závery sa vždy určujú z nezaokrúhlených hodnôt.
// null, undefined, NaN a nekonečno sa zobrazia ako pomlčka.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const DASH = '–';
  const MINUS = '−';
  const NBSP = '\u00a0';
  const SUPER = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September',
    'October', 'November', 'December'];

  const isSk = () => BF.getLang() === 'sk';
  const valid = (x) => typeof x === 'number' && Number.isFinite(x);

  // plain: zápis s bodkou a mínusom '-', napríklad '-1234.50'.
  function localize(plain) {
    const negative = plain[0] === '-' && /[1-9]/.test(plain); // „-0.00“ je nula bez znamienka
    const [int, frac] = plain.replace('-', '').split('.');
    const grouped = int.replace(/\B(?=(\d{3})+$)/g, isSk() ? NBSP : ',');
    return (negative ? MINUS : '') + grouped + (frac ? (isSk() ? ',' : '.') + frac : '');
  }

  function scientific(x) {
    const [mantissa, exp] = x.toExponential(2).split('e');
    const power = [...exp.replace('+', '')].map((c) => SUPER[c]).join('');
    return `${localize(mantissa)}${NBSP}·${NBSP}10${power}`;
  }

  // Bez decimals ukáže celé číslo celé a ostatné na 6 platných číslic bez koncových núl.
  function num(x, decimals) {
    if (!valid(x)) return DASH;
    const abs = Math.abs(x);
    if (abs >= 1e15 || (decimals === undefined && abs > 0 && abs < 1e-6)) return scientific(x);
    if (decimals !== undefined) return localize(x.toFixed(decimals));
    if (Number.isInteger(x)) return localize(String(x));
    const places = Math.min(20, Math.max(2, 5 - Math.floor(Math.log10(abs))));
    return localize(x.toFixed(places).replace(/\.?0+$/, ''));
  }

  const int = (x) => num(x, 0);

  const pct = (x, decimals = 1) =>
    (valid(x) ? num(100 * x, decimals) + (isSk() ? `${NBSP}%` : '%') : DASH);

  // Rozdiel podielov v percentuálnych bodoch, vždy so znamienkom.
  function pp(x, decimals = 1) {
    if (!valid(x)) return DASH;
    const text = num(100 * x, decimals);
    const sign = x > 0 && /[1-9]/.test(text) ? '+' : '';
    return `${sign}${text}${NBSP}${isSk() ? `p.${NBSP}b.` : 'pp'}`;
  }

  function p(x) {
    if (!valid(x)) return DASH;
    if (x < 0.0001) return `<${NBSP}${num(0.0001, 4)}`;
    if (x > 0.9999) return `>${NBSP}${num(0.9999, 4)}`;
    // Významné p sa nesmie zaokrúhliť na 0,0500, vyzeralo by ako nevýznamné.
    for (let places = 4; places <= 15; places++) {
      if (x >= 0.05 || Number(x.toFixed(places)) < 0.05) return num(x, places);
    }
    return `<${NBSP}${num(0.05, 2)}`;
  }

  // „p = 0,0312“ alebo „p < 0,0001“
  function pText(x) {
    const text = p(x);
    return /^[<>]/.test(text) ? `p ${text}` : `p = ${text}`;
  }

  function date(d) {
    return isSk()
      ? `${d.getDate()}.${NBSP}${d.getMonth() + 1}.${NBSP}${d.getFullYear()}`
      : `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  }

  // Do CSV: plná presnosť, bez medzier medzi tisícmi a s obyčajným mínusom, aby to Excel prečítal ako číslo.
  function raw(x) {
    if (!valid(x)) return '';
    return isSk() ? String(x).replace('.', ',') : String(x);
  }

  // Bunka z dát: číslo z XLSX podľa jazyka v plnej presnosti, text presne tak, ako je v súbore.
  const cell = (value) => (typeof value === 'number' ? raw(value) : value);

  BF.fmt = { num, int, pct, pp, p, pText, date, raw, cell };
})();
