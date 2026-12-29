// Spoločný pomocník e2e testov. Pozná iba kotvy a pravidlá z docs/SPEC.md, časť 7, nie konkrétny návrh.
//
//   const { test, expect, t, msg, fmt } = require('./helpers');
//   test('AK-x …', async ({ app }) => {
//     await app.open();
//     await app.add(file('a.csv', '…'));             // nahrať, potvrdiť, počkať na výsledok
//     await expect(await app.show('chi2-second')).toHaveText(…);
//   });
//
// app.show(kotva) sa ku kotve dostane tak, ako to predpisuje SPEC: klik na nav-* jej oblasti, potom ovládač
// s data-reveals, voľba testu a rozbalenie podrobností. Kliká vždy skutočnou myšou, takže prekrytý
// alebo neaktívny ovládač test zhodí.
// Každý test beží offline a na konci overí, že v konzole nie je chyba a nič nešlo na sieť.
'use strict';
const base = require('playwright/test');
const { load } = require('../helpers/bf');

const { expect } = base;
// Texty a formát berieme z jadra v Node: overujú ich unit testy a stránka ich nemôže ovplyvniť.
const BF = load('numbers', 'stats', 'i18n', 'format');
const { t, msg, fmt } = BF;

const TESTS = ['first', 'second', 'first2'];
const DIGITS = {
  first: BF.stats.TESTS.first.labels, second: BF.stats.TESTS.second.labels, first2: BF.stats.TESTS.first2.labels,
};
const DETAIL = /^(?:chi2|df|p|mad|mad-chance|level|verdict|skipped)-(first2|first|second)$/;
// Graf prvej číslice je v základnom pohľade a na voľbu testu nečaká.
const PER_TEST = /^(?!(?:chart|bar)-first(?:-|$))(?:chart|digits|digit|bar)-(first2|first|second)(?:-\d+)?$/;
const AREAS = [
  ['data', /^(?:intro-card$|samples-|about-|file-input|drop-zone|paste-|sample-|import-|dataset-|sort-)/],
  ['compare', /^compare-/],
  ['explain', /^explain-/],
  ['result', /^(?:verdict|result-|main-warning$|another-file$|count-|excluded-|warning-|flags$|test-|chart-|digits-|digit-|bar-|details-|chi2-|df-|p-|mad-|level-|skipped-|rows-|export-)/],
];
const areaOf = (name) => (AREAS.find(([, pattern]) => pattern.test(name)) || [null])[0];

// Ako dlho sa čaká, či krok kotvu zobrazil, kým sa skúsi ďalší. Konečné čakanie má plný limit.
const STEP = 700;

class App {
  constructor(page, metadata) {
    this.page = page;
    this.url = metadata.url;
    this.id = metadata.id;
    this.mobile = metadata.viewport === 'mobil';
  }

  // Kotva; dieťa datasetu sa píše get('dataset-2', 'dataset-remove').
  get(name, child) {
    const found = this.page.getByTestId(name);
    return child ? found.getByTestId(child) : found;
  }

  async open(url = this.url) {
    BF.setLang('sk');
    await this.page.goto(url);
    await expect(this.get('app')).toBeVisible();
  }

  async lang(code) {
    await this.get(`lang-${code}`).click();
    BF.setLang(code);
    await expect(this.page.locator('html')).toHaveAttribute('lang', code);
  }

  async appears(locator) {
    return locator.first().waitFor({ state: 'visible', timeout: STEP }).then(() => true, () => false);
  }

  // Klik na viditeľný ovládač, ktorý v data-reveals sľubuje túto kotvu; „rows-*“ platí pre všetky s predponou.
  async clickOpener(name) {
    const controls = this.page.locator('[data-reveals]');
    for (let i = 0; i < await controls.count(); i++) {
      const control = controls.nth(i);
      const tokens = (await control.getAttribute('data-reveals') || '').split(/\s+/);
      const matches = tokens.some((x) => x === name || (x.endsWith('*') && name.startsWith(x.slice(0, -1))));
      if (matches && await control.isVisible()) {
        await control.click();
        return true;
      }
    }
    return false;
  }

