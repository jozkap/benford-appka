'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { load, ROOT } = require('../helpers/bf');
const BF = load('i18n', 'format', 'dom');

// Uzavreté zoznamy kódov zo SPEC.md, časť 5.
const CODES = {
  verdict: ['too_few', 'consistent', 'small_deviation', 'inconclusive', 'deviation'],
  mad: ['close', 'acceptable', 'marginal', 'nonconforming'],
  reason: ['empty', 'text', 'zero', 'date', 'format_conflict', 'boolean', 'error', 'formula_no_value'],
  warning: ['narrow_range', 'sequential', 'same_length', 'years', 'leading_zeros', 'duplicates', 'price_endings',
    'mixed_signs', 'small_sample', 'low_expected', 'many_excluded', 'ambiguous_number_format', 'formulas_without_values'],
  error: ['empty_file', 'empty_paste', 'xls_unsupported', 'password_protected', 'type_unsupported', 'xlsx_corrupt',
    'file_too_large', 'sheet_too_large', 'no_numbers', 'no_numbers_file', 'no_numbers_sheet', 'read_failed',
    'browser_unsupported', 'internal'],
};
const PARAMS = { n: 5, tests: ['first2'] };
const MATH = fs.readFileSync(path.join(ROOT, 'docs/MATH.md'), 'utf8');
const NAVRHY = path.join(ROOT, 'src/navrhy');

function inLang(lang, fn) {
  BF.setLang(lang);
  try { return fn(); } finally { BF.setLang('sk'); }
}

function dataset(code, conflict, params) {
  return { verdict: { code, conflict, params: { n: 5000, min: 110, unsuitable: false, alsoIn: [], ...params } } };
}

test('SK a EN majú rovnaké kľúče, neprázdne texty a rovnaké parametre', () => {
  assert.deepEqual(BF.i18n.keys('sk'), BF.i18n.keys('en'));
  for (const key of BF.i18n.keys('sk')) {
    const [sk, en] = ['sk', 'en'].map((l) => BF.i18n.raw(l, key));
    assert.ok(sk && en, key);
    assert.equal(BF.i18n.slots(sk), BF.i18n.slots(en), key);
  }
});

test('medzi číslom a jednotkou nie je obyčajná medzera', () => {
  const loose = /[\d}] (?:%|€|[kM]B\b|cm\b)/;
  assert.match('30 %', loose);
  assert.match('asi {share} % čísel', loose);
  assert.doesNotMatch('30\u00a0%', loose);
  for (const lang of ['sk', 'en']) {
    assert.deepEqual(BF.i18n.keys(lang).filter((key) => loose.test(BF.i18n.raw(lang, key))), [], lang);
  }
  for (const id of fs.readdirSync(NAVRHY)) {
    assert.doesNotMatch(fs.readFileSync(path.join(NAVRHY, id, 'i18n.js'), 'utf8'), loose, id);
  }
});

test('nadpis riadkov povie, o ktorú číslicu ide', () => {
  const say = (testId, digit) => ['rows.title', 'table.showRows'].map((key) => BF.t(`${key}.${testId}`, { digit: String(digit) }));
  assert.deepEqual(say('first', 4), ['Riadky s prvou číslicou 4', 'Ukázať riadky s prvou číslicou 4']);
  assert.deepEqual(say('second', 0), ['Riadky s druhou číslicou 0', 'Ukázať riadky s druhou číslicou 0']);
  assert.deepEqual(say('first2', 48), ['Riadky s dvojicou 48', 'Ukázať riadky s dvojicou 48']);
  inLang('en', () => {
    assert.deepEqual([say('first', 4)[0], say('second', 0)[0], say('first2', 48)[0]],
      ['Rows with first digit 4', 'Rows with second digit 0', 'Rows starting with 48']);
  });
});

