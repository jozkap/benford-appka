'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { load, ROOT } = require('../helpers/bf');

const BF = load();
const SETS = ['data/ukazky', 'src/navrhy/3-vyprava/ukazky'];
const readSet = (set) => JSON.parse(fs.readFileSync(path.join(ROOT, set, 'ukazky.json'), 'utf8'));
const records = readSet(SETS[0]);
const reference = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/reference/reference.json'), 'utf8')).datasets;
test.before(async () => {
  BF.loadSamples((await import('../../tools/build.mjs')).collectSamples());
});
test.afterEach(() => BF.setLang('sk'));

const file = (name, text) => new File([text], name);
const column = (n, f = (i) => 1.01 ** i * 7) => Array.from({ length: n }, (_, i) => f(i).toFixed(2)).join('\n');
const names = (s) => s.state.datasets.map((d) => d.name);

// Relácia, ktorá si pamätá každý stav a overuje, čo platí vždy.
function create() {
  const history = [];
  const s = BF.createSession({
    onChange(state) {
      assert.equal(state, s.state);
      const ids = state.datasets.map((d) => d.id);
      assert.ok(state.activeId === null ? ids.length === 0 : ids.includes(state.activeId));
      assert.ok(state.compareIds.length <= 4 && state.compareIds.every((id) => ids.includes(id)));
      assert.equal(new Set(names({ state })).size, ids.length);
      assert.ok(state.pendingIndex <= state.pendingTotal);
      if (state.rows) assert.equal(state.rows.datasetId, state.activeId);
      history.push(state);
    },
  });
  return { s, history };
}

test('začiatočný stav', () => {
  const { s } = create();
  assert.deepEqual(s.state, {
    lang: 'sk', busy: null, pending: [], pendingTotal: 0, pendingIndex: 0, datasets: [], activeId: null, testId: 'first',
    selectedDigit: null, rows: null, compareIds: [], notices: [], removed: null,
  });
  assert.throws(() => { s.state.testId = 'second'; }, TypeError);
});

test('súbor: čítanie, import, potvrdenie, stavy práce', async () => {
  const { s, history } = create();
  await s.addFiles([file('a.csv', `Suma\n${column(200)}`)]);
  assert.deepEqual([s.state.pending[0].name, s.state.pending[0].counts.used, s.state.busy], ['a.csv', 200, null]);
  assert.deepEqual([s.state.pendingIndex, s.state.pendingTotal], [1, 1]);
  await s.confirmPending();
  const [d] = s.state.datasets;
  assert.equal(s.state.activeId, d.id);
  assert.deepEqual(s.state.compareIds, [d.id]);
  assert.deepEqual([d.columnLabel, d.counts.used, s.state.pending.length, s.state.pendingTotal], ['Suma', 200, 0, 0]);
  assert.deepEqual([...new Set(history.map((x) => x.busy && `${x.busy.phase} ${x.busy.name}`))],
    ['reading a.csv', 'parsing a.csv', null, 'analyzing a.csv']);
  assert.ok(BF.verdictText(d).main);
});

for (const set of SETS) test(`každá ukážka sa vyhodnotí a sedí s referenciou: ${set}`, async (t) => {
  const { collectSamples } = await import('../../tools/build.mjs');
  BF.loadSamples(collectSamples(ROOT, set));
  t.after(() => BF.loadSamples(collectSamples()));
  const list = readSet(set);
  const { s } = create();
  for (const { id, sheet, column: wanted, name, generated } of list) {
    await s.addSample(id);
    const d = s.state.datasets.at(-1);
    assert.deepEqual(s.state.notices, [], id);
    assert.deepEqual([d.sampleId, d.name, s.state.activeId], [id, name.sk, d.id]);
    if (wanted !== null) assert.equal(d.columnLabel, wanted);
    if (sheet !== null) assert.equal(d.sheetName, sheet);
    assert.equal(typeof generated, 'boolean');
    const want = reference[id];
    assert.equal(d.counts.used, want.n, id);
    assert.equal(d.verdict.code, want.verdict.state, id);
    for (const testId of ['first', 'second', 'first2']) {
      assert.deepEqual(d.tests[testId].digits.map((x) => x.count), want.counts[testId], `${id} ${testId}`);
      assert.ok(Math.abs(d.tests[testId].mad.value - want.results[testId].mad) <= 1e-12);
      assert.ok(Math.abs(d.tests[testId].chi2.value - want.results[testId].chi2) <= 1e-9 * want.results[testId].chi2);
    }
  }
  // Opakovaný klik iba aktivuje.
  await s.addSample(list[0].id);
  assert.equal(s.state.datasets.length, list.length);
  assert.equal(s.state.activeId, s.state.datasets[0].id);
  await s.setLang('en');
  assert.deepEqual(names(s), list.map((r) => r.name.en));
});