  // Dostane sa ku kotve a vráti jej locator. Dva prechody: voľba testu môže byť na inej obrazovke než jeho hodnoty.
  async show(name) {
    const target = this.get(name);
    if (await target.first().isVisible()) return target;
    const area = areaOf(name);
    const detail = DETAIL.exec(name);
    const perTest = PER_TEST.exec(name);
    const steps = [
      async () => area && this.get(`nav-${area}`).click(),
      async () => this.clickOpener(name),
      async () => (detail || name === 'details-panel') && this.openDetails(),
      async () => (detail || perTest) && (await this.show(`test-${(detail || perTest)[1]}`)).click(),
    ];
    for (let pass = 0; pass < 2; pass++) {
      for (const step of steps) {
        if (await step() !== false && await this.appears(target)) return target;
      }
    }
    await expect(target.first(),
      `kotva ${name} sa nedá zobraziť cez nav-${area}, data-reveals ani voľbu testu (SPEC, časť 7)`).toBeVisible();
    return target;
  }

  async openDetails() {
    const toggle = await this.show('details-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  }

  // V Spise je details-toggle záložka: zatvára ju návrat na Zhrnutie, nie druhý klik.
  async closeDetails() {
    const summary = this.get('tab-summary');
    await (await summary.count() ? summary : this.get('details-toggle')).click();
    await expect(this.get('details-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expect(this.get('details-panel').filter({ visible: true })).toHaveCount(0);
  }

  async selectTest(id) {
    await (await this.show(`test-${id}`)).click();
    await this.show(`digits-${id}`);
  }

  // Nahrá súbory a vráti import-panel; ten sa musí ukázať bez ďalšieho kliknutia.
  async upload(...files) {
    await this.show('drop-zone');
    await this.get('file-input').setInputFiles(files);
  }

  async import(...files) {
    await this.upload(...files);
    await expect(this.get('import-panel')).toBeVisible();
    await expect(this.get('import-name')).toContainText(files[0].name);
  }

  async paste(text) {
    await (await this.show('paste-input')).fill(text);
    await (await this.show('paste-submit')).click();
  }

  async confirm(name) {
    await (await this.show('import-confirm')).click();
    await this.done(name);
  }

  // Koniec vyhodnotenia ohlási status; name je názov datasetu.
  async done(name) {
    await expect(this.get('status')).toContainText(t('status.done', { name, verdict: '' }).split(name)[0] + name, { timeout: 15000 });
  }

  async add(file, name = file.name) {
    await this.import(file);
    await this.confirm(name);
  }

  // Id prvej ukážky; Výprava má iné ukážky než ostatné návrhy.
  firstSample() {
    return this.page.evaluate(() => BF.samples[0].id);
  }

  async sample(id) {
    await (await this.show(`sample-${id}`)).click();
  }

  // Hodnota data-value; prázdny alebo chýbajúci atribút je NaN, aby sa nezamenil s nulou.
  async value(name) {
    const raw = await (await this.show(name)).getAttribute('data-value');
    return raw === null || raw.trim() === '' ? NaN : Number(raw);
  }

  async expectValue(name, expected, tolerance = 0) {
    await this.show(name);
    await expect.poll(async () => {
      const got = await this.value(name);
      return Math.abs(got - expected) <= tolerance ? 'sedí' : `${name}: ${got}, má byť ${expected} ± ${tolerance}`;
    }).toBe('sedí');
  }

  // Klik na číslicu musí riadky ukázať sám, bez ďalšieho kroku. Panel smie byť otvorený skôr, než sa riadky
  // načítajú; dovtedy rows-total nemá data-value.
  async openRows(anchor) {
    await (await this.show(anchor)).click();
    await expect(this.get('rows-panel')).toBeVisible();
    await expect(this.get('rows-total')).toHaveAttribute('data-value', /^\d+$/);
  }

  // Riadky aktuálnej stránky: [{row, text}]
  async rows() {
    return this.get('rows-item').evaluateAll((nodes) => nodes.map((n) => ({
      row: Number(n.dataset.row), text: n.textContent.replace(/\s+/g, ' '),
    })));
  }

  // Riadok tabuľky, v ktorom je tlačidlo číslice.
  async digitRow(test, digit) {
    await this.show(`digits-${test}`);
    return this.get(`digits-${test}`).locator('tr').filter({ has: this.get(`digit-${test}-${digit}`) });
  }

  async download(anchor) {
    const button = await this.show(anchor);
    const [download] = await Promise.all([this.page.waitForEvent('download'), button.click()]);
    const chunks = [];
    for await (const chunk of await download.createReadStream()) chunks.push(chunk);
    return { name: download.suggestedFilename(), bytes: Buffer.concat(chunks) };
  }

  async expectEmptyState() {
    for (const name of ['drop-zone', 'paste-input', 'paste-submit']) await this.show(name);
    for (const name of ['verdict', 'result-one', 'count-used', 'main-warning', 'details-panel', 'flags', 'rows-panel', ...TESTS.map((x) => `chart-${x}`),
      ...TESTS.map((x) => `digits-${x}`), 'dataset-1']) {
      await expect(this.get(name).filter({ visible: true }), `${name} bez dát`).toHaveCount(0);
    }
  }

  // Kotvy, ktoré sú v DOM viackrát, hoci smú byť raz.
  async duplicates() {
    return this.page.evaluate(() => {
      const many = /^(?:notice|notice-dismiss|rows-item|dataset-(?:select|reopen|remove))$/;
      const count = {};
      for (const n of document.querySelectorAll('[data-testid]')) count[n.dataset.testid] = (count[n.dataset.testid] || 0) + 1;
      return Object.keys(count).filter((k) => count[k] > 1 && !many.test(k));
    });
  }
}

const test = base.test.extend({
  app: [async ({ page, context }, use, testInfo) => {
    const problems = [];
    const watch = (p) => {
      p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) problems.push(m.text()); });
      p.on('pageerror', (e) => problems.push(String(e)));
      p.on('request', (r) => { if (!/^(?:file|blob|data|about):/.test(r.url())) problems.push(`požiadavka ${r.url()}`); });
    };
    watch(page);
    await context.setOffline(true);
    await use(new App(page, testInfo.project.metadata));
    expect(problems, 'chyby v konzole a sieťové požiadavky').toEqual([]);
  }, { auto: true }],
});

// Pustenie súborov myšou. Vráti, či stránka zrušila predvolené správanie; bez toho by prehliadač súbor otvoril.
async function drop(target, files) {
  return target.evaluate((node, list) => {
    const data = new DataTransfer();
    for (const { name, base64 } of list) {
      data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name));
    }
    const fire = (type) => !node.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data }));
    fire('dragenter');
    return { over: fire('dragover'), drop: fire('drop') };
  }, files.map((f) => ({ name: f.name, base64: f.buffer.toString('base64') })));
}

