'use strict';
// AK-5 až AK-15: súbory, schránka, import, chyby a výkon.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, expect, t, msg, fmt, drop } = require('./helpers');
const { file, fixture, ucty, uctyRows, zositXlsx } = require('../fixtures/e2e/data');

const options = (select) => select.locator('option').evaluateAll((list) => list.map((o) => [o.value, o.textContent.trim()]));
const error = (code, name) => msg('error', { code, params: name ? { name } : {} });
const enabled = (app) => expect(app.get('import-confirm')).toBeEnabled();

test('AK-5 AK-16 CSV: import ukáže základ, zvyšok pod tlačidlom a po potvrdení je hneď záver', async ({ app }) => {
  await app.open();
  await app.import(ucty);
  await expect(app.get('import-column')).toBeVisible();
  await expect(app.get('import-column')).toHaveValue('1');
  expect((await options(app.get('import-column'))).map(([value, text]) => [value, text.split(' (')[0]]))
    .toEqual([['0', 'Názov'], ['1', 'Suma'], ['2', 'Kus']]);
  await expect(app.get('import-count')).toHaveAttribute('data-value', '130');
  await expect(app.get('import-count')).toHaveText('Našli sme 130 čísel, napríklad 10,5, 11,5 a 12,5.');
  await expect(app.get('import-more')).toHaveAttribute('aria-expanded', 'false');
  for (const name of ['import-header', 'import-delimiter', 'import-format', 'import-preview']) {
    await expect(app.get(name).filter({ visible: true }), `${name} čaká na tlačidlo`).toHaveCount(0);
  }
  await app.get('import-more').click();
  for (const name of ['import-header', 'import-delimiter', 'import-format']) await expect(app.get(name)).toBeVisible();
  await expect(app.get('import-header')).toBeChecked();
  await expect(app.get('import-sheet').filter({ visible: true })).toHaveCount(0);
  await expect(app.get('import-error').filter({ visible: true })).toHaveCount(0);
  const preview = app.get('import-preview');
  await expect(preview).toBeVisible();
  for (const text of ['Názov', 'Suma', uctyRows[0].name, uctyRows[0].sum, uctyRows[6].name]) await expect(preview).toContainText(text);
  await expect(preview).not.toContainText(uctyRows[20].name);

  await app.get('import-confirm').click();
  await expect(app.get('verdict')).toBeVisible();
  await expect(app.get('verdict')).toBeInViewport();
  await expect(app.get('count-used')).toBeVisible();
  await expect(app.get('import-panel').filter({ visible: true })).toHaveCount(0);
});

test('AK-5 vypnutie hlavičky zmení počet hodnôt', async ({ app }) => {
  await app.open();
  await app.import(file('roky.csv', 'Suma\n15\n27\n39'));
  await (await app.show('import-header')).uncheck();
  await expect(app.get('import-header')).not.toBeChecked();
  await app.confirm('roky.csv');
  await app.expectValue('count-total', 4);
  await app.expectValue('excluded-text', 1);
});

test('AK-5 TXT bez hlavičky', async ({ app }) => {
  await app.open();
  await app.import(file('cisla.txt', '15\n27\n39\n41'));
  await expect(app.get('import-header')).not.toBeChecked();
  await app.confirm('cisla.txt');
  await app.expectValue('count-used', 4);
});

test('AK-5 pretiahnutie súboru do drop-zone', async ({ app }) => {
  await app.open();
  const zone = await app.show('drop-zone');
  expect(await drop(zone, [ucty])).toEqual({ over: true, drop: true });
  await expect(app.get('import-panel')).toBeVisible();
  await expect(app.get('import-name')).toContainText('ucty.csv');
  await app.confirm('ucty.csv');
  await app.expectValue('count-used', 130);
});

test('AK-5 súbor pustený vedľa nenahradí stránku a nepríde sa o dáta', async ({ app, page }) => {
  await app.open();
  await app.add(ucty);
  // Bez preventDefault by prehliadač otvoril súbor namiesto appky.
  expect(await drop(page.locator('body'), [file('b.txt', '1\n2')])).toEqual({ over: true, drop: true });
});

