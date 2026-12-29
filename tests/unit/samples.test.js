'use strict';
// Ukážky z data/ukazky/. Testy nepoznajú konkrétne id, aby sa dali ukážky vymeniť bez zmeny kódu.
// Že jadro nájde uvedený hárok a stĺpec a výsledok sedí s referenciou, overuje session.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { load, ROOT } = require('../helpers/bf');

// Spoločné ukážky a vlastné ukážky Výpravy.
const SETS = ['data/ukazky', 'src/navrhy/3-vyprava/ukazky'];
const REFERENCE_DIR = path.join(ROOT, 'tests/reference');
const HELP = 'pozri docs/UKAZKY.md';
const KEYS = ['id', 'file', 'sheet', 'column', 'name', 'short', 'about', 'source', 'generated'];
// Začiatok popisu hovorí, čo sú to za dáta.
const ORIGINS = [
  { sk: 'Skutočné dáta: ', en: 'Real data: ', generated: false },
  { sk: 'Matematická postupnosť: ', en: 'Mathematical sequence: ', generated: true },
  { sk: 'Simulované dáta: ', en: 'Simulated data: ', generated: true },
];

const reference = JSON.parse(fs.readFileSync(path.join(REFERENCE_DIR, 'reference.json'), 'utf8'));
const isText = (v) => typeof v === 'string' && v.trim() === v && v !== '';

/** Zoznam chýb jedného záznamu; prázdny, ak je v poriadku. */
function problems(r) {
  const out = [];
  const need = (ok, what) => { if (!ok) out.push(what); };
  need(JSON.stringify(Object.keys(r).filter((k) => k !== 'start').sort()) === JSON.stringify([...KEYS].sort()), `má mať práve polia ${KEYS.join(', ')}`);
  need(/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(r.id), 'id: len malé písmená bez diakritiky, číslice a spojovník');
  need(/\.(?:csv|txt|xlsx|xlsm)$/i.test(r.file), 'file: podporované sú csv, txt, xlsx a xlsm');
  need(r.sheet === null || (isText(r.sheet) && /\.xls[xm]$/i.test(r.file)), 'sheet: názov hárka, pri csv a txt null');
  need(r.column === null || isText(r.column), 'column: názov stĺpca, alebo null, ak súbor nemá hlavičku');
  for (const key of ['name', 'short', 'about']) {
    for (const lang of ['sk', 'en']) need(isText(r[key]?.[lang]), `${key}.${lang}: chýba text`);
  }
  for (const lang of ['sk', 'en']) need(String(r.short?.[lang]).split(/\s+/).length <= 8, `short.${lang}: najviac 8 slov`);
  need(isText(r.source), 'source: chýba zdroj');
  need(typeof r.generated === 'boolean', 'generated: má byť true alebo false bez úvodzoviek');
  need(!Object.hasOwn(r, 'start') || r.start === true, 'start: nepovinné, iná hodnota než true tam nepatrí');
  const origin = ORIGINS.find((o) => String(r.about?.sk).startsWith(o.sk));
  need(origin, `about.sk: má začínať jedným z: ${ORIGINS.map((o) => o.sk.trim()).join(' ')}`);
  if (origin) {
    need(String(r.about.en).startsWith(origin.en), `about.en: má začínať „${origin.en.trim()}“`);
    need(r.generated === origin.generated, `generated: pri „${origin.sk.trim()}“ má byť ${origin.generated}`);
  }
  if (r.generated === false) need(/licen[cs]|\bCC0\b|\bCC BY\b/i.test(r.source), 'source: pri skutočných dátach uveď aj licenciu');
  return out;
}

