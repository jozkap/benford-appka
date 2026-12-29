// SVG grafy (U-8). API a CSS premenné: docs/SPEC.md, časť 6.
//
//   BF.chart.mount(container, model, opts)   vloží graf; opakované volanie na ten istý prvok ho prekreslí
//   BF.chart.build(model, opts)              samostatné <svg> bez ovládania, pre export a tlač
//   BF.chart.theme(element, overrides)       téma prečítaná z CSS premenných prvku
//   BF.chart.onBackground(theme, color)      tá istá téma s farbami čitateľnými na inom pozadí
//   BF.chart.seriesSlots(datasets)           index farby a značky každého súboru v porovnaní
//   BF.chart.selection({selectedDigit, testId}, digit, linked)   'exact', 'linked' alebo null; pre BF.view
//
// Kreslenie má dva kroky: scene() z dát spočíta strom {tag, attrs, children} bez DOM (testy bežia v Node),
// render() z neho vytvorí prvky cez BF.el, takže názvy súborov sú vždy len text.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const DEFAULTS = {
    bg: 'transparent', ink: '#1b1f24', muted: '#59616b', grid: '#dfe3e8',
    observed: '#1a56b0', expected: '#b8500b', flag: '#b42318', focus: null,
    font: null, fontSize: 12,
    series: ['#1a56b0', '#2a9d5c', '#b8327c', '#7a6a00'],
    bar: 'solid', barWidth: 0.72, barRadius: 2, patternSize: 6,
    expectedMark: 'tick', expectedWidth: 2.5, lineWidth: 2, gridWidth: 1, axisWidth: 1,
  };
  const COLORS = ['bg', 'ink', 'muted', 'grid', 'observed', 'expected', 'flag', 'focus'];
  // [najmenej, najviac]; hodnota mimo rozsahu by graf rozbila
  const NUMBERS = {
    fontSize: [8, 32], barWidth: [0.2, 1], barRadius: [0, 24], patternSize: [3, 24],
    expectedWidth: [1, 8], lineWidth: [1, 8], gridWidth: [0, 4], axisWidth: [0, 6],
  };
  const CHOICES = { bar: ['solid', 'hatch', 'dots'], expectedMark: ['line', 'tick', 'step'] };
  const SYSTEM_FONT = 'system-ui, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
  const MIN_SLOT = 6.5;         // užší stĺpec sa už nedá čítať, 90 dvojíc sa rozdelí do troch riadkov
  const ROW_SIZE = 30;
  const MARKERS = ['circle', 'square', 'triangle', 'diamond'];
  const DASHES = [null, '7 3', '2 3', '10 3 2 3'];
  const MAX_SERIES = 4;

  const cssName = (key) => `--bf-chart-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
  const hasDom = () => typeof document !== 'undefined';
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const r2 = (x) => Math.round(x * 100) / 100;
  const h = (tag, attrs, ...children) => ({ tag, attrs, children: children.flat(Infinity).filter(Boolean) });

  // ---- farby ----

  let pixel = null;
  const colorCache = new Map();

  // Ľubovoľná platná CSS farba ako [r, g, b, a]. V Node len #rrggbb a transparent.
  function rgba(color) {
    if (color === 'transparent') return [0, 0, 0, 0];
    const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
    if (hex) return [...hex.slice(1).map((c) => parseInt(c, 16)), 1];
    if (!hasDom()) throw new TypeError(`Neznáma farba: ${color}`);
    if (!colorCache.has(color)) {
      pixel ||= Object.assign(document.createElement('canvas'), { width: 1, height: 1 })
        .getContext('2d', { willReadFrequently: true });
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
      colorCache.set(color, [r, g, b, a / 255]);
    }
    return colorCache.get(color);
  }

  const toHex = (rgb) => `#${rgb.slice(0, 3).map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')}`;
  const mix = (a, b, share) => a.slice(0, 3).map((c, i) => c + (b[i] - c) * share);

  function luminance(rgb) {
    const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function contrast(a, b) {
    const [x, y] = [luminance(rgba(a)), luminance(rgba(b))].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  }

  const isDark = (color) => luminance(rgba(color)) < 0.18;

  // Posúva farbu k čiernej alebo bielej, kým nemá potrebný kontrast. Vyhovujúcu farbu nemení.
  function readable(color, bg, minimum, ratio = minimum) {
    if (contrast(color, bg) >= minimum) return color;
    const end = isDark(bg) ? [255, 255, 255] : [0, 0, 0];
    const from = rgba(color);
    for (let share = 0.05; share < 1; share += 0.05) {
      const next = toHex(mix(from, end, share));
      if (contrast(next, bg) >= ratio) return next;
    }
    return toHex(end);
  }

  function onBackground(theme, bg) {
    const to = (key, ratio) => readable(theme[key], bg, ratio);
    const ink = readable(theme.ink, bg, 4.5, 12);   // svetlý text tmavého návrhu má byť na papieri takmer čierny
    return {
      ...theme,
      bg, surface: bg, ink,
      muted: to('muted', 4.5),
      grid: isDark(theme.surface) === isDark(bg) ? theme.grid : toHex(mix(rgba(bg), rgba(ink), 0.16)),
      observed: to('observed', 3), expected: to('expected', 3), flag: to('flag', 3), focus: to('focus', 3),
      series: theme.series.map((c) => readable(c, bg, 3)),
    };
  }

  // ---- téma ----

  function problem(name, value) {
    const text = `Graf: neplatná hodnota ${name}: ${value}`;
    if (!hasDom()) throw new TypeError(text);
    console.error(text);
  }

  function readNumber(name, value, [lo, hi]) {
    if (typeof value === 'number') return clamp(value, lo, hi);
    const found = /^(\d*\.?\d+)(px|rem|%)?$/.exec(value);
    if (!found) { problem(name, value); return null; }
    let unit = 1;
    if (found[2] === '%') unit = 0.01;
    if (found[2] === 'rem') unit = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    return clamp(Number(found[1]) * unit, lo, hi);
  }

  // Farba bez var(), currentColor a podobne, aby platila aj v exporte mimo stránky.
  function readColor(name, value, element) {
    if (!hasDom()) return value;
    if (!CSS.supports('color', value)) { problem(name, value); return null; }
    if (/^#[0-9a-f]{6}$/i.test(value) || value === 'transparent') return value;
    const probe = BF.el('span', { hidden: true, style: { color: value } });
    (element || document.body).appendChild(probe);
    const { color } = getComputedStyle(probe);
    probe.remove();
    return color;
  }

  function surfaceOf(element) {
    for (let node = element; node; node = node.parentElement) {
      const color = getComputedStyle(node).backgroundColor;
      if (rgba(color)[3] > 0.99) return color;
    }
    return '#ffffff';
  }

  function theme(element = null, overrides = {}) {
    const css = element ? getComputedStyle(element) : null;
    const raw = (key, name) => {
      if (overrides[key] !== undefined && overrides[key] !== null) return overrides[key];
      return (css && css.getPropertyValue(name).trim()) || null;
    };
    const out = { ...DEFAULTS };
    const use = (key, read) => {
      const value = raw(key, cssName(key));
      const result = value === null ? null : read(cssName(key), value);
      if (result !== null) out[key] = result;
    };
    for (const key of COLORS) use(key, (name, value) => readColor(name, value, element));
    for (const key of Object.keys(NUMBERS)) use(key, (name, value) => readNumber(name, value, NUMBERS[key]));
    for (const key of Object.keys(CHOICES)) {
      use(key, (name, value) => {
        if (CHOICES[key].includes(value)) return value;
        problem(name, value);
        return null;
      });
    }
    out.font = raw('font', cssName('font')) || (css && css.fontFamily) || SYSTEM_FONT;
    out.series = DEFAULTS.series.map((fallback, i) => {
      const name = `--bf-chart-series-${i + 1}`;
      const value = (overrides.series && overrides.series[i]) || (css && css.getPropertyValue(name).trim());
      return (value && readColor(name, value, element)) || fallback;
    });
    out.focus ||= out.ink;
    // Skutočné pozadie pod grafom: okraj okolo značiek a výpočet kontrastu.
    out.surface = rgba(out.bg)[3] > 0.99 ? out.bg : element ? surfaceOf(element) : '#ffffff';
    return out;
  }

  // ---- text ----

  // Plátno nevie o týchto vlastnostiach návrhu (napr. tabular-nums); v grafe by boli texty širšie, než sa nameralo.
  const PLAIN_TEXT = { 'font-variant': 'normal', 'font-feature-settings': 'normal', 'letter-spacing': 'normal',
    'word-spacing': 'normal', 'text-transform': 'none' };
  let ruler = null;
  function textWidth(text, size, font, bold = false) {
    if (!hasDom()) return text.length * size * (bold ? 0.6 : 0.55);
    ruler ||= document.createElement('canvas').getContext('2d');
    ruler.font = `${bold ? 700 : 400} ${size}px ${font}`;
    return ruler.measureText(text).width;
  }

  // Skracuje v strede: koniec názvu („… (2)“, prípona) rozlišuje podobné súbory.
  function shorten(text, width, size, font, bold) {
    if (textWidth(text, size, font, bold) <= width) return text;
    const chars = [...text];
    const cut = (keep) => {
      const tail = Math.floor(keep * 0.4);
      return `${chars.slice(0, keep - tail).join('')}…${tail ? chars.slice(-tail).join('') : ''}`;
    };
    let lo = 1;
    let hi = Math.min(chars.length - 1, 400);
    while (lo < hi) {
      const mid = Math.ceil((lo + hi) / 2);
      if (textWidth(cut(mid), size, font, bold) <= width) lo = mid; else hi = mid - 1;
    }
    return cut(lo);
  }

  // ---- model grafu: spoločný tvar pre všetky tri druhy ----

  const dataTitle = (d) => (d.columnLabel ? `${d.name} · ${d.columnLabel}` : d.name);

  // Farba patrí súboru, nie poradiu: keď sa jeden odškrtne, ostatné si farbu nechajú.
  let slots = new Map();
  function seriesSlots(datasets) {
    if (datasets.length > MAX_SERIES) throw new RangeError(`Graf porovnania ukáže najviac ${MAX_SERIES} súbory`);
    const next = new Map();
    for (const { id } of datasets) if (slots.has(id)) next.set(id, slots.get(id));
    for (const { id } of datasets) {
      if (next.has(id)) continue;
      const used = new Set(next.values());
      next.set(id, [0, 1, 2, 3].find((i) => !used.has(i)));
    }
    slots = next;
    return datasets.map(({ id }) => next.get(id));
  }

  // 'exact' = vybraná číslica, 'linked' = s ňou súvisí v inom teste (prvá 4 a dvojice 40 až 49).
  function selection({ selectedDigit: chosen, testId }, digit, linked) {
    if (!chosen) return null;
    if (chosen.testId === testId) return chosen.digit === digit ? 'exact' : null;
    if (!linked) return null;
    const part = (test, pair) => (test === 'first' ? Math.floor(pair / 10) : pair % 10);
    if (testId === 'first2') return part(chosen.testId, digit) === chosen.digit ? 'linked' : null;
    if (chosen.testId === 'first2') return part(testId, chosen.digit) === digit ? 'linked' : null;
    return null;
  }

  // Stĺpec: {digit, expected, values, flag, state, label, tip}
  // simple: bežné slová a najviac jedna označená číslica, tá z vety pri výsledku; na základný pohľad.
  function describe(model, linked, simple) {
    const { kind } = model;
    const pct = (x) => BF.fmt.pct(x, 1);
    if (!['digits', 'compare', 'explain'].includes(kind)) throw new TypeError(`Neznámy druh grafu: ${kind}`);
    const testId = kind === 'explain' ? 'first' : model.testId;
    if (!Object.hasOwn(BF.stats.TESTS, testId)) throw new TypeError(`Neznámy test: ${testId}`);
    const test = BF.stats.TESTS[testId];
    const testName = BF.t(`test.${testId}`);
    const expectedText = BF.t(simple ? 'chart.law' : 'chart.expected');
    const base = { kind, testId, xTitle: testName, series: null, expectedText };
    const plain = { flag: null, state: null };

    if (kind === 'compare') {
      const own = seriesSlots(model.datasets);
      const series = model.datasets.map((d, i) => ({
        slot: own[i], name: d.name, n: d.tests[testId].n, values: d.tests[testId].digits.map((x) => x.observed),
      }));
      return {
        ...base, series,
        title: BF.t('compare.title'), subtitle: testName,
        label: BF.t('chart.compare', { test: testName, n: series.length }),
        columns: test.labels.map((digit, i) => ({
          ...plain, digit, expected: test.expected[i], values: series.map((s) => s.values[i]),
          label: `${digit}: ${[...series.map((s) => `${s.name} ${pct(s.values[i])}`),
            `${expectedText} ${pct(test.expected[i])}`].join('; ')}`,
          tip: [...series.map((s) => ({ slot: s.slot, value: pct(s.values[i]), text: s.name })),
            { key: 'expected', value: pct(test.expected[i]), text: expectedText }],
        })),
      };
    }

    if (kind === 'explain') {
      if (!Array.isArray(model.shares) || model.shares.length !== 9) throw new TypeError('shares má mať 9 podielov');
      const observedText = model.observedLabel || BF.t('chart.observed');
      return {
        ...base, observedText,
        title: BF.t('explain.title'), subtitle: testName, label: BF.t('chart.explain'),
        columns: test.labels.map((digit, i) => ({
          ...plain, digit, expected: test.expected[i], values: [model.shares[i]],
          label: `${digit}: ${observedText} ${pct(model.shares[i])}; ${expectedText} ${pct(test.expected[i])}`,
          tip: [{ key: 'observed', value: pct(model.shares[i]), text: observedText },
            { key: 'expected', value: pct(test.expected[i]), text: expectedText }],
        })),
      };
    }

    const { dataset } = model;
    const { n, digits } = dataset.tests[testId];
    const observedText = BF.t(simple ? 'chart.yours' : 'chart.observed');
    const main = simple && testId === 'first' ? BF.view.notable(dataset) : null;
    return {
      ...base, observedText,
      title: dataTitle(dataset),
      subtitle: BF.t('chart.subtitle', { test: testName, n }),
      label: simple && testId === 'first' ? BF.t('chart.first', { name: dataset.name })
        : BF.t('chart.digits', { name: dataset.name, test: testName }),
      columns: digits.map((d) => {
        const flag = simple ? (main && main.digit === d.digit ? d.flag : null) : d.flag;
        const flagText = flag ? BF.t(`flag.${flag}`) : null;
        const text = BF.t(simple ? 'chart.barSimple' : 'chart.bar', {
          digit: String(d.digit), n: d.count, observed: pct(d.observed), expected: pct(d.expected) });
        return {
          digit: d.digit, expected: d.expected, values: [d.observed], flag,
          state: selection(model, d.digit, linked),
          label: flagText ? `${text}, ${flagText}` : text,
          tip: [{ key: flag ? 'flag' : 'observed', value: pct(d.observed), text: observedText },
            { key: 'expected', value: pct(d.expected), text: expectedText },
            { value: BF.fmt.int(d.count), text: BF.t('table.count') },
            ...(flagText ? [{ key: flag, value: '', text: flagText }] : [])],
        };
      }),
    };
  }

  // ---- tvary ----

  const polygon = (points, x, y, r, attrs) =>
    h('polygon', { points: points.map(([a, b]) => `${r2(x + a * r)},${r2(y + b * r)}`).join(' '), ...attrs });

  function marker(shape, x, y, r, attrs) {
    if (shape === 'circle') return h('circle', { cx: r2(x), cy: r2(y), r, ...attrs });
    if (shape === 'square') return polygon([[-0.9, -0.9], [0.9, -0.9], [0.9, 0.9], [-0.9, 0.9]], x, y, r, attrs);
    if (shape === 'diamond') return polygon([[0, -1.25], [1.25, 0], [0, 1.25], [-1.25, 0]], x, y, r, attrs);
    return polygon([[0, -1.2], [1.2, 0.9], [-1.2, 0.9]], x, y, r, attrs);
  }

  // Nápadná číslica: šípka hore je viac, dole menej, než sa čaká.
  const arrow = (flag, x, y, r, attrs) =>
    polygon(flag === 'high' ? [[0, -1], [1, 0.8], [-1, 0.8]] : [[0, 1], [1, -0.8], [-1, -0.8]], x, y, r, attrs);

  function barPath(x, y, w, bottom, radius) {
    const r = Math.min(radius, w / 2, bottom - y);
    return `M${r2(x)},${r2(bottom)}V${r2(y + r)}Q${r2(x)},${r2(y)} ${r2(x + r)},${r2(y)}` +
      `H${r2(x + w - r)}Q${r2(x + w)},${r2(y)} ${r2(x + w)},${r2(y + r)}V${r2(bottom)}Z`;
  }

  // Šrafovanie a bodky: podklad je svetlý, tvar nesie vzor a obrys.
  function pattern(id, kind, color, size) {
    const shape = kind === 'hatch'
      ? h('rect', { width: r2(size * 0.42), height: size, fill: color })
      : h('circle', { cx: size / 2, cy: size / 2, r: r2(size * 0.27), fill: color });
    return h('pattern', {
      id, width: size, height: size, patternUnits: 'userSpaceOnUse',
      patternTransform: kind === 'hatch' ? 'rotate(45)' : null,
    }, h('rect', { width: size, height: size, fill: color, 'fill-opacity': 0.16 }), shape);
  }

  // Čiara očakávania s okrajom vo farbe pozadia, aby bola čitateľná aj cez stĺpec.
  const expectedLine = (d, t, cap) => [
    h('path', { d, fill: 'none', stroke: t.surface, 'stroke-width': t.expectedWidth + 2, 'stroke-opacity': 0.85,
      'stroke-linecap': cap, 'stroke-linejoin': 'round' }),
    h('path', { d, fill: 'none', stroke: t.expected, 'stroke-width': t.expectedWidth,
      'stroke-linecap': cap, 'stroke-linejoin': 'round' })];

  // Porovnanie kreslí očakávanie ako plochu so schodovitým obrysom, aby sa nepomýlilo s čiarami súborov.
  const markOf = (kind, t) => (kind === 'compare' ? 'step' : t.expectedMark);

  function expectedKey(x, cy, w, t, kind) {
    const line = { fill: 'none', stroke: t.expected, 'stroke-width': t.expectedWidth };
    const mark = markOf(kind, t);
    if (mark === 'tick') return h('path', { d: `M${r2(x + 2)},${r2(cy)}H${r2(x + w - 2)}`, ...line });
    if (mark === 'line') {
      return [h('path', { d: `M${r2(x)},${r2(cy)}H${r2(x + w)}`, ...line }),
        marker('circle', x + w / 2, cy, 3.5, { fill: t.surface, stroke: t.expected, 'stroke-width': 2 })];
    }
    const d = `M${r2(x)},${r2(cy - 4)}H${r2(x + w / 2)}V${r2(cy + 1)}H${r2(x + w)}`;
    return [kind === 'compare'
      ? h('path', { d: `${d}V${r2(cy + 6)}H${r2(x)}Z`, fill: t.expected, 'fill-opacity': 0.14 }) : null,
    h('path', { d, ...line })];
  }

  // ---- rozloženie ----

  const STEPS = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1];
  const tickText = (value, step) => BF.fmt.pct(value, step < 0.01 ? 1 : 0);

  // Zvislá mierka je vo všetkých riadkoch rovnaká, aby sa dali porovnať; najnižší riadok má aspoň minRow.
  function scaleRows(tops, room, minRow) {
    let low = new Set();
    for (;;) {
      const free = tops.reduce((sum, top, i) => (low.has(i) ? sum : sum + top), 0);
      const unit = (room - low.size * minRow) / free;
      const next = new Set(tops.flatMap((top, i) => (top * unit < minRow ? [i] : [])));
      if (next.size <= low.size || next.size === tops.length) {
        return { unit, heights: tops.map((top) => Math.max(minRow, top * unit)) };
      }
      low = next;
    }
  }

  let lastId = 0;

  // Obrázok zákona na úvod: deväť stĺpcov, hodnoty len pri 1 a 9, bez osí, legendy a ovládania.
  function lawScene({ width, height = null, theme: t }) {
    const f = t.fontSize;
    const W = Math.max(160, Math.round(width));
    const H = Math.round(height ?? clamp(W * 0.36, 120, 200));
    const shares = BF.stats.expected('first');
    const big = r2(f * 1.25);
    const slot = W / 9;
    const barW = slot * t.barWidth;
    const top = big * 1.4;
    const bottom = H - f * 1.6;
    const text = (x, y, value, attrs) => h('text', { x: r2(x), y: r2(y), 'text-anchor': 'middle', fill: t.ink, 'font-size': f, ...attrs }, value);
    const nodes = shares.map((share, i) => {
      const x = (i + 0.5) * slot;
      const y = bottom - ((bottom - top) * share) / shares[0];
      return h('g', { class: 'bf-law-bar' },
        h('path', { d: barPath(x - barW / 2, y, barW, bottom, t.barRadius), fill: t.expected }),
        i === 0 || i === 8 ? text(clamp(x, big * 1.2, W - big), y - big * 0.4, BF.fmt.pct(share, 0), { 'font-size': big, 'font-weight': 700, class: 'bf-law-value' }) : null,
        text(x, bottom + f * 1.25, String(i + 1), { class: 'bf-digit' }));
    });
    const svg = h('svg', { class: 'bf-chart bf-chart-law', viewBox: `0 0 ${W} ${H}`, 'font-family': t.font, style: PLAIN_TEXT,
      'aria-label': BF.t('chart.intro') }, nodes);
    return { svg, columns: [], width: W, height: H, inner: W, rows: 1, data: { kind: 'law' } };
  }

  // opts: {width, height, theme, title, legend, linked, simple}. Vráti strom a polohu stĺpcov pre ovládanie.
  function scene(model, opts) {
    if (model.kind === 'law') return lawScene(opts);
    const { width, height = null, theme: t, title = false, legend = true, linked = false, simple = false } = opts;
    const data = describe(model, linked, simple);
    const { columns: all, series, kind } = data;
    const id = `bf-chart-${++lastId}`;
    const f = t.fontSize;
    const small = r2(f * 0.92);
    // S vlastným pozadím potrebuje obsah okraj; súradnice začínajú až za ním.
    const pad = rgba(t.bg)[3] > 0 ? f : 0;
    const full = Math.max(200, Math.round(width));
    const W = full - 2 * pad;
    const k = all.length;
    const measure = (text, size = f, bold = false) => textWidth(text, size, t.font, bold);
    const fit = (text, w, size = f, bold = false) => shorten(text, w, size, t.font, bold);
    const label = (x, y, value, attrs = {}) =>
      h('text', { x: r2(x), y: r2(y), fill: t.muted, 'font-size': f, ...attrs }, value);
    const paint = (name, wide) => (t.bar === 'solid' || !wide ? { fill: t[name] }
      : { fill: `url(#${id}-${name})`, stroke: t[name], 'stroke-width': 1.25 });
    const nodes = [];
    let y = 0;

    if (title) {
      const big = r2(f * 1.3);
      y += big * 1.1;
      nodes.push(label(0, y, fit(data.title, W, big, true),
        { fill: t.ink, 'font-size': big, 'font-weight': 700, class: 'bf-title' }));
      y += f * 1.5;
      nodes.push(label(0, y, fit(data.subtitle, W), { class: 'bf-subtitle' }));
      y += f * 0.7;
    }

    if (legend) {
      const keyW = Math.max(24, f * 2);
      const items = series
        ? series.map((s) => {
          const count = simple ? ` (${BF.t('count.numbers', { n: s.n })})` : ` (n = ${BF.fmt.int(s.n)})`;       // počet čísel zostane vždy celý, skracuje sa len názov
          return {
            text: `${fit(s.name, W - keyW - 6 - measure(count) - 1)}${count}`,
            full: s.name,
            draw: (x, cy) => [
              h('line', { x1: r2(x), x2: r2(x + keyW), y1: r2(cy), y2: r2(cy), stroke: t.series[s.slot],
                'stroke-width': t.lineWidth, 'stroke-dasharray': DASHES[s.slot] }),
              marker(MARKERS[s.slot], x + keyW / 2, cy, 4.5, { fill: t.series[s.slot], stroke: t.surface, 'stroke-width': 1 })],
          };
        })
        : [{ text: data.observedText, draw: (x, cy) => h('rect', {
          x: r2(x + 4), y: r2(cy - f / 2), width: r2(keyW - 8), height: f, rx: Math.min(2, t.barRadius), ...paint('observed', true) }) }];
      items.push({ text: data.expectedText, draw: (x, cy) => expectedKey(x, cy, keyW, t, kind) });
      for (const flag of ['high', 'low']) {
        if (all.some((c) => c.flag === flag)) {
          items.push({ text: BF.t(`flag.${flag}`), draw: (x, cy) => arrow(flag, x + keyW / 2, cy, 5, { fill: t.flag }) });
        }
      }
      const line = Math.max(18, f * 1.6);
      let x = 0;
      y += line * 0.65;
      for (const item of items) {
        const text = item.full ? item.text : fit(item.text, W - keyW - 6);
        const w = keyW + 6 + measure(text);
        if (x > 0 && x + w > W) { x = 0; y += line; }
        nodes.push(h('g', { class: 'bf-legend' }, item.draw(x, y - f * 0.35),
          label(x + keyW + 6, y, text, { fill: t.ink }), item.full ? h('title', {}, item.full) : null));
        x += w + 16;
      }
      y += f * 0.8;
    }

    y += f * 1.15;
    nodes.push(label(0, y, BF.t('chart.share'), { class: 'bf-axis-title' }));
    y += f * 0.4;

    const highest = (columns) =>
      Math.max(...columns.flatMap((c) => [c.expected, ...c.values.filter((v) => v !== null)]));
    const left = Math.max(measure(tickText(0.2, 0.1), small), measure(tickText(0.055, 0.005), small)) + 8;
    const plotW = W - left - 2;
    const perRow = plotW / k < MIN_SLOT && k > ROW_SIZE ? ROW_SIZE : k;
    const rows = [];
    for (let i = 0; i < k; i += perRow) rows.push(all.slice(i, i + perRow));
    const head = f * 0.7 + 8;                     // miesto na šípku nad najvyšším stĺpcom
    const axis = f * 1.6;                         // číslice pod osou
    const footer = f * 1.4;                       // názov osi
    const fixed = y + rows.length * (head + axis) + footer;
    const natural = rows.length > 1 ? 250 : clamp(W * 0.42, 170, 340);
    const room = Math.max(rows.length * 50, height === null ? natural : height - 2 * pad - fixed);
    const { unit, heights } = scaleRows(rows.map(highest), room, rows.length > 1 ? 34 : 0);
    const tickStep = STEPS.find((s) => s * unit >= Math.max(26, f * 2)) || 1;

    const slot = plotW / perRow;
    const barW = Math.max(1, slot * t.barWidth);
    const wide = barW >= t.patternSize * 1.5;     // v užšom stĺpci by vzor nebolo vidieť
    const digitW = measure('88');
    const every = [1, 2, 5, 10].find((e) => e * slot >= digitW * (k > 10 ? 1.5 : 1)) || 10;
    const columns = [];

    rows.forEach((row, rowIndex) => {
      const top = y;
      const bottom = y + head + heights[rowIndex];
      const Y = (v) => bottom - v * unit;
      const X = (i) => left + (i + 0.5) * slot;
      const right = left + row.length * slot;

      const grid = [];
      for (let i = 0; i * tickStep * unit <= bottom - top - 4 && i * tickStep <= 1; i++) {
        const v = i * tickStep;
        if (i && t.gridWidth) {
          grid.push(h('line', { x1: r2(left), x2: r2(right), y1: r2(Y(v)), y2: r2(Y(v)), stroke: t.grid, 'stroke-width': t.gridWidth }));
        }
        grid.push(label(left - 6, Y(v) + small * 0.35, tickText(v, tickStep), { 'text-anchor': 'end', 'font-size': small }));
      }
      nodes.push(h('g', { class: 'bf-grid' }, grid));

      const mark = markOf(kind, t);
      const steps = row.map((c, i) => `${i ? 'V' : `M${r2(left)},`}${r2(Y(c.expected))}H${r2(left + (i + 1) * slot)}`).join('');
      if (kind === 'compare') {
        nodes.push(h('path', { class: 'bf-expected-area', d: `${steps}V${r2(bottom)}H${r2(left)}Z`, fill: t.expected, 'fill-opacity': 0.14 }));
      }

      const flags = [];
      const exact = row.findIndex((c) => c.state === 'exact');
      row.forEach((c, i) => {
        const x = X(i);
        const share = series ? null : c.values[0];
        const parts = [h('rect', {
          class: 'bf-hit', x: r2(x - slot / 2), y: r2(top), width: r2(slot), height: r2(bottom + axis - top),
          fill: t.ink, 'fill-opacity': c.state ? 0.1 : 0,
        })];
        if (share) {
          parts.push(h('path', {
            class: 'bf-bar-fill', d: barPath(x - barW / 2, Math.min(Y(share), bottom - 1), barW, bottom, t.barRadius),
            ...paint(c.flag ? 'flag' : 'observed', wide),
            ...(c.state === 'exact' ? { stroke: t.ink, 'stroke-width': slot < 14 ? 1 : 2 } : {}),
          }));
        }
        // Vybraná číslica má popis vždy; popis tesne vedľa nej ustúpi.
        const crowded = exact !== -1 && exact !== i && every > 1 && Math.abs(exact - i) * slot < digitW * 1.4;
        if (c.state === 'exact' || (c.digit % every === 0 && !crowded)) {
          parts.push(label(x, bottom + f * 1.2, String(c.digit),
            { 'text-anchor': 'middle', fill: t.ink, 'font-weight': c.state ? 700 : null, class: 'bf-digit' }));
        }
        const highestY = Math.min(...[c.expected, ...c.values].filter((v) => v !== null).map(Y));
        if (c.flag) {
          const size = clamp(slot * 0.45, 3, 5);
          flags.push(arrow(c.flag, x, highestY - size - 4, size, { class: `bf-flag bf-flag-${c.flag}`, fill: t.flag }));
        }
        nodes.push(h('g', { class: 'bf-bar' }, parts));
        columns.push({ ...c, x, top, bottom: bottom + axis, slot, row: rowIndex, highestY });
      });
      nodes.push(h('line', { class: 'bf-axis', x1: r2(left), x2: r2(right), y1: r2(bottom), y2: r2(bottom), stroke: t.ink, 'stroke-width': t.axisWidth }));

      let expected;
      if (mark === 'tick') {
        const half = Math.min(slot / 2 - (slot > 12 ? 1 : 0.4), barW / 2 + 5);
        expected = expectedLine(row.map((c, i) => `M${r2(X(i) - half)},${r2(Y(c.expected))}H${r2(X(i) + half)}`).join(''), t, 'butt');
      } else if (mark === 'step') {
        expected = expectedLine(steps, t, 'butt');
      } else {
        expected = expectedLine(`M${row.map((c, i) => `${r2(X(i))},${r2(Y(c.expected))}`).join('L')}`, t, 'round');
        if (slot >= 16) {
          expected.push(...row.map((c, i) => marker('circle', X(i), Y(c.expected), 3.5, { fill: t.surface, stroke: t.expected, 'stroke-width': 2 })));
        }
      }
      // Kreslí sa nad stĺpcami, ale klik má dostať stĺpec.
      nodes.push(h('g', { class: 'bf-expected', 'data-mark': mark, 'pointer-events': 'none' }, expected),
        h('g', { 'pointer-events': 'none' }, flags));

      (series || []).forEach((s, at) => {
        if (s.n === 0) return;
        const points = row.map((c, i) => [X(i), Y(c.values[at])]);
        const color = t.series[s.slot];
        // Pri 90 bodoch by sa značky zliali: kreslí sa len každá niekoľká a súbory ich majú posunuté.
        const gap = slot >= 26 ? 1 : 2 * Math.ceil(26 / slot);
        const shift = Math.floor((s.slot * gap) / MAX_SERIES);
        nodes.push(h('g', { class: 'bf-series', 'data-slot': s.slot, 'pointer-events': 'none' },
          h('path', { d: `M${points.map((p) => p.map(r2).join(',')).join('L')}`, fill: 'none', stroke: color,
            'stroke-width': t.lineWidth, 'stroke-dasharray': DASHES[s.slot], 'stroke-linejoin': 'round' }),
          points.filter((_, i) => i % gap === shift).map(([x, py]) =>
            marker(MARKERS[s.slot], x, py, slot < 14 ? 3.5 : 4.5, { fill: color, stroke: t.surface, 'stroke-width': 1.5 }))));
      });
      y = bottom + axis;
    });

    y += f * 0.95;
    nodes.push(label(left + plotW / 2, y, data.xTitle, { 'text-anchor': 'middle', class: 'bf-axis-title' }));
    const H = Math.ceil(y + f * 0.45 + 2 * pad);

    const patterns = t.bar === 'solid' || series ? null
      : ['observed', 'flag'].map((name) => pattern(`${id}-${name}`, t.bar, t[name], t.patternSize));
    const svg = h('svg', { class: `bf-chart bf-chart-${kind}`, viewBox: `${-pad} ${-pad} ${full} ${H}`, 'font-family': t.font,
      style: PLAIN_TEXT, 'aria-label': data.label },
      patterns ? h('defs', {}, patterns) : null,
      pad ? h('rect', { class: 'bf-bg', x: -pad, y: -pad, width: full, height: H, fill: t.bg }) : null,
      nodes);
    return { svg, columns, width: full, height: H, inner: W, rows: rows.length, data };
  }

  // ---- DOM ----

  const render = (node) => (typeof node === 'object'
    ? BF.el(`svg:${node.tag}`, node.attrs, node.children.map(render)) : node);

  // Bublina má obrátené farby (podklad je farba textu), takže je čitateľná v každom návrhu.
  function tooltip(column, t, W) {
    const f = t.fontSize;
    const line = f * 1.45;
    const pad = 8;
    const measure = (text, bold) => textWidth(text, f, t.font, bold);
    const rows = column.tip.map((r) => ({ ...r, text: shorten(r.text, 180, f, t.font) }));
    const valueW = Math.max(...rows.map((r) => measure(r.value, true)));
    const w = Math.min(W, pad * 2 + 16 + Math.max(...rows.map((r) => (r.value ? valueW + 7 : 0) + measure(r.text))));
    const height = pad * 2 + line * rows.length + f;
    const color = (c) => readable(c, t.ink, 3);
    const key = ({ slot, key: name }, x, y) => {
      if (slot !== undefined) return marker(MARKERS[slot], x, y, 4, { fill: color(t.series[slot]) });
      if (name === 'high' || name === 'low') return arrow(name, x, y, 4, { fill: color(t.flag) });
      if (name === 'expected') return h('rect', { x: x - 5, y: r2(y - 1.5), width: 10, height: 3, fill: color(t.expected) });
      return name ? h('rect', { x: x - 4, y: r2(y - 4), width: 8, height: 8, fill: color(t[name]) }) : null;
    };
    const text = { fill: isDark(t.ink) ? '#ffffff' : '#000000', 'font-size': f };
    // Nad stĺpcom; kde by zakryla legendu, tam vedľa neho.
    const above = column.highestY - height - 14;
    const beside = column.x + column.slot / 2 + 6;
    const y = r2(Math.max(column.top, above));
    const x = r2(clamp(above >= column.top ? column.x - w / 2 : beside + w <= W ? beside : column.x - column.slot / 2 - 6 - w, 0, W - w));
    return h('g', { class: 'bf-tip', 'pointer-events': 'none', transform: `translate(${x},${y})`, 'aria-hidden': 'true' },
      h('rect', { width: r2(w), height: r2(height), rx: 4, fill: t.ink }),
      h('text', { ...text, x: pad, y: r2(pad + f * 0.85), 'font-weight': 700 }, String(column.digit)),
      rows.map((r, i) => {
        const at = r2(pad + f * 0.85 + line * (i + 1));
        return [key(r, pad + 5, at - f * 0.35),
          r.value ? h('text', { ...text, x: pad + 16, y: at, 'font-weight': 700 }, r.value) : null,
          h('text', { ...text, x: r2(pad + 16 + (r.value ? valueW + 7 : 0)), y: at }, r.text)];
      }));
  }

  // Kde sa naposledy kliklo.
  const pressed = { x: null, y: null };
  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', (event) => { pressed.x = event.clientX; pressed.y = event.clientY; }, true);
  }

  // Hodnoty myšou, dotykom aj klávesnicou. Celý graf je jedna zastávka tabulátora, v ňom sa chodí šípkami.
  function activate(svg, { columns, data, inner }, t, opts, memory) {
    const clickable = typeof opts.onDigit === 'function';
    const nodes = [...svg.querySelectorAll('.bf-bar')];
    let tip = null;
    let ring = null;
    let shown = null;

    const hide = () => { tip?.remove(); tip = null; shown = null; };
    const show = (i) => {
      hide();
      shown = i;
      tip = svg.appendChild(render(tooltip(columns[i], t, inner)));
    };
    // Graf, ktorý sa po kliknutí objavil pod nehybnou myšou, nemá sám otvoriť bublinu.
    const hover = (event, i) => {
      if (event.pointerType === 'mouse' && event.clientX === pressed.x && event.clientY === pressed.y) return;
      show(i);
    };
    const reach = (i) => nodes.forEach((n, j) => n.setAttribute('tabindex', j === i ? '0' : '-1'));

    nodes.forEach((node, i) => {
      const c = columns[i];
      node.setAttribute('role', clickable ? 'button' : 'img');
      node.setAttribute('aria-label', c.label);
      node.setAttribute('data-digit', c.digit);
      node.style.setProperty('outline', 'none');         // fokus kreslí vlastný rám nižšie
      if (data.kind === 'digits') node.setAttribute('data-testid', `bar-${data.testId}-${c.digit}`);
      if (c.flag) node.setAttribute('data-flag', c.flag);
      if (clickable) {
        node.setAttribute('aria-pressed', String(c.state === 'exact'));
        node.style.setProperty('cursor', 'pointer');
        node.addEventListener('click', () => opts.onDigit(c.digit));
      }
      node.addEventListener('pointerenter', (event) => hover(event, i));
      node.addEventListener('pointermove', (event) => { if (shown !== i) hover(event, i); });
      node.addEventListener('focus', () => {
        memory.digit = c.digit;
        reach(i);
        if (!node.matches(':focus-visible')) return;
        ring = svg.appendChild(render(h('rect', {
          class: 'bf-focus', x: r2(c.x - c.slot / 2 + 0.5), y: r2(c.top + 1), width: r2(Math.max(3, c.slot - 1)),
          height: r2(c.bottom - c.top - 2), rx: 2, fill: 'none', stroke: t.focus, 'stroke-width': 2, 'pointer-events': 'none',
        })));
        show(i);
      });
      node.addEventListener('blur', () => { ring?.remove(); ring = null; hide(); });
    });
    svg.addEventListener('pointerleave', hide);

    svg.addEventListener('keydown', (event) => {
      const i = nodes.indexOf(event.target);
      if (i === -1 || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape') { hide(); return; }
      if (clickable && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        if (!event.repeat) opts.onDigit(columns[i].digit);
        return;
      }
      const to = {
        ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: nodes.length - 1,
        ...(nodes.length > 10 ? { ArrowUp: i - 10, ArrowDown: i + 10 } : {}),
      }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      if (!nodes[to] || to === i) return;
      nodes[to].focus();
      if (clickable && opts.selectOnArrow) opts.onDigit(columns[to].digit);
    });

    const selected = columns.findIndex((c) => c.state === 'exact');
    reach(Math.max(0, selected !== -1 ? selected : columns.findIndex((c) => c.digit === memory.digit)));
    return nodes;
  }

  const instances = new WeakMap();

  function innerWidth(container) {
    const { paddingLeft, paddingRight } = getComputedStyle(container);
    return container.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  }

  function draw(container, instance) {
    const { model, opts, memory } = instance;
    const active = document.activeElement;
    const digit = container.contains(active) ? active.getAttribute('data-digit') : null;
    const t = theme(container, opts.theme);
    instance.width = innerWidth(container);
    const drawn = scene(model, { ...opts, theme: t, width: opts.width || (instance.width > 0 ? instance.width : 640) });
    const svg = render(drawn.svg);
    const interactive = drawn.columns.length > 0;
    svg.setAttribute('role', interactive ? 'group' : 'img');
    // 100 %, nie pevná šírka: graf potom nebráni rámu v návrhu zúžiť sa.
    const size = opts.width ? { width: `${drawn.width}px`, height: 'auto' } : { width: '100%', height: `${drawn.height}px` };
    for (const [key, value] of Object.entries({ display: 'block', 'max-width': '100%', ...size })) svg.style.setProperty(key, value);
    const nodes = interactive ? activate(svg, drawn, t, opts, memory) : [];
    BF.fill(container, svg);
    // Prekreslenie po výbere číslice nesmie používateľovi klávesnice zobrať miesto v grafe.
    if (digit !== null) nodes.find((n) => n.getAttribute('data-digit') === digit)?.focus({ preventScroll: true });
  }

  function mount(container, model, opts = {}) {
    let instance = instances.get(container);
    if (instance) Object.assign(instance, { model, opts });
    else {
      instance = { model, opts, memory: {}, width: 0 };
      instances.set(container, instance);
      const alive = () => instances.get(container) === instance;
      instance.observer = new ResizeObserver(() => {
        const width = innerWidth(container);
        // Šírka 0 je skrytý pohľad; prekreslí sa, keď sa ukáže.
        if (alive() && !instance.opts.width && width > 0 && Math.abs(width - instance.width) >= 1) draw(container, instance);
      });
      instance.observer.observe(container);
      // Šírka textov sa meria písmom návrhu, ktoré sa po prvom použití ešte len načítava.
      queueMicrotask(() => document.fonts.ready.then(() => { if (alive()) draw(container, instance); }));
    }
    draw(container, instance);
    return {
      destroy() {
        instance.observer.disconnect();
        if (instances.get(container) !== instance) return;
        instances.delete(container);
        BF.fill(container);
      },
    };
  }

  // theme je hotová téma z BF.chart.theme() alebo onBackground().
  function build(model, { theme: t, width = 720, ...opts }) {
    const drawn = scene(model, { ...opts, width, theme: t });
    const svg = render(drawn.svg);
    svg.setAttribute('role', 'img');
    svg.setAttribute('width', drawn.width);
    svg.setAttribute('height', drawn.height);
    return { svg, width: drawn.width, height: drawn.height };
  }

  // scene, contrast a cssName sú pre testy.
  BF.chart = { mount, build, theme, onBackground, seriesSlots, selection, dataTitle, scene, contrast, cssName };
})();