test('AK-5 AK-11 XLSX: predvolený je prvý viditeľný hárok, hárok sa dá zmeniť', async ({ app }) => {
  await app.open();
  await app.import(zositXlsx);
  await expect(app.get('import-sheet')).toBeVisible();
  await expect(app.get('import-sheet')).toHaveValue('1');
  const sheets = await options(app.get('import-sheet'));
  expect(sheets).toEqual([['0', t('import.sheetHidden', { name: 'Skryté' })], ['1', 'Účty'], ['2', 'Druhý']]);
  await expect(app.get('import-delimiter').filter({ visible: true })).toHaveCount(0);
  await app.get('import-sheet').selectOption('2');
  await expect(app.get('import-preview')).toContainText('62');
  await expect(app.get('import-count')).toHaveAttribute('data-value', '3');
  await expect(app.get('import-preview')).not.toContainText('Žltý kôň');
});

test('AK-6 viac súborov naraz: poradie, zrušenie jedného a chybný súbor', async ({ app }) => {
  await app.open();
  const numbers = (from) => [0, 1, 2].map((i) => from + i).join('\n');
  await app.upload(file('prvy.txt', numbers(11)), fixture('xlsx/hlavicka.xls', 'stary.xls'),
    file('druhy.txt', numbers(21)), file('treti.txt', numbers(31)));
  const progress = (index) => expect(app.get('import-progress')).toContainText(t('import.progress', { index, total: 3 }));
  await expect(app.get('import-name')).toContainText('prvy.txt');
  await progress(1);
  await expect(app.get('notice')).toHaveCount(1);
  await expect(app.get('notice')).toContainText(error('xls_unsupported', 'stary.xls'));
  await app.confirm('prvy.txt');

  await expect(await app.show('import-name')).toContainText('druhy.txt');
  await progress(2);
  await app.get('import-cancel').click();
  await expect(app.get('import-name')).toContainText('treti.txt');
  await progress(3);
  await app.confirm('treti.txt');
  await expect(app.get('verdict')).toBeVisible();

  await expect(await app.show('dataset-1')).toContainText('prvy.txt');
  await expect(await app.show('dataset-2')).toContainText('treti.txt');
  await expect(app.get('dataset-3')).toHaveCount(0);
});

test('AK-6 dvojklik na potvrdenie nepotvrdí aj ďalší súbor', async ({ app }) => {
  await app.open();
  await app.import(file('a.txt', '11\n12'), file('b.txt', '21\n22'));
  await enabled(app);
  await app.get('import-confirm').dblclick();
  await expect(app.get('import-name')).toContainText('b.txt');
  await app.done('a.txt');
  await expect(app.get('import-panel')).toBeVisible();
  await expect(app.get('import-name')).toContainText('b.txt');
  await app.confirm('b.txt');
  await app.show('dataset-2');
});

test('AK-7 stĺpce z Excelu vložené zo schránky', async ({ app }) => {
  await app.open();
  await app.paste('Mesto\tSuma\r\nNitra\t1 234,50\r\nMartin\t87,00\r\nSnina\t0,45\r\n');
  await expect(app.get('import-panel')).toBeVisible();
  await expect(app.get('import-delimiter')).toHaveValue('\t');
  await expect(app.get('import-column')).toHaveValue('1');
  await expect(app.get('import-preview')).toContainText('Martin');
  await app.confirm(t('input.pastedName'));
  await app.expectValue('count-used', 3);
});

test('AK-7 prázdne pole ukáže výzvu', async ({ app }) => {
  await app.open();
  for (const text of ['', '  \n \t ']) {
    await app.paste(text);
    await expect(app.get('notice')).toHaveCount(1);
    await expect(app.get('notice')).toContainText(error('empty_paste'));
    await expect(app.get('import-panel').filter({ visible: true })).toHaveCount(0);
    await app.get('notice-dismiss').click();
    await expect(app.get('notice').filter({ visible: true })).toHaveCount(0);
  }
});

