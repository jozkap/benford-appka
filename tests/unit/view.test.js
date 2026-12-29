'use strict';
// Spoločný obsah návrhov (BF.view). Prvky a udalosti overujú e2e testy na kontrolnej stránke.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');

const BF = load();
const { view } = BF;

function dataset(values, extra = {}) {
  const cells = values.map((v) => ({ t: v === '' ? '' : 's', v }));
  const { index, ...result } = BF.analyze(cells, { firstRow: 2, numberFormat: 'comma', delimiter: ';' });
  return { id: 'd1', name: 'a.csv', columnLabel: '', columnLetter: 'B', ...result, ...extra };
}
const powers = (n) => Array.from({ length: n }, (_, i) => String(2n ** BigInt(i + 1)));

test('názov stĺpca bez hlavičky a počty s kotvami', () => {
  const d = dataset(['15', 'x', '', '27']);
  assert.equal(view.columnName(d), 'Stĺpec B');
  assert.equal(view.columnName({ ...d, columnLabel: 'Suma' }), 'Suma');
  assert.deepEqual(view.counts(d).map((x) => [x.anchor, x.value, x.text]),
    [['count-total', 4, '4'], ['count-used', 2, '2'], ['count-excluded', 2, '2']]);
});

test('vyradené: príklady s riadkom, dlhá hodnota skrátená', () => {
  const list = view.excluded(dataset(['15', 'x'.repeat(200), '', '27']));
  assert.deepEqual(list.map((x) => [x.anchor, x.value]), [['excluded-empty', 1], ['excluded-text', 1]]);
  assert.deepEqual(list[0].examples, ['riadok 4'], 'prázdna bunka nemá hodnotu, ani dvojbodku');
  assert.equal(list[1].examples[0], `riadok 3: ${'x'.repeat(59)}…`);
});

test('nápadné číslice: málo čísel, žiadna, smer', () => {
  assert.deepEqual(view.flags(dataset(powers(20)), 'first'), { message: BF.t('flags.too_few', { min: 110 }), items: [] });
  assert.deepEqual(view.flags(dataset(powers(400)), 'first'), { message: BF.t('flags.none'), items: [] });
  const { message, items } = view.flags(dataset([...powers(200), ...Array(100).fill('90')]), 'first');
  assert.equal(message, BF.t('flags.intro'));
  assert.equal(items.find((x) => x.digit === 9).direction, 'viac, než sa čaká');
});

test('podrobnosti: všetky kotvy testu, pri n = 0 prázdna hodnota a pomlčka', () => {
  const anchors = (id) => view.stats(dataset(powers(200)), id).map((x) => x.anchor).filter(Boolean).sort();
  for (const id of ['first', 'second', 'first2']) {
    assert.deepEqual(anchors(id), ['chi2', 'df', 'level', 'mad', 'mad-chance', 'p', 'skipped', 'verdict'].map((x) => `${x}-${id}`).sort());
  }
  const empty = Object.fromEntries(view.stats(dataset(['5', '7']), 'second').map((x) => [x.key, x]));
  assert.deepEqual([empty.chi2.value, empty.chi2.text, empty.p.text, empty.level.code, empty.level.text], [null, '–', '–', null, '–']);
  assert.equal(empty.skipped.value, 2);
});

test('pásmo MAD je v podrobnostiach aj v porovnaní pri málo číslach s výhradou', () => {
  const level = (n, id) => view.stats(dataset(powers(n)), id).find((x) => x.key === 'level');
  for (const [n, id, few] of [[60, 'first', true], [200, 'first', false], [200, 'first2', true]]) {
    const { text, code } = level(n, id);
    const plain = BF.msg('mad', { code });
    assert.equal(text, few ? BF.t('mad.approx', { level: plain }) : plain, `${id}, n = ${n}`);
  }
});

test('druhý klik dvojkliku sa spozná, klávesnica a pomalšie kliky prejdú', () => {
  const click = (pointerType, detail, timeStamp) => view.isRepeat({ pointerType, detail, timeStamp });
  assert.deepEqual([click('mouse', 1, 1000), click('mouse', 2, 1100), click('mouse', 1, 1700)], [false, true, false]);
  assert.deepEqual([click('', 0, 2000), click('', 0, 2010)], [false, false]);
  assert.deepEqual([click('touch', 1, 3000), click('touch', 1, 3200), click('touch', 1, 3700)], [false, true, false]);
});

test('rozdielne n: až od dvojnásobku, počíta sa n zvoleného testu', () => {
  const sizes = (...n) => n.map((x) => ({ tests: { first: { n: x } } }));
  assert.equal(view.sizesDiffer(sizes(100, 199), 'first'), false);
  assert.equal(view.sizesDiffer(sizes(100, 150, 200), 'first'), true);
  assert.equal(view.sizesDiffer(sizes(0, 5), 'first'), true);
  assert.equal(view.sizesDiffer(sizes(0, 0), 'first'), false);
  assert.equal(view.sizesDiffer(sizes(100), 'first'), false);
  assert.equal(view.sizesDiffer([], 'first'), false);
});

test('next: kam má návrh používateľa priviesť', async (t) => {
  let prev;
  let steps = [];
  const s = BF.createSession({ onChange(state) { const to = view.next(prev, state); if (to) steps.push(to); prev = state; } });
  prev = s.state;
  const after = async (action) => { steps = []; await action(); return steps; };
  const file = (name, text) => new File([text], name);

  assert.deepEqual(await after(() => s.addFiles([file('a.txt', '11\n12'), file('b.txt', '21\n22')])), ['import']);
  assert.deepEqual(await after(() => s.updatePending({ header: true })), []);
  assert.deepEqual(await after(() => s.confirmPending()), ['import'], 'po potvrdení prvého ide na rad druhý');
  assert.deepEqual(await after(() => s.confirmPending()), ['result']);
  assert.deepEqual(await after(() => s.selectDigit('first', 2)), ['rows']);
  assert.deepEqual(await after(() => s.loadRows(0)), []);
  assert.deepEqual(await after(() => s.setLang('en')), []);
  t.after(() => BF.setLang('sk'));
  const [a, b] = s.state.datasets;
  assert.deepEqual(await after(() => s.setActive(a.id)), ['result']);
  assert.deepEqual(await after(() => s.reopen(a.id)), ['import']);
  assert.deepEqual(await after(() => s.cancelPending()), []);
  assert.deepEqual(await after(() => s.remove(a.id)), [], 'sused sa aktivuje, ale zoznam zostáva');
  assert.deepEqual(await after(() => s.remove(b.id)), ['empty']);
});

test('oznam mimo relácie, napríklad nevydarený export', async () => {
  const s = BF.createSession();
  await s.addNotice('internal');
  assert.deepEqual(s.state.notices.map((n) => [n.code, n.params]), [['internal', {}]]);
});
