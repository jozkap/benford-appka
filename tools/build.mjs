// Zloží samostatné HTML návrhov zo src/ do navrhy/. Bez závislostí, výstup je deterministický.
//
//   node tools/build.mjs                    všetkých päť návrhov
//   node tools/build.mjs --only=4-spis      jeden návrh
//   node tools/build.mjs --check            nič nezapíše, skončí chybou pri rozdiele (dá sa spojiť s --only)
//   node tools/build.mjs --kontrolna        tests/kontrolna/ -> build/kontrolna.html
//
// Šablóna index.html má každú z týchto značiek práve raz a v tomto poradí:
//   <!-- build:csp -->  <!-- build:css -->  <!-- build:js -->
// Licencie z fonts/ (LICENSE*, OFL*) sa vložia ako komentár do HTML; bez nich sa písmo nesmie šíriť ďalej.
// Súbory v style.css, napr. url(fonts/pismo.woff2), sa hľadajú v priečinku návrhu a vložia ako data:.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

export const DESIGNS = ['1-rukopis', '2-laboratorium', '3-vyprava', '4-spis', '5-porovnavac'];
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SLOTS = ['csp', 'css', 'js'];
const MIME = {
  '.woff2': 'font/woff2',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
};

export class BuildError extends Error {}

const targetOf = (id) => ({ src: `src/navrhy/${id}`, out: `navrhy/${id}.html` });
const KONTROLNA = { src: 'tests/kontrolna', out: 'build/kontrolna.html' };

function readBytes(root, file) {
  try {
    return readFileSync(path.join(root, file));
  } catch (e) {
    if (e.code === 'ENOENT') throw new BuildError(`Chýba súbor ${file}`);
    throw e;
  }
}

// Prehliadač pri čítaní HTML mení CRLF na LF, hash v CSP preto počítame z LF.
const readText = (root, file) =>
  readBytes(root, file).toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').trimEnd();

function readJson(root, file) {
  const text = readText(root, file);
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new BuildError(`${file}: neplatný JSON (${e.message})`);
  }
}

function checkSyntax(code, filename) {
  try {
    new vm.Script(code, { filename });
  } catch (e) {
    throw new BuildError(`${filename}: chyba syntaxe JS\n${String(e.stack).split('\n').slice(0, 5).join('\n')}`);
  }
}