test('AK-6 stĺpce s rovnakým názvom rozlíši písmeno stĺpca', async ({ app }) => {
  await app.open();
  await app.import(file('dvojnici.csv', 'Suma;Kus;Suma\n12;ks;310\n15;ks;420\n18;ks;530\n'));
  const labels = async () => (await options(app.get('import-column'))).map(([, text]) => text.split(' (')[0]);
  expect(await labels()).toEqual(['Suma, stĺpec A', 'Kus', 'Suma, stĺpec C']);
  await app.lang('en');
  expect(await labels()).toEqual(['Suma, column A', 'Kus', 'Suma, column C']);
  await app.lang('sk');
  await app.get('import-column').selectOption('2');
  await expect(app.get('import-preview')).toContainText('530');
  await app.confirm('dvojnici.csv');
  await app.openRows('digit-first-3');
  await expect(app.get('rows-item').first()).toContainText('310');
});

const DELIMITERS = [
  ['bodkociarka.csv', ';'], ['ciarka.csv', ','], ['tabulator.txt', '\t'], ['zvislitko.csv', '|'],
];
for (const [name, delimiter] of DELIMITERS) {
  test(`AK-8 oddeľovač ${JSON.stringify(delimiter)} sa rozpozná a dá sa zmeniť`, async ({ app }) => {
    await app.open();
    await app.import(fixture(`csv/${name}`));
    await expect(app.get('import-delimiter')).toHaveValue(delimiter);
    expect(await options(app.get('import-column'))).toHaveLength(3);
    expect((await options(app.get('import-delimiter'))).map(([v]) => v).sort()).toEqual(['\t', ',', ';', 'none', 'space', '|']);
    await expect(app.get('import-count')).toHaveAttribute('data-value', '3');
    const before = await app.get('import-preview').textContent();

    await (await app.show('import-delimiter')).selectOption('none');
    await expect.poll(async () => (await options(app.get('import-column'))).length).toBe(1);
    await expect(app.get('import-preview')).not.toHaveText(before);
    await app.get('import-delimiter').selectOption(delimiter);
    await expect(app.get('import-count')).toHaveAttribute('data-value', '3');
    await app.confirm(name);
    await app.expectValue('count-used', 3);
  });
}

test('AK-8 úvodzovky a zalomenie v bunke', async ({ app }) => {
  await app.open();
  await app.import(fixture('csv/uvodzovky.csv'));
  await expect(app.get('import-preview')).toContainText('Novák, s.r.o.');
  await expect(app.get('import-preview')).toContainText('povedal "áno"');
  await app.confirm('uvodzovky.csv');
  await app.expectValue('count-used', 3);
  await app.openRows('digit-first-1');
  await app.expectValue('rows-total', 2);
  await expect(app.get('rows-item').first()).toContainText('Novák, s.r.o.');
});

for (const name of ['utf8.csv', 'utf8-bom.csv', 'utf16le-bom.csv', 'utf16be-bom.csv', 'windows1250.csv']) {
  test(`AK-9 diakritika v názvoch: ${name}`, async ({ app }) => {
    await app.open();
    await app.import(fixture(`csv/${name}`));
    const labels = (await options(app.get('import-column'))).map(([, text]) => text);
    expect(labels[0]).toMatch(/^Krajina/);
    expect(labels[1]).toMatch(/^Počet obyvateľov/);
    for (const text of ['Počet obyvateľov', 'Česko', 'Španielsko']) await expect(app.get('import-preview')).toContainText(text);
    await expect(app.get('import-preview')).not.toContainText('\uFFFD');
    await app.confirm(name);
    await app.openRows('digit-first-4');
    await expect(app.get('rows-item')).toHaveCount(1);
    await expect(app.get('rows-item')).toContainText('Španielsko');
  });
}

for (const [raw, format] of [['1 234,56', 'comma'], ['1.234,56', 'comma'], ['1,234.56', 'dot']]) {
  test(`AK-10 zápis ${raw} sa rozpozná`, async ({ app }) => {
    await app.open();
    await app.import(file('sumy.csv', `kód;suma\na;${raw}\nb;${raw.replace('1', '7')}`));
    await expect(app.get('import-format')).toHaveValue(format);
    await expect(app.get('import-warning').filter({ visible: true })).toHaveCount(0);
    await expect(app.get('import-count')).toHaveAttribute('data-value', '2');
    // Prečítané číslo je v ukážke v slovenskom zápise, teda inak než v súbore, okrem prvého prípadu.
    await expect(app.get('import-preview')).toContainText(fmt.num(1234.56));
    await expect(app.get('import-preview')).toContainText(fmt.num(7234.56));
    await app.confirm('sumy.csv');
    await expect(await app.show('digit-first-7')).toHaveAttribute('data-count', '1');
  });
}

