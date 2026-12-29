'use strict';
// Build sa skúša na malom projekte v dočasnom priečinku, takže rozrobené zdroje iných úloh tieto testy
// nezhodia. Zhodu commitnutých HTML so zdrojmi stráži npm run check.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { load, ROOT } = require('../helpers/bf');

const TEMPLATE = '<!DOCTYPE html>\n<html lang="sk"><head><meta charset="utf-8">\n<!-- build:csp -->\n<!-- build:css -->\n' +
  '</head><body><h1>T</h1>\n<!-- build:js -->\n</body></html>\n';

let build;
test.before(async () => { build = await import('../../tools/build.mjs'); });

/** Vytvorí projekt, prepíše v ňom súbory (null = zmazať) a vráti pomocníkov. */
function project(t, overrides = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-build-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const files = {
    'src/core/files.json': '{"worker":["ns"],"ui":["dom"]}',
    'src/core/ns.js': '(function () { globalThis.BF = {}; })();',
    'src/core/dom.js': '(function () { BF.el = 1; })();',
    'data/ukazky/ukazky.json': '[]',
  };
  for (const dir of [...build.DESIGNS.map((id) => `src/navrhy/${id}`), 'tests/kontrolna']) {
    Object.assign(files, {
      [`${dir}/index.html`]: TEMPLATE, [`${dir}/style.css`]: 'body { margin: 0 }',
      [`${dir}/i18n.js`]: '', [`${dir}/app.js`]: `BF.dir = '${dir}';`,
    });
  }
  const write = (name, content) => {
    const full = path.join(root, name);
    if (content === null) return fs.rmSync(full);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  };
  for (const [name, content] of Object.entries({ ...files, ...overrides })) if (content !== null) write(name, content);
  const run = (...argv) => {
    const out = [];
    const code = build.run(argv, { root, log: (m) => out.push(m), error: (m) => out.push(m) });
    return { code, out: out.join('\n') };
  };
  const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
  return { root, write, run, read, exists: (name) => fs.existsSync(path.join(root, name)) };
}

const S = 'src/navrhy/4-spis';
const PAGE = 'navrhy/4-spis.html';

function failsWith(t, overrides, pattern) {
  const p = project(t, overrides);
  const r = p.run('--only=4-spis');
  assert.equal(r.code, 1);
  assert.match(r.out, pattern);
  assert.equal(p.exists(PAGE), false, 'pri chybe sa nesmie nič zapísať');
}

test('zloží všetkých päť návrhov a dvakrát rovnako', (t) => {
  const p = project(t);
  assert.equal(p.run().code, 0);
  assert.equal(build.DESIGNS.length, 5);
  const first = build.DESIGNS.map((id) => p.read(`navrhy/${id}.html`));
  assert.equal(p.run().code, 0);
  assert.deepEqual(build.DESIGNS.map((id) => p.read(`navrhy/${id}.html`)), first);
  assert.equal(p.exists('build/kontrolna.html'), false);
});

test('skripty sú v poradí jadro, ukážky, UI, návrh a majú správny hash v CSP', (t) => {
  const p = project(t);
  p.run('--only=4-spis');
  const html = p.read(PAGE);
  const scripts = [...html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)];
  assert.deepEqual(scripts.map((m) => m[1].match(/id="([^"]+)"/)[1]), ['bf-core', 'bf-samples', 'bf-ui', 'bf-navrh']);
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const hashes = scripts.filter((m) => !m[1].includes('application/json'))
    .map((m) => `'sha256-${createHash('sha256').update(m[2]).digest('base64')}'`);
  assert.equal(csp, `default-src 'none'; script-src ${hashes.join(' ')}; style-src 'unsafe-inline'; img-src data: blob:; ` +
    "font-src data:; worker-src blob:; base-uri 'none'; form-action 'none'");
  assert.ok(html.indexOf('Content-Security-Policy') < html.indexOf('<style'));
});