test('ukážka s hárkom a stĺpcom z XLSX; chýbajúci stĺpec je chyba', async (t) => {
  const { collectSamples } = await import('../../tools/build.mjs');
  t.after(() => BF.loadSamples(collectSamples()));
  t.mock.method(console, 'error', () => {});
  const bytes = fs.readFileSync(path.join(ROOT, 'tests/fixtures/xlsx/libreoffice.xlsx'));
  const record = { file: 'x.xlsx', name: { sk: 'Účty', en: 'Bills' }, about: {}, source: '', generated: true };
  BF.loadSamples({
    records: [
      { ...record, id: 'dobra', sheet: 'Účty 2024', column: ' Podiel ' },
      { ...record, id: 'zla', sheet: 'Účty 2024', column: 'Nie je' },
      { ...record, id: 'zly-harok', sheet: 'Nie je', column: null },
    ],
    files: { 'x.xlsx': bytes.toString('base64') },
  });
  const { s } = create();
  await s.addSample('dobra');
  assert.deepEqual([s.state.datasets[0].columnLabel, s.state.datasets[0].sheetName], ['Podiel', 'Účty 2024']);
  for (const id of ['zla', 'zly-harok', 'neexistuje']) {
    await s.addSample(id);
    assert.equal(s.state.datasets.length, 1);
    assert.equal(s.state.notices.at(-1).code, 'internal', id);
  }
});

test('viac súborov naraz, jeden chybný, jeden zrušený', async () => {
  const { s, history } = create();
  await s.addFiles([file('a.csv', '1\n2\n3'), file('zly.xls', new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 1])), file('b.csv', '4\n5\n6'), file('c.csv', '7\n8\n9')]);
  assert.deepEqual(s.state.notices.map((n) => [n.code, n.params.name]), [['xls_unsupported', 'zly.xls']]);
  assert.match(BF.msg('error', s.state.notices[0]), /^zly\.xls: /);
  const where = () => `${s.state.pending[0]?.name} ${s.state.pendingIndex}/${s.state.pendingTotal}`;
  assert.equal(where(), 'a.csv 1/3');
  assert.ok(history.some((x) => x.pending.length === 1 && x.pendingTotal === 4), 'celkový počet je známy hneď');
  await s.confirmPending();
  assert.equal(where(), 'b.csv 2/3');
  await s.cancelPending();
  assert.equal(where(), 'c.csv 3/3');
  await s.confirmPending();
  assert.deepEqual(names(s), ['a.csv', 'c.csv']);
  assert.equal(s.state.notices.length, 1, 'počas dávky chyba ostáva');
  await s.dismissNotice(s.state.notices[0].id);
  assert.deepEqual(s.state.notices, []);
  await s.addText(' ');
  assert.equal(s.state.notices.length, 1);
  await s.addFiles([file('d.csv', '1')]);
  assert.equal(where(), 'd.csv 1/1');
  // Nový pokus starú chybu zmaže.
  assert.deepEqual(s.state.notices, []);
});