test('AK-5 nastavenia importu sa samy otvoria len vtedy, keď je čo riešiť', async ({ app }) => {
  await app.open();
  const more = (open) => expect(app.get('import-more')).toHaveAttribute('aria-expanded', String(open));
  await app.import(ucty);
  await more(false);
  await app.get('import-column').selectOption('0');
  await expect(app.get('import-error')).toBeVisible();
  await more(true);
  await app.get('import-cancel').click();
  await app.import(file('nejasne.csv', 'kód;suma\na;1,234\nb;5,678'));
  await expect(app.get('import-warning')).toBeVisible();
  await more(true);
  // Varovanie zostane viditeľné, aj keď si používateľ nastavenia zavrie.
  await app.get('import-more').click();
  await expect(app.get('import-format').filter({ visible: true })).toHaveCount(0);
  await expect(app.get('import-warning')).toBeVisible();
  await app.get('import-cancel').click();
  await app.import(zositXlsx);
  await more(true);
  await expect(app.get('import-sheet')).toBeVisible();
  await app.get('import-cancel').click();
  // Ďalší bezproblémový súbor má nastavenia opäť zatvorené.
  await app.import(ucty);
  await more(false);
});

test('AK-10 nejednoznačný stĺpec upozorní, neblokuje a dá sa prepnúť', async ({ app }) => {
  await app.open();
  await app.import(file('nejasne.csv', 'kód;suma\na;1,234\nb;5,678'));
  await expect(app.get('import-warning')).toContainText(msg('warning', { code: 'ambiguous_number_format' }));
  await expect(app.get('import-format')).toHaveValue('comma');
  await enabled(app);
  const preview = app.get('import-preview');
  await expect(preview).not.toContainText(fmt.num(5678));
  await app.get('import-format').selectOption('dot');
  await expect(preview).toContainText(fmt.num(5678));
  await expect(preview).toContainText('5,678');
  await app.get('import-format').selectOption('comma');
  await expect(preview).not.toContainText(fmt.num(5678));
  await app.confirm('nejasne.csv');
  await app.expectValue('count-used', 2);
});

test('AK-11 AK-20 typy buniek XLSX: hodnoty, vzorce a dôvody vyradenia', async ({ app }) => {
  await app.open();
  await app.import(zositXlsx);
  await expect(app.get('import-preview')).toContainText('Žltý kôň');
  await expect(app.get('import-warning')).toContainText(msg('warning', { code: 'formulas_without_values' }));
  await app.confirm('zošit.xlsx');
  await app.expectValue('count-total', 7);
  await app.expectValue('count-used', 3);
  for (const reason of ['date', 'boolean', 'error', 'formula_no_value']) {
    await app.expectValue(`excluded-${reason}`, 1);
    await expect(await app.show(`excluded-${reason}`)).toContainText(msg('reason', { code: reason }));
  }
  // 1234,5; uložený výsledok vzorca 2469; 37
  for (const digit of [1, 2, 3]) await expect(await app.show(`digit-first-${digit}`)).toHaveAttribute('data-count', '1');
  await app.openRows('digit-first-2');
  await expect(app.get('rows-item')).toContainText('2469');

  // Percentá z ďalšieho stĺpca toho istého zošita
  await (await app.show('dataset-1')).getByTestId('dataset-reopen').click();
  await app.get('import-column').selectOption('2');
  await app.confirm('zošit.xlsx (2)');
  await app.expectValue('count-used', 2);
});