test('tvary po číslovke: slovenčina tri, angličtina dva', () => {
  for (const [lang, count] of [['sk', 3], ['en', 2]]) {
    for (const key of BF.i18n.keys(lang)) {
      const text = BF.i18n.raw(lang, key);
      for (const [, forms] of text.matchAll(/\{\w+\|([^{}]*)\}/g)) assert.equal(forms.split('|').length, count, key);
      assert.doesNotMatch(text.replace(/\{\w+(?:\|[^{}]*)?\}/g, ''), /[{}]/, `${key}: nesprávne zapísaný parameter`);
    }
  }
});

test('každý kód má text v oboch jazykoch', () => {
  for (const lang of ['sk', 'en']) {
    inLang(lang, () => {
      for (const [group, codes] of Object.entries(CODES)) {
        for (const code of codes) assert.ok(BF.msg(group, { code, params: PARAMS }).length > 3, `${group}.${code}`);
      }
      for (const code of CODES.verdict) assert.ok(BF.t(`verdictShort.${code}`));
      for (const code of CODES.verdict) assert.ok(BF.t(`verdictPlain.${code}`, { min: 110 }));
      for (const testId of ['first', 'second', 'first2']) assert.ok(BF.t(`formula.${testId}`));
    });
  }
});

// Riadky tabuliek „| `kód` | slovensky | English |“ z danej časti MATH.md.
function mathTable(heading) {
  const start = MATH.indexOf(`\n${heading}`);
  assert.ok(start > 0, heading);
  const section = MATH.slice(start + 1).split(/\n#{2,3} /)[0];
  return [...section.matchAll(/^\| `(\w+)` \| ([^|]+) \| ([^|]+) \|$/gm)]
    .map(([, code, sk, en]) => ({ code, sk: sk.replace('{testy}', '{tests}').trim(), en: en.trim() }));
}

test('interpretačné vety sú doslova z MATH.md', () => {
  for (const [heading, group, count] of [['### 3.4', 'reason', 8], ['### 7.2', 'verdict', 5], ['## 8.', 'warning', 11]]) {
    const rows = mathTable(heading).filter((r) => CODES[group].includes(r.code) && r.en !== 'áno' && r.en !== 'nie');
    assert.equal(rows.length, count, heading);
    for (const row of rows) {
      assert.equal(BF.i18n.raw('sk', `${group}.${row.code}`), row.sk);
      assert.equal(BF.i18n.raw('en', `${group}.${row.code}`), row.en);
    }
  }
  const text = MATH.replaceAll('{testy}', '{tests}');
  for (const key of ['verdictNote.always', 'verdictNote.unsuitable', 'verdictNote.local', 'verdictNote.conflict_large',
    'verdictNote.conflict_small', 'verdictNote.conflict', 'compare.size']) {
    for (const lang of ['sk', 'en']) assert.ok(text.includes(BF.i18n.raw(lang, key)), `${key} ${lang}`);
  }
});

test('zakázané formulácie sú len v stálej vete', () => {
  const banned = /podvod|podozriv|falšov|zmanipul|vinn|fraud|suspicious|manipulat|fake|guilty|p = 0(?![.,])/i;
  for (const lang of ['sk', 'en']) {
    const found = BF.i18n.keys(lang).filter((key) => banned.test(BF.i18n.raw(lang, key)));
    assert.deepEqual(found, ['verdictNote.always']);
  }
});

test('slovenské tvary po číslovkách', () => {
  const expected = { 0: 'čísel', 1: 'číslo', 2: 'čísla', 4: 'čísla', 5: 'čísel', 21: 'čísel', 22: 'čísel', 101: 'čísel' };
  for (const [n, word] of Object.entries(expected)) assert.equal(BF.t('count.numbers', { n: Number(n) }), `${n} ${word}`);
  assert.equal(BF.t('count.numbers', { n: 1500 }), '1\u00a0500 čísel');
  // Druhý pád: po „z“ je iný tvar už od dvojky.
  assert.match(BF.t('import.count', { used: 1, total: 1 }), /z 1 hodnoty$/);
  assert.match(BF.t('import.count', { used: 1, total: 3 }), /z 3 hodnôt$/);
  inLang('en', () => {
    assert.equal(BF.t('count.numbers', { n: 1 }), '1 number');
    assert.equal(BF.t('count.numbers', { n: 2 }), '2 numbers');
    assert.equal(BF.t('count.numbers', { n: 0 }), '0 numbers');
  });
});

test('pásmo MAD má pri málo číslach výhradu z MATH.md, pri n = 0 je pomlčka', () => {
  const text = (verdict, level) => BF.madText({ verdict, mad: { level } });
  assert.equal(text('too_few', 'nonconforming'), 'nezhoda (orientačne, málo dát)');
  assert.equal(text('deviation', 'nonconforming'), 'nezhoda');
  assert.equal(text('too_few', null), '–');
  inLang('en', () => assert.equal(text('too_few', 'close'), `${BF.msg('mad', { code: 'close' })} (approximate, too few data)`));
  for (const lang of ['sk', 'en']) assert.ok(MATH.includes(`„${BF.i18n.raw(lang, 'mad.approx')}“`), lang);
});

test('parameter sa vloží ako obyčajný text', () => {
  const name = '<img src=x onerror=alert(1)> $& {n} {name}';
  assert.equal(BF.t('status.done', { name, verdict: 'Záver' }), `Vyhodnotené: ${name}. Záver.`);
});

test('chýbajúci kľúč, parameter, kód či skupina je v testoch chyba', () => {
  assert.throws(() => BF.t('nic.take'), /Chýba preklad/);
  assert.throws(() => BF.t('constructor'), /Chýba preklad/);
  assert.throws(() => BF.t('rows.total'), /chýba parameter n/);
  assert.throws(() => BF.msg('error', { code: 'nic' }), /Chýba preklad/);
  assert.throws(() => BF.msg('nic', { code: 'empty' }), /Neznáma skupina/);
  assert.equal(BF.msg('mad', { code: null }), '–');
});

test('v stránke chýbajúci kľúč appku nezhodí', (t) => {
  const log = t.mock.method(console, 'error', () => {});
  globalThis.document = {};
  t.after(() => { delete globalThis.document; });
  assert.equal(BF.t('nic.take'), 'nic.take');
  assert.equal(log.mock.callCount(), 1);
});

test('správa o chybe povie, ktorého súboru sa týka', () => {
  assert.equal(BF.msg('error', { code: 'empty_file', params: { name: 'a.csv' } }), 'a.csv: Súbor je prázdny. Vyberte iný.');
  assert.equal(BF.msg('error', { code: 'empty_file' }), 'Súbor je prázdny. Vyberte iný.');
});

test('záver jedného testu má správny podmet a minimum', () => {
  const say = (testId, code, n = 40) => BF.msg('verdict', { code, params: { testId, n } });
  assert.match(say('first', 'deviation'), /^Prvé číslice sa od/);
  assert.match(say('second', 'deviation'), /^Druhé číslice sa od/);
  assert.match(say('first2', 'consistent'), /^Prvé dve číslice sú v súlade/);
  assert.match(say('second', 'too_few'), /Použiteľné čísla: 40, potrebné minimum: 59\.$/);
  assert.match(say('first2', 'too_few', 0), /Použiteľné čísla: 0, potrebné minimum: 1\u00a0146\.$/);
});

test('verdictText skladá vety podľa MATH.md, časť 7', () => {
  const sk = (key) => BF.i18n.raw('sk', key);
  const always = sk('verdictNote.always');
  assert.deepEqual(BF.verdictText(dataset('consistent', false)),
    { before: [], main: sk('verdict.consistent'), after: [always] });
  assert.deepEqual(BF.verdictText(dataset('too_few', false, { n: 3 })), {
    before: [], main: 'Na spoľahlivé vyhodnotenie je málo čísel. Použiteľné čísla: 3, potrebné minimum: 110.', after: [] });
  assert.deepEqual(BF.verdictText(dataset('deviation', false, { unsuitable: true })),
    { before: [sk('verdictNote.unsuitable')], main: sk('verdict.deviation'), after: [always] });
  assert.deepEqual(BF.verdictText(dataset('small_deviation', true, { n: 3150, alsoIn: ['second', 'first2'] })).after, [
    sk('verdictNote.conflict'),
    'Doplnkové testy ukazujú odchýlku: druhá číslica, prvé dve číslice. Pozrite si v nich číslice s najväčším rozdielom.', always]);
});

test('ukážka faktury: veta o nepodstatnom rozdiele nezľahčí lokálnu odchýlku', () => {
  const { verdict } = JSON.parse(fs.readFileSync(path.join(ROOT, 'tests/reference/reference.json'), 'utf8')).datasets.faktury;
  const params = { n: 3150, alsoIn: verdict.extraDeviationIn, unsuitable: verdict.suitabilityWarning };
  assert.ok(params.alsoIn.length > 0);
  for (const lang of ['sk', 'en']) {
    inLang(lang, () => {
      const { after } = BF.verdictText(dataset(verdict.state, verdict.conflict, params));
      assert.equal(after[0], BF.i18n.raw(lang, 'verdictNote.conflict'));
      assert.ok(!after.includes(BF.i18n.raw(lang, 'verdictNote.conflict_large')));
    });
  }
});

test('záver druhej číslice a prvých dvoch sa líši len podmetom z MATH.md', () => {
  const subjects = mathTable('### 7.2').filter((r) => ['second', 'first2'].includes(r.code));
  assert.equal(subjects.length, 2);
  for (const { code: testId, ...subject } of subjects) {
    for (const [lang, first] of [['sk', 'Prvé číslice'], ['en', 'The first digits']]) {
      for (const code of ['consistent', 'small_deviation', 'deviation']) {
        assert.equal(BF.i18n.raw(lang, `verdict.${code}.${testId}`),
          BF.i18n.raw(lang, `verdict.${code}`).replace(first, subject[lang]));
      }
    }
  }
});

test('veta o spore testov sa riadi hranicou n = 1000', () => {
  for (const [code, n, key] of [['small_deviation', 1000, 'conflict_large'], ['small_deviation', 999, 'conflict'],
    ['inconclusive', 999, 'conflict_small'], ['inconclusive', 1000, 'conflict']]) {
    assert.equal(BF.verdictText(dataset(code, true, { n })).after[0], BF.i18n.raw('sk', `verdictNote.${key}`));
  }
  assert.equal(BF.verdictText(dataset('small_deviation', false)).after.length, 1);
});

test('jazyk: neznámy sa odmietne, bez úložiska platí slovenčina, uložená voľba sa obnoví', () => {
  assert.equal(BF.getLang(), 'sk');
  assert.throws(() => BF.setLang('de'), /Neznámy jazyk/);
  const code = ['ns', 'i18n'].map((f) => fs.readFileSync(path.join(ROOT, `src/core/${f}.js`), 'utf8')).join('\n;\n');
  const start = (localStorage) => {
    const context = vm.createContext({});
    if (localStorage) Object.defineProperty(context, 'localStorage', localStorage);
    vm.runInContext(code, context);
    return context.BF;
  };
  const saved = {};
  const storage = { value: { getItem: (k) => saved[k] ?? null, setItem: (k, v) => { saved[k] = v; } } };
  start(storage).setLang('en');
  assert.deepEqual(saved, { 'benford.lang': 'en' });
  assert.equal(start(storage).getLang(), 'en');
  saved['benford.lang'] = 'xx';
  assert.equal(start(storage).getLang(), 'sk');
  const blocked = start({ get() { throw new Error('SecurityError'); } });
  assert.equal(blocked.getLang(), 'sk');
  blocked.setLang('en');
  assert.equal(blocked.getLang(), 'en');
});

test('addMessages prijme len úplné texty s predponou ui.', () => {
  BF.addMessages({ sk: { 'ui.pokus': 'Ahoj {name}' }, en: { 'ui.pokus': 'Hello {name}' } });
  assert.equal(BF.t('ui.pokus', { name: 'X' }), 'Ahoj X');
  assert.throws(() => BF.addMessages({ sk: { pokus: 'a' }, en: { pokus: 'b' } }), /predponu ui/);
  assert.throws(() => BF.addMessages({ sk: { 'ui.a': 'a' }, en: {} }), /oboch jazykoch/);
  assert.throws(() => BF.addMessages({ sk: { 'ui.a': '{n}' }, en: { 'ui.a': 'a' } }), /rôzne parametre/);
});

test('texty každého návrhu sú úplné a použité kľúče existujú', () => {
  const core = new Set(BF.i18n.keys('sk'));
  const ids = fs.readdirSync(NAVRHY).filter((d) => fs.existsSync(path.join(NAVRHY, d, 'i18n.js')));
  assert.equal(ids.length, 5);
  for (const id of [...ids, '../../tests/kontrolna']) {
    const read = (f) => fs.readFileSync(path.join(NAVRHY, id, f), 'utf8');
    const own = new Set();
    const context = vm.createContext({ BF: { addMessages(m) { BF.addMessages(m); Object.keys(m.sk).forEach((k) => own.add(k)); } } });
    vm.runInContext(read('i18n.js'), context, { filename: `${id}/i18n.js` });
    const html = read('index.html');
    const used = [
      ...[...read('app.js').matchAll(/\bBF\.t\(\s*(['"])([^'"]+)\1\s*[,)]/g)].map((m) => m[2]),
      ...[...html.matchAll(/\bdata-i18n="([^"]+)"/g)].map((m) => m[1]),
      ...[...html.matchAll(/\bdata-i18n-attr="([^"]+)"/g)].flatMap((m) => m[1].split(';').filter((s) => s.trim())
        .map((s) => s.slice(s.indexOf(':') + 1).trim())),
    ];
    assert.deepEqual(used.filter((k) => !core.has(k) && !own.has(k)), [], `${id}: neznáme kľúče`);
  }
});

// Najmenší náhradný dokument: stačí na to, čo BF.el naozaj volá. V prehliadači ho overujú e2e testy (AK-33).
function fakeDocument() {
  const make = (name) => ({
    nodeType: 1, name, attrs: {}, children: [], listeners: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    appendChild(c) { this.children.push(c); },
    addEventListener(k, f) { this.listeners[k] = f; },
  });
  return { createElement: make, createElementNS: (ns, name) => make(name), createTextNode: (text) => ({ nodeType: 3, text }) };
}

test('BF.el vkladá obsah len ako text a odmietne spustiteľné atribúty', (t) => {
  globalThis.document = fakeDocument();
  t.after(() => { delete globalThis.document; });
  const evil = '<img src=x onerror=alert(1)>';
  const click = () => {};
  const node = BF.el('button', { title: evil, onclick: click, disabled: false, hidden: true, 'aria-expanded': false, 'data-value': null },
    evil, null, false, [0, ['a']]);
  assert.deepEqual(node.attrs, { title: evil, hidden: '', 'aria-expanded': 'false' });
  assert.deepEqual(node.children.map((c) => [c.nodeType, c.text]), [[3, evil], [3, '0'], [3, 'a']]);
  assert.equal(node.listeners.click, click);
  assert.throws(() => BF.el('script', null, 'x'), /nie je povolený/);
  assert.throws(() => BF.el('svg:script', null, 'x'), /nie je povolený/);
  assert.throws(() => BF.el('b', { onclick: 'alert(1)' }), /musí byť funkcia/);
  assert.throws(() => BF.el('iframe', {}), /nie je povolený/);
  assert.throws(() => BF.el('div', { srcdoc: evil }), /srcdoc/);
  for (const href of ['javascript:alert(1)', ' JaVa\nScript:alert(1)', 'data:text/html,x', 'vbscript:x']) {
    assert.throws(() => BF.el('a', { href }), /nepovolená adresa/, href);
  }
  for (const href of ['#cast', 'navrhy/1-rukopis.html', 'https://example.org/a:b', 'blob:null/1', '?a=b:c']) {
    assert.equal(BF.el('a', { href }).attrs.href, href);
  }
});
