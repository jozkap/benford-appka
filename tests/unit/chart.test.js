'use strict';
// Rozloženie grafu bez DOM: strom z BF.chart.scene(). Vzhľad a ovládanie sa skúšajú v prehliadači.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');

const BF = load('stats', 'i18n', 'format', 'dom', 'chart', 'view');
const { scene, theme, onBackground, contrast, cssName, seriesSlots } = BF.chart;

const base = theme();
const dataset = (id, counts, testId = 'first', extra = {}) => ({
  id, name: `${id}.csv`, columnLabel: '', tests: { [testId]: BF.stats.evaluate(counts, testId) }, ...extra });
const DATA = dataset('a', [250, 200, 120, 100, 80, 70, 60, 60, 60]);
const pairs = BF.stats.expected('first2').map((p, i) => Math.round(3000 * p) + (i === 38 ? 120 : 0));
const PAIRS = dataset('b', pairs, 'first2');

function all(node, match, found = []) {
  if (typeof node === 'object') {
    if (match(node)) found.push(node);
    for (const child of node.children) all(child, match, found);
  }
  return found;
}
const byClass = (svg, name) => all(svg, (n) => String(n.attrs.class || '').split(' ').includes(name));
const texts = (svg) => all(svg, (n) => n.tag === 'text').map((n) => n.children.join(''));
const digits = (d, testId = 'first', extra = {}) => ({ kind: 'digits', dataset: d, testId, ...extra });

// Číslo v ceste alebo atribúte nesmie byť NaN ani Infinity.
function assertFinite(svg) {
  for (const node of all(svg, () => true)) {
    for (const [key, value] of Object.entries(node.attrs)) assert.doesNotMatch(String(value), /NaN|Infinity|undefined/, `${node.tag} ${key}`);
  }
}

// Text sa nesmie dostať mimo obrázka; šírka je odhad, preto sa kontroluje začiatok a kotva.
function assertInside({ svg, inner, height }) {
  for (const node of all(svg, (n) => n.tag === 'text')) {
    const { x, y } = node.attrs;
    const w = node.children.join('').length * node.attrs['font-size'] * 0.55;
    const anchor = node.attrs['text-anchor'];
    const from = anchor === 'middle' ? x - w / 2 : anchor === 'end' ? x - w : x;
    assert.ok(from >= -4 && y > 0 && y <= height, `${node.children} na ${x}, ${y}`);
    if (!node.attrs['font-weight']) assert.ok(from + w <= inner + 6, `${node.children} vytŕča vpravo`);
  }
}

test('AK-17 výška stĺpca aj značka očakávania sú v tej istej mierke od nuly', () => {
  const { svg, columns } = scene(digits(DATA), { width: 600, theme: base });
  const bars = byClass(svg, 'bf-bar-fill').map((n) => n.attrs.d);
  const bottom = Number(/^M[\d.]+,([\d.]+)/.exec(bars[0])[1]);
  const top = (d) => Number(/Q[\d.]+,([\d.]+)/.exec(d)[1]);
  const unit = (bottom - top(bars[0])) / 0.25;
  DATA.tests.first.digits.forEach((d, i) => assert.ok(Math.abs((bottom - top(bars[i])) / unit - d.observed) < 1e-4, `číslica ${d.digit}`));
  const ticks = [...byClass(svg, 'bf-expected')[0].children[1].attrs.d.matchAll(/M[\d.]+,([\d.]+)/g)].map((m) => Number(m[1]));
  assert.equal(ticks.length, 9);
  ticks.forEach((y, i) => assert.ok(Math.abs((bottom - y) / unit - BF.stats.expected('first')[i]) < 1e-4));
  assert.equal(columns.length, 9);
});

test('AK-35 90 dvojíc sa na úzkej šírke rozdelí do troch riadkov s rovnakou mierkou', () => {
  const narrow = scene(digits(PAIRS, 'first2'), { width: 343, theme: base });
  assert.equal(narrow.rows, 3);
  assert.equal(narrow.columns.length, 90);
  assert.ok(narrow.columns[0].slot > 9, `šírka na stĺpec ${narrow.columns[0].slot}`);
  assert.deepEqual([0, 29, 30, 89].map((i) => [narrow.columns[i].digit, narrow.columns[i].row]), [[10, 0], [39, 0], [40, 1], [99, 2]]);
  const heights = byClass(narrow.svg, 'bf-bar-fill').map((n) => {
    const [, y0, y1] = /^M[\d.]+,([\d.]+).*?Q[\d.]+,([\d.]+)/.exec(n.attrs.d);
    return y0 - y1;
  });
  const units = heights.map((v, i) => v / PAIRS.tests.first2.digits[i].observed);
  assert.ok(Math.max(...units) / Math.min(...units) < 1.02);
  assert.equal(scene(digits(PAIRS, 'first2'), { width: 720, theme: base }).rows, 1);
  assertInside(narrow);
});