for (const set of SETS) {
  const DIR = path.join(ROOT, set);
  const records = JSON.parse(fs.readFileSync(path.join(DIR, 'ukazky.json'), 'utf8'));

  test(`${set}: záznamy v ukazky.json sú úplné a priznávajú pôvod`, () => {
    assert.ok(records.length > 0, 'ukazky.json je prázdny');
    assert.equal(new Set(records.map((r) => r.id)).size, records.length, 'id sa opakuje');
    assert.deepEqual(records.flatMap((r) => problems(r).map((p) => `${r.id}: ${p}`)), [], HELP);
  });

  test(`${set}: v priečinku sú práve súbory, ktoré niektorý záznam používa`, () => {
    // Zabudnutý súbor by v repozitári zostal verejný; chýbajúci by zhodil build.
    const used = new Set(records.map((r) => r.file));
    assert.deepEqual(fs.readdirSync(DIR).sort(), [...used, 'ukazky.json'].sort(), HELP);
    for (const file of used) assert.ok(fs.statSync(path.join(DIR, file)).size > 0, `${file} je prázdny`);
  });

  test(`${set}: každá ukážka má referenčné hodnoty podľa id`, () => {
    const missing = records.map((r) => r.id).filter((id) => !Object.hasOwn(reference.datasets, id));
    assert.deepEqual(missing, [], `chýbajú v tests/reference/reference.json, ${HELP}`);
  });

  test(`${set}: súbor prevzatý z tests/reference/datasets je jeho presná kópia`, () => {
    for (const { file } of records) {
      const original = path.join(REFERENCE_DIR, 'datasets', file);
      if (!fs.existsSync(original)) continue; // napr. autorov Excel
      assert.ok(fs.readFileSync(path.join(DIR, file)).equals(fs.readFileSync(original)), file);
    }
  });

  test(`${set}: BF.samples a BF.sampleFile vrátia to, čo je v data/ukazky`, async () => {
    const { collectSamples } = await import('../../tools/build.mjs');
    const BF = load('samples');
    const list = BF.samples;
    assert.deepEqual(list, []);
    BF.loadSamples(collectSamples(ROOT, set));
    assert.equal(BF.samples, list, 'odkaz na pole sa nesmie zmeniť');
    assert.deepEqual(list, records.map(({ id, name, short, about, source, generated, start = false }) => ({ id, name, short, about, source, generated, start })));
    assert.ok(list.filter((x) => x.start).length <= 1, 'na začiatok sa odporúča najviac jedna ukážka');
    for (const { id, file, sheet, column } of records) {
      const got = BF.sampleFile(id);
      assert.deepEqual({ ...got, bytes: null }, { file, bytes: null, sheet, column });
      assert.ok(got.bytes instanceof Uint8Array);
      assert.ok(fs.readFileSync(path.join(DIR, file)).equals(got.bytes), id);
      assert.notEqual(BF.sampleFile(id).bytes.buffer, got.bytes.buffer);
    }
    assert.throws(() => BF.sampleFile('neexistuje'), (e) => e instanceof BF.Err && e.code === 'internal');
    BF.loadSamples({ records: [], files: {} });
    assert.deepEqual(list, []);
  });
}

test('kontrola záznamu chyby naozaj nájde', () => {
  const good = {
    id: 'a-1', file: 'a.xlsx', sheet: 'Hárok1', column: 'Suma', name: { sk: 'A', en: 'A' }, short: { sk: 'a', en: 'a' },
    about: { sk: 'Skutočné dáta: a', en: 'Real data: a' }, source: 'X, CC BY 4.0', generated: false,
  };
  assert.deepEqual(problems(good), []);
  const bad = {
    id: { id: 'Veľké id' }, súbor: { file: 'a.xls' }, 'hárok pri csv': { file: 'a.csv' }, stĺpec: { column: '' },
    angličtina: { name: { sk: 'A' } }, 'dlhý riadok': { short: { sk: 'jeden dva tri štyri päť šesť sedem osem deväť', en: 'a' } }, zdroj: { source: ' ' }, licencia: { source: 'Internet' },
    'generated ako text': { generated: 'false' }, 'pole navyše': { x: 1 },
    'pôvod chýba': { about: { sk: 'Čísla', en: 'Numbers' } },
    'pôvod sa líši v EN': { about: { sk: 'Skutočné dáta: a', en: 'Simulated data: a' } },
    'simulované vydávané za skutočné': { about: { sk: 'Simulované dáta: a', en: 'Simulated data: a' } },
  };
  for (const [name, change] of Object.entries(bad)) assert.notDeepEqual(problems({ ...good, ...change }), [], name);
});

test('v prehliadači sa ukážky načítajú samy z bloku #bf-samples', () => {
  const block = { records: [{ id: 'x', file: 'x.csv', sheet: null, column: null, name: {}, about: {}, source: 's', generated: true }], files: { 'x.csv': 'AP8=' } };
  const context = vm.createContext({
    atob, document: { getElementById: (id) => (id === 'bf-samples' ? { textContent: JSON.stringify(block) } : null) },
  });
  for (const name of ['ns', 'samples']) vm.runInContext(fs.readFileSync(path.join(ROOT, `src/core/${name}.js`), 'utf8'), context);
  assert.equal(context.BF.samples[0].id, 'x');
  assert.deepEqual([...context.BF.sampleFile('x').bytes], [0, 255]);
});
