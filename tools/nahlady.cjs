// Doplní do index.html náhľady piatich návrhov a hash jeho skriptu do CSP.
//
//   NODE_PATH="$(npm root -g)" node tools/nahlady.cjs            odfotí hotové návrhy z navrhy/ (najprv build)
//   … node tools/nahlady.cjs --only=3-vyprava                   odfotí len jeden návrh
//   node tools/nahlady.cjs --hash                                len hash, po zmene skriptu; Playwright netreba
//
// Náhľad je skutočná snímka návrhu s ukážkami z data/ukazky/, preto ho treba po ich výmene alebo po zmene vzhľadu obnoviť.
// Nie je súčasťou buildu: snímka sa medzi počítačmi líši písmom, build má byť všade rovnaký.
'use strict';
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'index.html');
const WIDTH = 920;
const QUALITY = 0.72;

// Kde je na každom návrhu najlepšie vidieť, čím je iný.
const SCENES = {
  '1-rukopis': async (p, one) => {
    await one();
    await p.getByTestId('bar-first-1').click();
    await p.getByTestId('rows-item').first().waitFor();
    await p.getByTestId('verdict').evaluate((n) => n.scrollIntoView({ block: 'start' }));
  },
  '2-laboratorium': async (p, one) => {
    await one();
    await p.getByTestId('bar-first-1').click();
    await p.getByTestId('rows-item').first().waitFor();
  },
  '3-vyprava': async (p, one) => { await one(); },
  '4-spis': async (p, one) => { await one(); },
  '5-porovnavac': async (p, one, all) => { await all(); await p.getByTestId('nav-compare').click(); },
};

function replaceOnce(text, pattern, replacement) {
  let n = 0;
  const out = text.replace(pattern, (...args) => { n++; return replacement(...args); });
  if (n !== 1) throw new Error(`V index.html má byť ${pattern} práve raz, je ${n}-krát`);
  return out;
}

async function shoot() {
  const { chromium } = require('playwright');
  const browser = await chromium.launch();
  const images = {};
  try {
    const only = process.argv.find((x) => x.startsWith('--only='))?.slice('--only='.length);
    if (only && !SCENES[only]) throw new Error(`Neznámy návrh ${only}`);
    for (const [id, scene] of Object.entries(SCENES).filter(([x]) => !only || x === only)) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 920 }, locale: 'sk-SK', reducedMotion: 'reduce' });
      await page.goto(pathToFileURL(path.join(ROOT, 'navrhy', `${id}.html`)).href);
      const samples = await page.evaluate(() => BF.samples.map((s) => ({ id: s.id, name: s.name.sk, generated: s.generated })));
      const add = async (s) => {
        await page.getByTestId('nav-data').click();
        const button = page.getByTestId(`sample-${s.id}`);
        if (!await button.isVisible()) await page.locator('[data-reveals*="sample-"]').first().click();
        await button.click();
        await page.getByTestId('status').getByText(s.name).waitFor({ state: 'attached' });
      };
      await scene(page, () => add(samples.find((s) => !s.generated) || samples[0]),
        async () => { for (const s of samples) await add(s); });
      await page.mouse.move(0, 0);
      await page.waitForTimeout(300);
      const png = (await page.screenshot()).toString('base64');
      const blank = await browser.newPage();
      images[id] = await blank.evaluate(async ([base64, width, quality]) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = Math.round(image.height * width / image.width);
        const draw = canvas.getContext('2d');
        draw.imageSmoothingQuality = 'high';
        draw.drawImage(image, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/webp', quality);
      }, [png, WIDTH, QUALITY]);
      await blank.close();
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return images;
}

async function main() {
  let html = fs.readFileSync(INDEX, 'utf8');
  if (!process.argv.includes('--hash')) {
    for (const [id, url] of Object.entries(await shoot())) {
      html = replaceOnce(html, new RegExp(`(<img data-nahlad="${id}"[^>]* src=")[^"]*(")`), (_, a, b) => a + url + b);
      console.log(`${id}  ${(url.length / 1024).toFixed(1)} kB`);
    }
  }
  const [, code] = /<script>([\s\S]*?)<\/script>/.exec(html);
  const hash = createHash('sha256').update(code, 'utf8').digest('base64');
  html = replaceOnce(html, /script-src '[^']*'/, () => `script-src 'sha256-${hash}'`);
  fs.writeFileSync(INDEX, html);
  console.log(`index.html  ${(Buffer.byteLength(html) / 1024).toFixed(1)} kB`);
}

main().catch((err) => { console.error(err); process.exitCode = 1; });