test('AK-11 súbor uložený v LibreOffice', async ({ app }) => {
  await app.open();
  await app.import(fixture('xlsx/libreoffice.xlsx'));
  await app.get('import-column').selectOption({ label: (await options(app.get('import-column'))).find(([, x]) => x.startsWith('Suma'))[1] });
  await expect(app.get('import-preview')).toContainText('Suma');
  await app.confirm('libreoffice.xlsx');
  await app.openRows('digit-first-3');
  await expect(app.get('rows-item').filter({ hasText: '36,3' }).first()).toBeVisible();
  await app.lang('en');
  await expect(app.get('rows-item').filter({ hasText: '36.3' }).first()).toBeVisible();
});

test('AK-3 AK-11 číslo z XLSX sa ukáže podľa jazyka, text z CSV tak, ako je v súbore', async ({ app }) => {
  await app.open();
  await app.import(zositXlsx);
  await expect(app.get('import-preview')).toContainText('1234,5');
  await expect(app.get('import-preview')).toContainText('0,25');
  await app.lang('en');
  await expect(app.get('import-preview')).toContainText('1234.5');
  await expect(app.get('import-preview')).toContainText('0.25');
  await app.lang('sk');
  await app.confirm('zošit.xlsx');
  await app.openRows('digit-first-1');
  await expect(app.get('rows-item')).toContainText('1234,5');
  await expect(app.get('rows-item')).toContainText('0,25');

  await app.import(file('bodka.csv', 'suma;iné\n1234.5;0.25\n27.5;0.75'));
  await expect(app.get('import-preview')).toContainText('1234.5');
  await app.confirm('bodka.csv');
  await app.openRows('digit-first-1');
  await expect(app.get('rows-item')).toContainText('1234.5');
  await expect(app.get('rows-item')).toContainText('0.25');
});

const BROKEN = [
  ['prázdny súbor', 'empty_file', () => file('prazdny.csv', '')],
  ['súbor s medzerami', 'empty_file', () => file('medzery.txt', ' \r\n\t\r\n')],
  ['starý .xls', 'xls_unsupported', () => fixture('xlsx/libreoffice.xls')],
  ['súbor s heslom', 'password_protected', () => fixture('xlsx/libreoffice-heslo.xlsx')],
  ['nepodporovaný typ', 'type_unsupported', () => fixture('xlsx/dokument.docx')],
  ['PDF s príponou CSV', 'type_unsupported', () => file('faktura.csv', '%PDF-1.7\n1 0 obj')],
  ['orezaný XLSX', 'xlsx_corrupt', () => fixture('xlsx/orezany.xlsx')],
  ['XLSX s chybným súčtom', 'xlsx_corrupt', () => fixture('xlsx/poskodeny.xlsx')],
];
for (const [what, code, make] of BROKEN) {
  test(`AK-12 ${what}: hláška ${code} a dáta zostanú`, async ({ app }) => {
    await app.open();
    await app.add(ucty);
    const broken = make();
    await app.upload(broken);
    await expect(app.get('notice')).toHaveCount(1);
    await expect(app.get('notice')).toBeVisible();
    await expect(app.get('notice')).toContainText(error(code, broken.name));
    await expect(app.get('import-panel').filter({ visible: true })).toHaveCount(0);
    await app.get('notice-dismiss').click();
    await expect(app.get('notice').filter({ visible: true })).toHaveCount(0);
    await app.expectValue('count-used', 130);
  });
}

test('AK-12 súbor nad 50 MB', async ({ app }) => {
  // Nie testInfo.outputPath: cesta s diakritikou z názvu testu sa do stránky neodovzdá.
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'bf-e2e-'));
  const big = path.join(folder, 'obrovsky.csv');
  fs.writeFileSync(big, '1\n');
  fs.truncateSync(big, 50 * 1024 * 1024 + 1);   // riedky súbor, na disku takmer nič nezaberie
  await app.open();
  await app.add(ucty);
  await app.show('drop-zone');
  await app.get('file-input').setInputFiles(big);
  await expect(app.get('notice')).toContainText(error('file_too_large', 'obrovsky.csv'));
  await app.expectValue('count-used', 130);
  fs.rmSync(folder, { recursive: true });
});