test('$& a značky build: v kóde ostanú nezmenené', (t) => {
  const code = "const a = 'x'.replace(/x/g, '$& $1 $` $$'); // build:js";
  const p = project(t, { [`${S}/app.js`]: code });
  assert.equal(p.run('--only=4-spis').code, 0);
  assert.ok(p.read(PAGE).includes(code));
});

test('súbory bez bodkočiarky na konci sa nespoja do jedného volania', (t) => {
  const p = project(t, {
    [`${S}/i18n.js`]: '(function () { globalThis.prvy = 1; })() // koniec',
    [`${S}/app.js`]: '(function () { globalThis.druhy = 1; })()',
  });
  assert.equal(p.run('--only=4-spis').code, 0);
  const code = p.read(PAGE).match(/<script id="bf-navrh">([\s\S]*?)<\/script>/)[1];
  const context = {};
  require('node:vm').runInNewContext(code, context);
  assert.deepEqual([context.prvy, context.druhy], [1, 1]);
});

test('CRLF a BOM v zdrojoch nezmenia výsledok', (t) => {
  const app = 'BF.a = 1;\nBF.b = 2;\n';
  const a = project(t, { [`${S}/app.js`]: app });
  const b = project(t, { [`${S}/app.js`]: `\uFEFF${app.replace(/\n/g, '\r\n')}` });
  a.run('--only=4-spis');
  b.run('--only=4-spis');
  assert.equal(b.read(PAGE), a.read(PAGE));
});

test('font zo style.css sa vloží ako data:, komentár a data: ostanú', (t) => {
  const font = Buffer.from([0, 1, 2, 250]);
  const p = project(t, {
    [`${S}/fonts/a.woff2`]: font,
    [`${S}/fonts/LICENSE`]: 'OFL',
    [`${S}/style.css`]: "/* OFL https://example.org url(x) */ @font-face { src: url('fonts/a.woff2') format('woff2') } " +
      'a { background: url("data:image/svg+xml,(%23)") }',
  });
  assert.equal(p.run('--only=4-spis').code, 0);
  const html = p.read(PAGE);
  assert.ok(html.includes(`url("data:font/woff2;base64,${font.toString('base64')}") format('woff2')`));
  assert.ok(html.includes('/* OFL https://example.org url(x) */'));
  assert.ok(html.includes('url("data:image/svg+xml,(%23)")'));
});

test('licencie písiem sú v HTML ako komentár, ktorý pomlčky v texte neukončia', (t) => {
  const p = project(t, {
    [`${S}/fonts/a.woff2`]: 'x',
    [`${S}/fonts/OFL-B.txt`]: 'Copyright B\n-----------\nPERMISSION --> <b>x</b> --!> koniec -',
    [`${S}/fonts/LICENSE`]: 'Copyright A\r\nSIL OFL 1.1',
  });
  assert.equal(p.run('--only=4-spis').code, 0);
  const html = p.read(PAGE);
  assert.ok(html.includes('<!--\nLicencia písma, LICENSE\n\nCopyright A\nSIL OFL 1.1\n-->'));
  assert.ok(html.includes('Copyright B\n===========\nPERMISSION ==> <b>x</b> ==!> koniec -\n-->\n<style>'));
  assert.doesNotMatch(html.replace(/<!--[\s\S]*?-->/g, ''), /Copyright|PERMISSION|koniec/);
});

test('písmo bez licencie build zastaví', (t) => {
  failsWith(t, { [`${S}/fonts/a.woff2`]: 'x' }, /chýba licencia písma/);
});