test('AK-22 nápadná číslica má šípku so smerom, legendu a text', () => {
  const { svg, columns } = scene(digits(PAIRS, 'first2'), { width: 800, theme: base });
  assert.equal(byClass(svg, 'bf-flag-high').length, 1);
  assert.equal(byClass(svg, 'bf-flag-low').length, 0);
  assert.ok(texts(svg).includes(BF.t('flag.high')));
  assert.ok(!texts(svg).includes(BF.t('flag.low')));
  assert.match(columns[38].label, /^48: 1\d\d .*viac, než sa čaká$/);
});

test('AK-38 obrázok zákona: deväť stĺpcov v mierke, hodnoty len pri 1 a 9', () => {
  const law = BF.stats.expected('first');
  for (const width of [200, 330, 900]) {
    const drawn = scene({ kind: 'law' }, { width, theme: base });
    assertFinite(drawn.svg);
    assertInside(drawn);
    assert.deepEqual(drawn.columns, [], 'nedá sa ovládať');
    assert.deepEqual(byClass(drawn.svg, 'bf-law-value').map((n) => n.children.join('')), ['30\u00a0%', '5\u00a0%']);
    assert.deepEqual(byClass(drawn.svg, 'bf-digit').map((n) => n.children.join('')), [...'123456789']);
    const heights = byClass(drawn.svg, 'bf-law-bar').map(({ children: [{ attrs: { d } }] }) =>
      Number(/^M[\d.]+,([\d.]+)/.exec(d)[1]) - Number(/Q[\d.]+,([\d.]+)/.exec(d)[1]));
    heights.forEach((x, i) => assert.ok(Math.abs(x / heights[0] - law[i] / law[0]) < 1e-3, `číslica ${i + 1}`));
    assert.equal(drawn.svg.attrs['aria-label'], BF.t('chart.intro'));
  }
});

test('AK-39 jednoduchý graf má bežné slová a označí len číslicu z vety pri výsledku, hodnoty sú tie isté', () => {
  const d = dataset('c', [100, 200, 120, 100, 80, 70, 60, 60, 210], 'first', { verdict: { code: 'deviation', params: {} } });
  assert.ok(d.tests.first.digits.some((x) => x.flag), 'skúška potrebuje nápadnú číslicu');
  const [full, simple] = [false, true].map((x) => scene(digits(d), { width: 600, theme: base, simple: x }));
  const list = texts(simple.svg);
  assert.ok(list.includes('v dátach') && list.includes('podľa zákona'));
  assert.doesNotMatch(JSON.stringify(simple), /pozorovan|očakávan/i);
  assert.ok(d.tests.first.digits.filter((x) => x.flag).length > 1, 'nápadných je viac, označená len jedna');
  assert.deepEqual(simple.columns.filter((c) => c.flag).map((c) => c.digit), [BF.view.notable(d).digit]);
  assert.deepEqual(scene(digits({ ...DATA, verdict: { code: 'consistent', params: {} } }), { width: 600, theme: base, simple: true }).columns.filter((c) => c.flag), [], 'pri zhode nič');
  assert.match(JSON.stringify(full), /než sa čaká/);
  // Podrobný graf má legendu na dva riadky, preto sa porovnáva výška stĺpcov, nie poloha.
  const shape = ({ svg }) => byClass(svg, 'bf-bar-fill').map(({ attrs: { d } }) =>
    (Number(/^M[\d.]+,([\d.]+)/.exec(d)[1]) - Number(/Q[\d.]+,([\d.]+)/.exec(d)[1])).toFixed(1));
  assert.deepEqual(shape(simple), shape(full));
  const compare = texts(scene({ kind: 'compare', datasets: [DATA, d], testId: 'first' }, { width: 900, theme: base, simple: true }).svg);
  assert.ok(compare.some((x) => x.endsWith('(1\u00a0000 čísel)')), compare.join(' | '));
});

test('očakávané rozdelenie má tri podoby a v porovnaní je vždy plocha', () => {
  const mark = (expectedMark) => byClass(scene(digits(DATA), { width: 500, theme: theme(null, { expectedMark }) }).svg, 'bf-expected')[0];
  assert.deepEqual(['line', 'tick', 'step'].map((m) => mark(m).attrs['data-mark']), ['line', 'tick', 'step']);
  assert.equal(mark('line').children.filter((n) => n.tag === 'circle').length, 9);
  const compare = scene({ kind: 'compare', datasets: [DATA], testId: 'first' }, { width: 500, theme: base }).svg;
  assert.equal(byClass(compare, 'bf-expected-area').length, 1);
});