test('chyby vstupu nezmažú načítané dáta a rovnaká správa sa neopakuje', async () => {
  const { s } = create();
  await s.addText('1\n2\n3');
  await s.confirmPending();
  const first = s.state;
  await s.addText('  ');
  await s.addText('');
  assert.deepEqual(s.state.notices.map((n) => n.code), ['empty_paste']);
  await s.addFiles([]);
  assert.equal(s.state.notices.length, 1);
  await s.addFiles([
    { name: 'velky.csv', size: 50 * 1024 * 1024 + 1, arrayBuffer: () => assert.fail('nemá sa čítať') },
    { name: 'zmizol.csv', size: 5, arrayBuffer: () => Promise.reject(new Error('NotFoundError')) },
  ]);
  assert.deepEqual(s.state.notices.map((n) => [n.code, n.params.name]),
    [['file_too_large', 'velky.csv'], ['read_failed', 'zmizol.csv']]);
  assert.equal(s.state.datasets, first.datasets);
  assert.deepEqual([s.state.pendingTotal, s.state.busy], [0, null]);
});

test('odstránený dataset sa dá vrátiť na svoje miesto, kým nezačne nový pokus', async () => {
  const { s } = create();
  for (const name of ['a.csv', 'b.csv', 'c.csv']) { await s.addFiles([file(name, '12\n13\n290')]); await s.confirmPending(); }
  const before = s.state;
  const b = before.datasets[1];
  await s.setActive(b.id);
  await s.remove(b.id);
  assert.deepEqual([names(s), s.state.removed], [['a.csv', 'c.csv'], { id: b.id, name: 'b.csv' }]);
  await s.restore();
  assert.deepEqual([names(s), s.state.activeId, s.state.compareIds, s.state.removed], [['a.csv', 'b.csv', 'c.csv'], b.id, before.compareIds, null]);
  await s.selectDigit('first', 1);
  assert.equal(s.state.rows.total, 2, 'riadky sa stále dajú čítať');
  await s.reopen(b.id);
  await s.cancelPending();
  await s.remove(b.id);
  await s.addFiles([file('d.csv', '1')]);
  assert.equal(s.state.removed, null);
  await s.restore();
  assert.deepEqual(names(s), ['a.csv', 'c.csv']);
  await s.remove(s.state.datasets[0].id);
  await s.dismissRemoved();
  assert.equal(s.state.removed, null);
});

test('súbežné volania sa vykonajú v poradí volania', async () => {
  const { s } = create();
  const calls = [s.addSample(records[1].id), s.addText('Suma\n12,5\n13,5\n290'), s.confirmPending(), s.selectDigit('first', 1),
    s.addFiles([file('b.csv', '7\n8\n9')])];
  await calls[3];
  assert.deepEqual([s.state.rows.total, s.state.rows.items.map((i) => i.raw)], [2, ['12,5', '13,5']]);
  await Promise.all(calls);
  assert.deepEqual(names(s), [records[1].name.sk, 'Vložené čísla']);
  assert.equal(s.state.pending[0].name, 'b.csv');
});

test('dvojklik na potvrdenie nepotvrdí ďalší súbor', async () => {
  const { s } = create();
  await s.addFiles([file('a.csv', '1\n2'), file('b.csv', '3\n4')]);
  await Promise.all([s.confirmPending(), s.confirmPending(), s.updatePending({ header: true }), s.cancelPending()]);
  assert.deepEqual(names(s), ['a.csv']);
  assert.deepEqual([s.state.pending[0].name, s.state.pending[0].selection.header], ['b.csv', false]);
});