test('AK-13 stĺpec bez čísel sa nedá potvrdiť, iný áno', async ({ app }) => {
  await app.open();
  await app.import(ucty);
  await app.get('import-column').selectOption('0');
  await expect(app.get('import-error')).toBeVisible();
  await expect(app.get('import-error')).toContainText(error('no_numbers'));
  await expect(app.get('import-confirm')).toBeDisabled();
  await app.get('import-column').selectOption('1');
  await expect(app.get('import-error').filter({ visible: true })).toHaveCount(0);
  await enabled(app);
  await app.confirm('ucty.csv');
});

test('AK-14 ďalší stĺpec z načítaného súboru bez nového výberu', async ({ app }) => {
  await app.open();
  await app.add(file('mesta.csv', 'mesto;suma;rozloha\nNitra;15;200\nMartin;27;300\nSnina;x;400'));
  await app.expectValue('count-used', 3);
  await (await app.show('dataset-1')).getByTestId('dataset-reopen').click();
  await expect(app.get('import-panel')).toBeVisible();
  await expect(app.get('import-name')).toContainText('mesta.csv');
  await expect(app.get('import-column')).toHaveValue('2');
  await app.get('import-column').selectOption('1');
  await app.confirm('mesta.csv (2)');
  await app.expectValue('count-used', 2);
  await expect(await app.show('dataset-2')).toContainText('mesta.csv (2)');
  await (await app.show('dataset-1')).getByTestId('dataset-select').click();
  await app.expectValue('count-used', 3);
});

test('AK-15 100 000 riadkov: do 5 s, viditeľný stav a plynulá stránka', async ({ app, page }) => {
  const rows = Array.from({ length: 100000 }, (_, i) =>
    `Firma ${i};${Math.exp(((i * 7919) % 100000) / 9000).toFixed(2).replace('.', ',')}`);
  await app.open();
  await app.import(file('velky.csv', `Názov;Suma\n${rows.join('\n')}`));
  await enabled(app);
  await page.evaluate(() => {
    const seen = { longest: 0, busy: [], done: null, started: null };
    globalThis.bfMeasure = seen;
    const visible = (id) => document.querySelector(`[data-testid="${id}"]`)?.checkVisibility({ visibilityProperty: true });
    const look = () => {
      const status = document.querySelector('[data-testid="status"]');
      if (seen.started !== null && status && visible('status')) seen.busy.push(status.textContent.trim());
      if (seen.started !== null && seen.done === null && visible('verdict')) seen.done = performance.now() - seen.started;
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, attributes: true, characterData: true });
    let last = performance.now();
    seen.timer = setInterval(() => {
      const now = performance.now();
      // Ráta sa aj státie, počas ktorého záver pribudol: done sa vtedy zapíše skôr, než príde tento tik.
      if (seen.started !== null && (seen.done === null || last < seen.started + seen.done)) {
        seen.longest = Math.max(seen.longest, now - Math.max(last, seen.started));
      }
      last = now;
      look();
    }, 5);
    document.querySelector('[data-testid="import-confirm"]')
      .addEventListener('click', () => { seen.started = performance.now(); }, { capture: true });
  });
  await app.confirm('velky.csv');
  await expect(app.get('verdict')).toBeVisible();
  const seen = await page.evaluate(() => { clearInterval(bfMeasure.timer); return bfMeasure; });
  console.log(`${app.id}: záver za ${Math.round(seen.done)} ms, najdlhšie státie ${Math.round(seen.longest)} ms`);
  expect(seen.busy.some((x) => x.replace(/\s+/g, ' ').includes(t('busy.analyzing', { name: 'velky.csv' }))),
    `stav počas výpočtu: ${JSON.stringify([...new Set(seen.busy)])}`).toBe(true);
  expect(seen.done).toBeLessThan(5000);
  expect(seen.longest).toBeLessThan(200);
  await app.expectValue('count-used', 100000);
});

test('AK-12 AK-20 pokazený text neodstaví výpočet: dlhé, neplatné a zmiešané hodnoty', async ({ app }) => {
  await app.open();
  await app.import(file(`${'veľmi-dlhý-názov-'.repeat(12)}.csv`, `h${'x'.repeat(5000)};suma\n${'y'.repeat(5000)};12\n;#####\n;-\n;1e5`));
  await app.get('import-confirm').click();
  await app.expectValue('count-used', 2);
});