// Najmenší čítač CSV: úvodzovky, zdvojené úvodzovky, CRLF.
function parseCsv(text, delimiter) {
  const rows = [[]];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === delimiter) { rows.at(-1).push(cell); cell = ''; } else if (c === '\n') {
      rows.at(-1).push(cell.replace(/\r$/, ''));
      cell = '';
      rows.push([]);
    } else cell += c;
  }
  rows.at(-1).push(cell);
  return rows.filter((r) => r.some((x) => x !== ''));
}

// Rozmery z hlavičky PNG a obsah po rozkódovaní v prázdnej stránke.
async function readPng(context, bytes) {
  expect(bytes.subarray(0, 8).toString('hex'), 'podpis PNG').toBe('89504e470d0a1a0a');
  const page = await context.newPage();
  try {
    const seen = await page.evaluate(async (base64) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const draw = canvas.getContext('2d');
      draw.drawImage(image, 0, 0);
      const { data } = draw.getImageData(0, 0, image.width, image.height);
      const colors = new Map();
      let transparent = 0;
      let hash = 0;
      for (let i = 0; i < data.length; i += 4) {
        const rgb = (data[i] << 16) | (data[i + 1] << 8) | data[i + 2];
        colors.set(rgb, (colors.get(rgb) || 0) + 1);
        if (data[i + 3] < 255) transparent++;
        hash = (Math.imul(hash, 31) + rgb) | 0;
      }
      const total = data.length / 4;
      const most = Math.max(...colors.values());
      return { decoded: [image.width, image.height], colors: colors.size, dominant: most / total, transparent: transparent / total, hash };
    }, bytes.toString('base64'));
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), ...seen };
  } finally {
    await page.close();
  }
}

// Počet bodov, v ktorých sa dva snímky líšia.
async function changedPixels(context, a, b) {
  const page = await context.newPage();
  try {
    return await page.evaluate(async (images) => {
      const pixels = await Promise.all(images.map(async (base64) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
        const draw = new OffscreenCanvas(image.width, image.height).getContext('2d');
        draw.drawImage(image, 0, 0);
        return new Uint32Array(draw.getImageData(0, 0, image.width, image.height).data.buffer);
      }));
      if (pixels[0].length !== pixels[1].length) return Infinity;
      return pixels[0].reduce((n, x, i) => n + (x !== pixels[1][i] ? 1 : 0), 0);
    }, [a.toString('base64'), b.toString('base64')]);
  } finally {
    await page.close();
  }
}

module.exports = { test, expect, BF, t, msg, fmt, TESTS, DIGITS, drop, parseCsv, readPng, changedPixels };