test('výber v importe; stĺpec bez čísel sa nepotvrdí', async (t) => {
  const { s } = create();
  await s.addFiles([file('a.csv', 'meno;x;y\nA;1;5\nB;2;6\nC;3;')]);
  assert.equal(s.state.pending[0].selection.column, 1);
  await s.updatePending({ column: 0 });
  assert.equal(s.state.pending[0].error.code, 'no_numbers');
  await s.confirmPending();
  assert.equal(s.state.datasets.length, 0);
  t.mock.method(console, 'error', () => {});
  await s.updatePending({ column: 77 });
  assert.equal(s.state.notices[0].code, 'internal');
  assert.equal(s.state.pending[0].selection.column, 0, 'výber zostal');
  await s.updatePending({ column: 2 });
  await s.confirmPending();
  assert.equal(s.state.datasets[0].columnLabel, 'y');
});

test('ďalší stĺpec z toho istého súboru, aj po odstránení prvého', async () => {
  const { s } = create();
  await s.addFiles([file('a.csv', 'x;y\n1;5\n2;6\n3;7')]);
  await s.confirmPending();
  const [first] = s.state.datasets;
  await s.addText('5');
  await s.reopen(first.id);
  await s.reopen(first.id);
  assert.deepEqual(s.state.pending.map((p) => p.name), ['a.csv', 'Vložené čísla'], 'ide na začiatok a len raz');
  assert.equal(s.state.pendingTotal, 2);
  await s.remove(first.id);
  await s.updatePending({ column: 1 });
  await s.confirmPending();
  assert.deepEqual([s.state.datasets[0].name, s.state.datasets[0].columnLabel], ['a.csv', 'y']);
  await s.selectDigit('first', 6);
  assert.deepEqual(s.state.rows.items, [{ row: 3, raw: '6', cells: ['2'] }]);
  await s.reopen(s.state.datasets[0].id);
  assert.equal(s.state.pending[0].selection.column, 1, 'import začne od stĺpca datasetu');
  await s.cancelPending();
  await s.selectDigit('first', 7);
  assert.equal(s.state.rows.total, 1, 'zrušený import nezobral dáta datasetu');
});

test('odstránenie: sused, posledný dataset, rovnaké názvy', async () => {
  const { s } = create();
  for (let i = 0; i < 3; i++) {
    await s.addFiles([file('a.csv', '1\n2\n3')]);
    await s.confirmPending();
  }
  assert.deepEqual(names(s), ['a.csv', 'a.csv (2)', 'a.csv (3)']);
  const [a, b, c] = s.state.datasets.map((d) => d.id);
  await s.setActive(b);
  await s.selectDigit('first', 1);
  await s.remove(a);
  assert.deepEqual([s.state.activeId, s.state.rows.total], [b, 1], 'iný dataset výber nezruší');
  await s.remove(b);
  assert.deepEqual([s.state.activeId, s.state.selectedDigit, s.state.rows], [c, null, null]);
  assert.deepEqual(names(s), ['a.csv (3)']);
  await s.addFiles([file('a.csv', '1\n2\n3')]);
  await s.confirmPending();
  assert.deepEqual(names(s), ['a.csv (3)', 'a.csv']);
  await s.remove(c);
  await s.remove(s.state.datasets[0].id);
  await s.remove('neexistuje');
  assert.deepEqual([s.state.datasets, s.state.activeId, s.state.compareIds], [[], null, []]);
});

test('porovnanie: piaty sa nepridá', async () => {
  const { s } = create();
  for (let i = 0; i < 5; i++) {
    await s.addText('1\n2\n3');
    await s.confirmPending();
  }
  const ids = s.state.datasets.map((d) => d.id);
  assert.deepEqual(s.state.compareIds, ids.slice(0, 4));
  assert.equal(await s.toggleCompare(ids[4]), false);
  assert.equal(await s.toggleCompare(ids[0]), true);
  assert.equal(await s.toggleCompare(ids[4]), true);
  assert.deepEqual(s.state.compareIds, ids.slice(1));
  await s.remove(ids[2]);
  assert.deepEqual(s.state.compareIds, [ids[1], ids[3], ids[4]]);
});