test('výplň stĺpca: plná, šrafy, bodky; v úzkom stĺpci vždy plná', () => {
  // Druhý stĺpec: prvý je v DATA nápadný a má inú farbu.
  const fill = (bar, model, width) => byClass(scene(model, { width, theme: theme(null, { bar }) }).svg, 'bf-bar-fill')[1].attrs.fill;
  assert.equal(fill('solid', digits(DATA), 500), base.observed);
  assert.equal(byClass(scene(digits(DATA), { width: 500, theme: base }).svg, 'bf-bar-fill')[0].attrs.fill, base.flag);
  for (const bar of ['hatch', 'dots']) {
    const { svg } = scene(digits(DATA), { width: 500, theme: theme(null, { bar }) });
    const ref = /^url\(#(.+)\)$/.exec(byClass(svg, 'bf-bar-fill')[1].attrs.fill)[1];
    assert.equal(all(svg, (n) => n.tag === 'pattern' && n.attrs.id === ref).length, 1);
    assert.equal(fill(bar, digits(PAIRS, 'first2'), 343), base.observed);
  }
});

test('výber číslice: presná zhoda a súvisiace číslice iného testu', () => {
  const states = (model, linked) => scene(model, { width: 500, theme: base, linked }).columns.filter((c) => c.state).map((c) => [c.digit, c.state]);
  assert.deepEqual(states(digits(DATA, 'first', { selectedDigit: { testId: 'first', digit: 4 } })), [[4, 'exact']]);
  const other = digits(PAIRS, 'first2', { selectedDigit: { testId: 'first', digit: 4 } });
  assert.deepEqual(states(other), []);
  assert.deepEqual(states(other, true).map(([d]) => d), [40, 41, 42, 43, 44, 45, 46, 47, 48, 49]);
  assert.deepEqual(states(digits(PAIRS, 'first2', { selectedDigit: { testId: 'second', digit: 7 } }), true).map(([d]) => d),
    [17, 27, 37, 47, 57, 67, 77, 87, 97]);
  assert.deepEqual(states(digits(DATA, 'first', { selectedDigit: { testId: 'first2', digit: 48 } }), true), [[4, 'linked']]);
});

test('vybraná dvojica má na osi popis aj mimo pravidelného kroku', () => {
  const { svg } = scene(digits(PAIRS, 'first2', { selectedDigit: { testId: 'first2', digit: 48 } }), { width: 720, theme: base });
  const shown = byClass(svg, 'bf-digit').map((n) => n.children[0]);
  assert.ok(shown.includes('48'));
  assert.ok(shown.length < 30);
});

test('AK-24 rady porovnania sa líšia farbou, čiarou aj značkou a farba zostáva súboru', () => {
  const sets = ['p', 'q', 'r', 's'].map((id) => dataset(id, DATA.tests.first.digits.map((d) => d.count)));
  const { svg } = scene({ kind: 'compare', datasets: sets, testId: 'first' }, { width: 700, theme: base });
  const series = byClass(svg, 'bf-series');
  assert.equal(new Set(series.map((g) => g.children[0].attrs.stroke)).size, 4);
  assert.equal(new Set(series.map((g) => g.children[0].attrs['stroke-dasharray'])).size, 4);
  assert.equal(new Set(series.map((g) => `${g.children[1].tag} ${(g.children[1].attrs.points || '').split(' ').length}`)).size >= 3, true);
  assert.deepEqual(seriesSlots(sets), [0, 1, 2, 3]);
  assert.deepEqual(seriesSlots([sets[1], sets[3]]), [1, 3]);
  assert.deepEqual(seriesSlots([sets[3], dataset('nový', [1, 0, 0, 0, 0, 0, 0, 0, 0]), sets[1]]), [3, 0, 1]);
  assert.throws(() => seriesSlots([...sets, dataset('piaty', DATA.tests.first.digits.map((d) => d.count))]), RangeError);
});

test('test bez čísel nakreslí len očakávanie, bez NaN', () => {
  const empty = dataset('prázdny', new Array(90).fill(0), 'first2');
  for (const width of [343, 720]) {
    const one = scene(digits(empty, 'first2'), { width, theme: base });
    assertFinite(one.svg);
    assert.equal(byClass(one.svg, 'bf-bar-fill').length, 0);
    const two = scene({ kind: 'compare', datasets: [empty, PAIRS], testId: 'first2' }, { width, theme: base });
    assertFinite(two.svg);
    assert.equal(new Set(byClass(two.svg, 'bf-series').map((g) => g.attrs['data-slot'])).size, 1);
    assert.ok(texts(two.svg).some((t) => t.endsWith('(n = 0)')));
  }
});

test('krajné prípady: všetko jedna číslica, malá aj veľká šírka, daná výška', () => {
  const spike = dataset('x', [0, 0, 0, 0, 0, 0, 0, 0, 7]);
  const pairSpike = dataset('y', pairs.map((_, i) => (i === 89 ? 5000 : 0)), 'first2');
  for (const width of [200, 343, 720, 1600]) {
    for (const model of [digits(spike), digits(pairSpike, 'first2'), { kind: 'explain', shares: new Array(9).fill(1 / 9) }]) {
      const drawn = scene(model, { width, theme: base });
      assertFinite(drawn.svg);
      assertInside(drawn);
    }
  }
  assert.ok(Math.abs(scene(digits(DATA), { width: 600, height: 300, theme: base }).height - 300) <= 1);
});

test('dlhý názov sa skráti v strede a koniec zostane', () => {
  const long = dataset('d', DATA.tests.first.digits.map((d) => d.count), 'first', { name: `${'veľmi dlhý názov '.repeat(80)}(2)` });
  const drawn = scene(digits(long), { width: 343, title: true, theme: base });
  const [title] = byClass(drawn.svg, 'bf-title')[0].children;
  assert.match(title, /^veľmi.*….*\(2\)$/);
  assert.ok(title.length < 60);
  const compare = scene({ kind: 'compare', datasets: [long], testId: 'first' }, { width: 343, theme: base });
  assertInside(compare);
  const [text, full] = byClass(compare.svg, 'bf-legend')[0].children.filter((n) => ['text', 'title'].includes(n.tag)).map((n) => n.children.join(''));
  assert.match(text, /^veľmi.*….*\(2\) \(n = [\d\u00a0]+\)$/);
  assert.equal(full, long.name);
});

test('AK-3 AK-33 texty idú z prekladov a názov súboru zostane textom', () => {
  const evil = '<img src=x onerror=alert(1)>.csv';
  const d = dataset('e', DATA.tests.first.digits.map((x) => x.count), 'first', { name: evil });
  BF.setLang('en');
  const { svg } = scene(digits(d), { width: 720, title: true, theme: base });
  BF.setLang('sk');
  assert.ok(texts(svg).includes(evil));
  assert.ok(texts(svg).includes('First digit, n = 1,000'));
  assert.ok(texts(svg).includes('Share of numbers'));
  assert.equal(all(svg, (n) => n.tag === 'img').length, 0);
});

test('neznámy druh, test a hodnota témy sú chyba', () => {
  const opts = { width: 500, theme: base };
  assert.throws(() => scene({ kind: 'pie' }, opts), TypeError);
  assert.throws(() => scene({ kind: 'compare', datasets: [], testId: 'constructor' }, opts), TypeError);
  assert.throws(() => scene({ kind: 'explain', shares: [1] }, opts), TypeError);
  assert.throws(() => theme(null, { bar: 'zebra' }), TypeError);
  assert.throws(() => theme(null, { fontSize: 'veľké' }), TypeError);
  assert.equal(theme(null, { barWidth: '80%' }).barWidth, 0.8);
  assert.equal(theme(null, { fontSize: '14px' }).fontSize, 14);
  assert.equal(theme(null, { fontSize: 200 }).fontSize, 32);
  assert.equal(cssName('expectedMark'), '--bf-chart-expected-mark');
});

test('AK-27 AK-29 farby tmavého návrhu sú na bielom papieri čitateľné, vyhovujúce sa nemenia', () => {
  const lab = theme(null, { bg: '#161f25', ink: '#e3ecef', muted: '#93a6ae', grid: '#2a363d', observed: '#f2b441', expected: '#7fd1c0',
    flag: '#ff7a66', series: ['#f2b441', '#6fa8ff', '#ff8fc7', '#b7e36a'] });
  const paper = onBackground(lab, '#ffffff');
  assert.ok(contrast(paper.ink, '#ffffff') >= 12);
  assert.ok(contrast(paper.muted, '#ffffff') >= 4.5);
  for (const c of [paper.observed, paper.expected, paper.flag, ...paper.series]) assert.ok(contrast(c, '#ffffff') >= 3, c);
  assert.ok(contrast(paper.grid, '#ffffff') < 2);
  const same = onBackground(base, '#ffffff');
  for (const key of ['ink', 'muted', 'grid', 'observed', 'expected', 'flag', 'series']) assert.deepEqual(same[key], base[key], key);
});

test('predvolené farby majú na bielej dostatočný kontrast', () => {
  for (const key of ['ink', 'muted']) assert.ok(contrast(base[key], '#ffffff') >= 4.5, key);
  for (const c of [base.observed, base.expected, base.flag, ...base.series]) assert.ok(contrast(c, '#ffffff') >= 3, c);
});