function readScript(root, file) {
  const code = readText(root, file);
  if (/<\/script/i.test(code)) throw new BuildError(`${file}: obsahuje </script, predčasne by ukončil skript`);
  if (code.includes('<!--')) throw new BuildError(`${file}: obsahuje <!--, HTML by skript prečítalo inak`);
  if (/\burl\(\s*\\?['"]?\s*(?:https?:)?\/\//i.test(code) ||
      /\bsrc\b['"]?\s*[:=,]\s*['"`]\s*(?:https?:)?\/\//i.test(code)) {
    throw new BuildError(`${file}: načítava obsah zo siete (src alebo url())`);
  }
  checkSyntax(code, file);
  return code;
}

function readStyle(root, dir) {
  const file = `${dir}/style.css`;
  const css = readText(root, file);
  if (/<\/style/i.test(css)) throw new BuildError(`${file}: obsahuje </style, predčasne by ukončil štýl`);
  const token = /\/\*[\s\S]*?\*\/|@import\b|url\(\s*(?:"([^"]*)"|'([^']*)'|([^'")\s]*))\s*\)/gi;
  return css.replace(token, (whole, dq, sq, bare) => {
    if (whole.startsWith('/*')) return whole;
    if (/^@import/i.test(whole)) throw new BuildError(`${file}: @import nie je povolený, HTML má byť samostatné`);
    const url = dq ?? sq ?? bare;
    if (/^(?:data:|#)/i.test(url)) return whole;
    if (/^(?:[a-z][a-z0-9+.-]*:|\/)/i.test(url)) throw new BuildError(`${file}: nepovolená adresa ${url}`);
    const asset = path.posix.join(dir, url);
    if (!asset.startsWith(`${dir}/`)) throw new BuildError(`${file}: ${url} je mimo priečinka návrhu`);
    const mime = MIME[path.posix.extname(asset).toLowerCase()];
    if (!mime) throw new BuildError(`${file}: nepodporovaný typ súboru ${url}`);
    return `url("data:${mime};base64,${readBytes(root, asset).toString('base64')}")`;
  });
}

/** Znenie licencií písiem ako HTML komentáre. OFL 1.1, bod 2: musia byť pri každej kópii písma. */
function readLicences(root, dir) {
  const fonts = `${dir}/fonts`;
  if (!existsSync(path.join(root, fonts))) return '';
  const names = readdirSync(path.join(root, fonts)).sort();
  const licences = names.filter((name) => /^(?:LICEN[CS]E|OFL)/i.test(name));
  if (!licences.length && names.some((name) => MIME[path.posix.extname(name).toLowerCase()]?.startsWith('font/'))) {
    throw new BuildError(`${fonts}: chýba licencia písma (súbor LICENSE* alebo OFL*)`);
  }
  // Dvojica pomlčiek by komentár mohla ukončiť; v licencii je to len čiara medzi odsekmi.
  return licences.map((name) => `<!--\nLicencia písma, ${name}\n\n${
    readText(root, `${fonts}/${name}`).replace(/-{2,}/g, (line) => '='.repeat(line.length))}\n-->\n`).join('');
}

function readTemplate(root, dir) {
  const file = `${dir}/index.html`;
  const html = readText(root, file);
  const found = [...html.matchAll(/<!--\s*build:([\w-]*)\s*-->/g)].map((m) => m[1]);
  if (found.join() !== SLOTS.join()) {
    throw new BuildError(`${file}: značky build: majú byť ${SLOTS.join(', ')} (každá raz), sú: ${found.join(', ') || 'žiadne'}`);
  }
  const markup = html.replace(/<!--[\s\S]*?-->/g, '');
  if (/<script\b/i.test(markup)) throw new BuildError(`${file}: skript patrí do app.js, v šablóne by ho CSP zablokovala`);
  if (/\burl\(\s*(?:['"]|&quot;)?\s*(?:https?:)?\/\//i.test(markup)) throw new BuildError(`${file}: url() načítava obsah zo siete`);
  for (const [, tag, attrs] of markup.matchAll(/<([a-z][^\s>/]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
    for (const [, name, dq, sq, bare] of attrs.matchAll(/([^\s"'=/]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+))/g)) {
      const attr = name.toLowerCase();
      const value = (dq ?? sq ?? bare).trim();
      if (/^on/.test(attr)) throw new BuildError(`${file}: <${tag} ${attr}> nie je povolené, použi addEventListener`);
      if (attr === 'href' && /^(?:a|area)$/i.test(tag)) continue; // odkaz sa nenačítava za behu
      const loads = ['src', 'srcset', 'poster', 'href', 'xlink:href'].includes(attr) || (attr === 'data' && /^object$/i.test(tag));
      if (loads && !/^(?:data:|#)/i.test(value)) {
        throw new BuildError(`${file}: <${tag} ${attr}="${value}"> načítava cudzí súbor, HTML má byť samostatné`);
      }
    }
  }
  return html;
}

/** Spoločné ukážky sú v data/ukazky/. Návrh s vlastným priečinkom ukazky/ má namiesto nich svoje. */
export const samplesDir = (root, src) => (existsSync(path.join(root, src, 'ukazky/ukazky.json')) ? `${src}/ukazky` : 'data/ukazky');

/** Obsah bloku #bf-samples: {records, files}. Súbor použitý viackrát je v files raz. */
export function collectSamples(root = ROOT, dir = 'data/ukazky') {
  const list = `${dir}/ukazky.json`;
  const records = readJson(root, list);
  if (!Array.isArray(records)) throw new BuildError(`${list}: má byť pole záznamov`);
  const files = {};
  const ids = new Set();
  records.forEach((record, i) => {
    const { id, file } = record ?? {};
    if (typeof id !== 'string' || !id) throw new BuildError(`${list}: záznam ${i + 1} nemá id`);
    if (ids.has(id)) throw new BuildError(`${list}: id ${id} je dvakrát`);
    ids.add(id);
    if (typeof file !== 'string' || !file || /[\\/]/.test(file)) {
      throw new BuildError(`${list}: ${id} má mať vo file názov súboru z ${dir}/`);
    }
    files[file] ??= readBytes(root, `${dir}/${file}`).toString('base64');
  });
  return { records, files };
}

const sha256 = (code) => `'sha256-${createHash('sha256').update(code, 'utf8').digest('base64')}'`;

/** Zloží jednu stránku a vráti jej HTML; nič nezapisuje. */
export function compose(root, { src, out }) {
  const template = readTemplate(root, src);
  const css = readStyle(root, src);
  const list = readJson(root, 'src/core/files.json');
  // Bodkočiarka medzi súbormi: bez nej by sa „})()“ a „(function“ spojili do jedného volania.
  const bundle = (files) => files.map((f) => readScript(root, f)).join('\n;\n');
  const core = (names) => bundle(names.map((n) => `src/core/${n}.js`));
  const scripts = [
    ['bf-core', core(list.worker)],
    ['bf-ui', core(list.ui)],
    ['bf-navrh', bundle([`${src}/i18n.js`, `${src}/app.js`])],
  ];
  // Súbory zdieľajú globálny priestor; spolu sa odhalí to isté const/let vo dvoch z nich.
  checkSyntax(scripts.map(([, code]) => code).join('\n;\n'), `${out} (skripty spolu)`);

  const tags = scripts.map(([id, code]) => [id, `\n${code}\n`]);
  const samples = JSON.stringify(collectSamples(root, samplesDir(root, src))).replace(/</g, '\\u003c');
  const csp = [
    "default-src 'none'",
    `script-src ${tags.map(([, code]) => sha256(code)).join(' ')}`,
    "style-src 'unsafe-inline'", 'img-src data: blob:', 'font-src data:', 'worker-src blob:',
    "base-uri 'none'", "form-action 'none'",
  ].join('; ');
  const js = tags.map(([id, code]) => `<script id="${id}">${code}</script>`);
  js.splice(1, 0, `<script type="application/json" id="bf-samples">${samples}</script>`);
  const parts = {
    csp: `<!-- Vygeneroval tools/build.mjs. Neupravovať, zdroj je ${src}/ a src/core/. -->\n` +
      `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    css: `${readLicences(root, src)}<style>\n${css}\n</style>`,
    js: js.join('\n'),
  };
  // Náhrada funkciou: $& a podobné v kóde ostanú nedotknuté a vložený obsah sa už neprehľadáva.
  return template.replace(/<!--\s*build:([\w-]*)\s*-->/g, (_, slot) => parts[slot]) + '\n';
}

function parseArgs(argv) {
  const opts = { check: false, targets: DESIGNS.map(targetOf) };
  let only = null;
  let kontrolna = false;
  for (const arg of argv) {
    if (arg === '--check') opts.check = true;
    else if (arg === '--kontrolna') kontrolna = true;
    else if (arg.startsWith('--only=')) only = arg.slice('--only='.length);
    else throw new BuildError(`Neznámy prepínač ${arg}. Povolené: --only=<id>, --check, --kontrolna`);
  }
  if (only !== null && kontrolna) throw new BuildError('--only a --kontrolna sa nedajú spojiť');
  if (only !== null) {
    if (!DESIGNS.includes(only)) throw new BuildError(`Neznámy návrh „${only}“. Povolené: ${DESIGNS.join(', ')}`);
    opts.targets = [targetOf(only)];
  }
  if (kontrolna) opts.targets = [KONTROLNA];
  return opts;
}

/** Spustí build; vráti kód ukončenia. */
export function run(argv, { root = ROOT, log = console.log, error = console.error } = {}) {
  try {
    const { check, targets } = parseArgs(argv);
    // Najprv zložiť všetko, až potom zapisovať: chyba nenechá polovičný výsledok.
    const pages = targets.map((t) => ({ out: t.out, html: compose(root, t) }));
    if (check) {
      const stale = pages.filter(({ out, html }) => {
        try {
          return !readFileSync(path.join(root, out)).equals(Buffer.from(html));
        } catch (e) {
          if (e.code === 'ENOENT') return true;
          throw e;
        }
      });
      if (stale.length) throw new BuildError(`Nezodpovedá zdrojom: ${stale.map((p) => p.out).join(', ')}. Spusti npm run build.`);
      log(`V poriadku: ${pages.map((p) => p.out).join(', ')}`);
      return 0;
    }
    for (const { out, html } of pages) {
      mkdirSync(path.dirname(path.join(root, out)), { recursive: true });
      writeFileSync(path.join(root, out), html);
      log(`${out}  ${(Buffer.byteLength(html) / 1024).toFixed(1)} kB`);
    }
    return 0;
  } catch (e) {
    if (!(e instanceof BuildError)) throw e;
    error(`Build zlyhal: ${e.message}`);
    return 1;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = run(process.argv.slice(2));
}