test('číslice a stránky riadkov: súčet sa rovná počtu v tabuľke', async () => {
  const { s } = create();
  await s.addFiles([file('a.csv', `n;suma\n${Array.from({ length: 700 }, (_, i) => `r${i};${(1.02 ** i).toFixed(2)}`).join('\n')}`)]);
  await s.confirmPending();
  const [d] = s.state.datasets;
  for (const testId of ['first', 'second', 'first2']) {
    for (const { digit, count } of d.tests[testId].digits) {
      await s.selectDigit(testId, digit);
      assert.equal(s.state.rows.total, count, `${testId} ${digit}`);
    }
  }
  await s.selectDigit('first', 1);
  const seen = new Set();
  for (let offset = 0; offset < s.state.rows.total; offset += 50) {
    await s.loadRows(offset);
    assert.equal(s.state.rows.offset, offset);
    for (const item of s.state.rows.items) {
      assert.match(item.raw, /^1/);
      seen.add(item.row);
    }
  }
  assert.equal(seen.size, d.tests.first.digits[0].count);
  await s.setTest('second');
  assert.deepEqual(s.state.selectedDigit, { testId: 'first', digit: 1 }, 'prepnutie testu výber nezruší');
  await s.selectDigit('first', null);
  assert.deepEqual([s.state.selectedDigit, s.state.rows], [null, null]);
});

test('nezmyselné argumenty sú chyba programátora', async () => {
  const { s } = create();
  await assert.rejects(s.setTest('tretia'), TypeError);
  await assert.rejects(s.selectDigit('first', 0), TypeError);
  await assert.rejects(s.selectDigit('first', '1'), TypeError);
  await assert.rejects(s.loadRows(-5), TypeError);
  await assert.rejects(s.setLang('de'), TypeError);
  await s.selectDigit('first', 1);
  await s.loadRows(0);
  await s.confirmPending();
  await s.cancelPending();
  await s.updatePending({ column: 1 });
  await s.setActive('nic');
  assert.deepEqual([s.state.selectedDigit, s.state.notices], [null, []]);
});

test('jazyk sa prepne hneď, bez straty dát a rozpracovaného importu', async () => {
  const { s } = create();
  for (let i = 0; i < 2; i++) {
    await s.addText('1\n2\n3');
    await s.confirmPending();
  }
  await s.selectDigit('first', 2);
  await s.addText('4,5\n5,5');
  const before = s.state;
  const reading = s.addFiles([file('a.csv', column(20000))]);
  const switched = s.setLang('en');
  assert.equal(s.state.lang, 'en', 'nečaká na čítanie súboru');
  await switched;
  assert.deepEqual(names(s), ['Pasted numbers', 'Pasted numbers (2)']);
  assert.equal(s.state.pending[0].name, 'Pasted numbers');
  assert.deepEqual(s.state.pending[0].selection, before.pending[0].selection);
  assert.equal(s.state.rows, before.rows);
  await reading;
  assert.deepEqual(s.state.pending.map((p) => p.name), ['Pasted numbers', 'a.csv']);
});

test('FileList sa skopíruje hneď pri volaní', async () => {
  const { s } = create();
  const live = [file('a.csv', '1\n2')];
  const added = s.addFiles(live);
  live.length = 0;                       // input.value = ''
  await added;
  assert.equal(s.state.pending.length, 1);
});

test('100 000 riadkov do 5 s', async (t) => {
  const { s } = create();
  const rows = Array.from({ length: 100000 }, (_, i) => `Firma ${i};${(Math.exp(((i * 7919) % 100000) / 9000)).toFixed(2).replace('.', ',')}`);
  await s.addFiles([file('velky.csv', `Názov;Suma\n${rows.join('\n')}`)]);
  const started = performance.now();
  await s.confirmPending();
  const ms = Math.round(performance.now() - started);
  t.diagnostic(`potvrdenie ${ms} ms`);
  assert.equal(s.state.datasets[0].counts.used, 100000);
  assert.ok(ms < 5000);
  await s.selectDigit('first', 1);
  assert.equal(s.state.rows.total, s.state.datasets[0].tests.first.digits[0].count);
});