test('každý návrh s písmom má vo výsledku celé znenie licencie', () => {
  for (const id of build.DESIGNS) {
    const fonts = path.join(ROOT, 'src/navrhy', id, 'fonts');
    if (!fs.existsSync(fonts)) continue;
    const html = build.compose(ROOT, { src: `src/navrhy/${id}`, out: `navrhy/${id}.html` });
    for (const name of fs.readdirSync(fonts).filter((x) => !x.endsWith('.woff2'))) {
      const lines = fs.readFileSync(path.join(fonts, name), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter((x) => x.trim() && !x.includes('--'));
      assert.ok(lines.length > 20, name);
      for (const line of lines) assert.ok(html.includes(line.trimEnd()), `${id}, ${name}: ${line}`);
    }
  }
});

test('ukážky: súbor sa vloží raz a text nemôže ukončiť skript', (t) => {
  const records = [
    { id: 'a', file: 'x.csv', name: { sk: '</script><b>' } },
    { id: 'b', file: 'x.csv', name: { sk: 'B' } },
  ];
  const p = project(t, { 'data/ukazky/ukazky.json': JSON.stringify(records), 'data/ukazky/x.csv': 'č;1\r\n' });
  assert.equal(p.run('--only=4-spis').code, 0);
  const json = p.read(PAGE).match(/id="bf-samples">([\s\S]*?)<\/script>/)[1];
  const expected = { records, files: { 'x.csv': Buffer.from('č;1\r\n').toString('base64') } };
  assert.deepEqual(JSON.parse(json), expected);
  assert.deepEqual(build.collectSamples(p.root), expected);
});

test('--check nič neprepíše a pri rozdiele skončí chybou', (t) => {
  const p = project(t);
  assert.equal(p.run('--check').code, 1);
  assert.equal(p.exists(PAGE), false);
  p.run();
  assert.equal(p.run('--check').code, 0);
  const before = p.read(PAGE);
  p.write(`${S}/app.js`, 'BF.zmena = 1;');
  const r = p.run('--check');
  assert.equal(r.code, 1);
  assert.match(r.out, /4-spis/);
  assert.doesNotMatch(r.out, /1-rukopis/);
  assert.equal(p.read(PAGE), before);
  assert.equal(p.run('--check', '--only=1-rukopis').code, 0);
});

test('--only zapíše len jeden návrh, --kontrolna len kontrolnú stránku', (t) => {
  const p = project(t);
  assert.equal(p.run('--only=4-spis').code, 0);
  assert.deepEqual(fs.readdirSync(path.join(p.root, 'navrhy')), ['4-spis.html']);
  assert.equal(p.run('--kontrolna').code, 0);
  assert.deepEqual(fs.readdirSync(path.join(p.root, 'navrhy')), ['4-spis.html']);
  assert.ok(p.read('build/kontrolna.html').includes("BF.dir = 'tests/kontrolna'"));
});

test('nesprávne prepínače skončia chybou', (t) => {
  const p = project(t);
  for (const argv of [['--only=9-nic'], ['--only='], ['--chek'], ['--only=4-spis', '--kontrolna']]) {
    assert.equal(p.run(...argv).code, 1, argv.join(' '));
  }
});

for (const [name, overrides, pattern] of [
  ['neplatná syntax JS', { [`${S}/app.js`]: 'const a = „text“;' }, /4-spis\/app\.js: chyba syntaxe/],
  ['to isté const v dvoch súboroch', { [`${S}/i18n.js`]: 'const a = 1;', 'src/core/dom.js': 'const a = 2;' }, /skripty spolu/],
  ['</script v kóde', { [`${S}/app.js`]: "const a = '</SCRIPT>';" }, /<\/script/],
  ['<!-- v kóde', { [`${S}/app.js`]: "const a = '<!--';" }, /<!--/],
  ['</style v CSS', { [`${S}/style.css`]: "a::after { content: '</style>' }" }, /<\/style/],
  ['chýbajúci skript návrhu', { [`${S}/app.js`]: null }, /Chýba súbor src\/navrhy\/4-spis\/app\.js/],
  ['chýbajúci súbor jadra', { 'src/core/dom.js': null }, /Chýba súbor src\/core\/dom\.js/],
  ['chýbajúci font', { [`${S}/style.css`]: 'a { src: url(fonts/x.woff2) }' }, /Chýba súbor .*fonts\/x\.woff2/],
  ['font mimo priečinka', { [`${S}/style.css`]: 'a { src: url(../1-rukopis/x.woff2) }' }, /mimo priečinka/],
  ['url() zo siete v CSS', { [`${S}/style.css`]: 'a { src: url( "https://example.org/x.woff2" ) }' }, /nepovolená adresa/],
  ['url() zo siete bez protokolu', { [`${S}/style.css`]: 'a { src: url(//example.org/x.woff2) }' }, /nepovolená adresa/],
  ['@import v CSS', { [`${S}/style.css`]: '@import "x.css";' }, /@import/],
  ['src zo siete v JS', { [`${S}/app.js`]: "img.src = 'http://example.org/x.png';" }, /zo siete/],
  ['src zo siete v šablóne', { [`${S}/index.html`]: TEMPLATE.replace('<h1>', '<img src="https://example.org/x.png"><h1>') }, /<img src/],
  ['href na štýl v šablóne', { [`${S}/index.html`]: TEMPLATE.replace('<h1>', '<link rel="stylesheet" href="x.css"><h1>') }, /<link href/],
  ['skript v šablóne', { [`${S}/index.html`]: TEMPLATE.replace('<h1>', '<script>1</script><h1>') }, /app\.js/],
  ['onclick v šablóne', { [`${S}/index.html`]: TEMPLATE.replace('<h1>', '<h1 onclick="x()">') }, /onclick/],
  ['chýbajúca značka', { [`${S}/index.html`]: TEMPLATE.replace('<!-- build:css -->', '') }, /značky build:/],
  ['dvojitá značka', { [`${S}/index.html`]: TEMPLATE.replace('<h1>', '<!-- build:js --><h1>') }, /značky build:/],
  ['chýbajúci súbor ukážky', { 'data/ukazky/ukazky.json': '[{"id":"a","file":"x.csv"}]' }, /Chýba súbor data\/ukazky\/x\.csv/],
  ['ukážka mimo priečinka', { 'data/ukazky/ukazky.json': '[{"id":"a","file":"../x.csv"}]' }, /názov súboru/],
  ['dvakrát to isté id ukážky', { 'data/ukazky/ukazky.json': '[{"id":"a","file":"x"},{"id":"a","file":"x"}]', 'data/ukazky/x': '1' }, /dvakrát/],
  ['neplatný JSON', { 'data/ukazky/ukazky.json': '[' }, /neplatný JSON/],
]) {
  test(`build zlyhá: ${name}`, (t) => failsWith(t, overrides, pattern));
}

test('bežný odkaz <a href> a menný priestor SVG sú povolené', (t) => {
  const p = project(t, {
    [`${S}/index.html`]: TEMPLATE.replace('<h1>', '<a href="https://example.org">zdroj</a><h1>'),
    [`${S}/app.js`]: "const NS = 'http://www.w3.org/2000/svg';",
  });
  assert.equal(p.run('--only=4-spis').code, 0);
});

test('príkaz vráti kód ukončenia 1 pri chybe', () => {
  const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/build.mjs'), '--only=9-nic'], { encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Neznámy návrh/);
});

test('files.json má presne súbory zo src/core a celé jadro sa načíta v Node', () => {
  const list = require(path.join(ROOT, 'src/core/files.json'));
  const onDisk = fs.readdirSync(path.join(ROOT, 'src/core')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3));
  assert.deepEqual([...list.worker, ...list.ui].sort(), onDisk.sort());
  const BF = load();
  const e = new BF.Err('empty_file', { name: 'a.csv' });
  assert.ok(e instanceof Error);
  assert.deepEqual([e.code, e.params], ['empty_file', { name: 'a.csv' }]);
  assert.throws(() => load('neexistuje'), /neexistuje/);
});

test('návrh s vlastným priečinkom ukazky/ nemá spoločné ukážky', async () => {
  const { samplesDir } = await import('../../tools/build.mjs');
  const root = path.resolve(__dirname, '../..');
  assert.equal(samplesDir(root, 'src/navrhy/3-vyprava'), 'src/navrhy/3-vyprava/ukazky');
  assert.equal(samplesDir(root, 'src/navrhy/4-spis'), 'data/ukazky');
});
