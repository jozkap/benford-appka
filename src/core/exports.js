// Export PNG, CSV a správa na tlač (U-8). API: docs/SPEC.md, časť 6.
//
//   await BF.exports.png(model, opts)        ten istý model ako BF.chart.mount
//   BF.exports.csv(dataset)
//   BF.exports.compareCsv(datasets, testId)
//   BF.exports.print(datasets)               naplní #bf-report a otvorí tlač
//
// Čísla v CSV sú nezaokrúhlené a zapísané podľa jazyka appky.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const PNG_MIN_WIDTH = 1600;
  const PAPER = '#ffffff';
  const TEST_IDS = ['first', 'second', 'first2'];

  // ---- názvy súborov ----

  // Riadiace znaky a znaky meniace smer písma by v názve mohli skryť skutočnú príponu.
  const UNSAFE_NAME = /[\\/:*?"<>|\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+|\p{Surrogate}/gu;

  // Bez diakritiky: niektoré systémy by z takého názvu urobili len „download“. Skracuje sa názov dát,
  // aby na konci zostal test a prípona.
  function fileName({ kind, name = '', test = '' }, extension) {
    const clean = (part) => part.normalize('NFKD').replace(/\p{M}/gu, '').replace(UNSAFE_NAME, ' ').trim().replace(/\s+/g, ' ');
    const end = `${test && `-${clean(test)}`}.${extension}`;
    const base = [kind, clean(name.replace(/\.(?:csv|txt|tsv|xlsx|xlsm)(?=(?: \(\d+\))?$)/i, ''))].filter(Boolean).map(clean).join('-');
    let short = '';
    for (const char of base) {
      if (short.length + char.length + end.length > 60) break;
      short += char;
    }
    return short.replace(/[. ]+$/, '') + end;
  }

  function download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = BF.el('a', { href: url, download: name, hidden: true });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);     // prehliadač číta obsah až po kliknutí
  }

  // ---- PNG ----

  // Obrázok SVG nevidí písma stránky, preto dostane kópiu vložených @font-face s rovnakým názvom.
  function embeddedFonts(font) {
    const names = font.split(',').map((n) => n.trim().replace(/^["']|["']$/g, '').toLowerCase());
    const found = [];
    for (const sheet of document.styleSheets) {
      for (const rule of sheet.cssRules) {
        if (!(rule instanceof CSSFontFaceRule)) continue;
        const family = rule.style.getPropertyValue('font-family').trim().replace(/^["']|["']$/g, '').toLowerCase();
        if (names.includes(family) && /url\(\s*["']?data:/i.test(rule.cssText)) found.push(rule.cssText);
      }
    }
    return found.join('\n');
  }

  // Znaky, ktoré XML nepozná, by zhodili celý obrázok; v názve súboru z cudzieho disku byť môžu.
  const xml = (node) => new XMLSerializer().serializeToString(node)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|\p{Surrogate}/gu, '');

  async function drawPng(model, { background = PAPER, element, theme: overrides, width = 720, scale = 3, ...opts }) {
    let theme = BF.chart.theme(element || document.body, overrides);
    theme = BF.chart.onBackground(theme, background === 'theme' ? theme.surface : background);
    await Promise.all([400, 700].map((w) => document.fonts.load(`${w} ${theme.fontSize}px ${theme.font}`, 'aáčž09')));
    const { svg, width: w, height: h } = BF.chart.build(model, { title: true, ...opts, theme, width });
    const fonts = embeddedFonts(theme.font);
    if (fonts) svg.prepend(BF.el('svg:style', {}, fonts));

    const ratio = Math.max(scale, PNG_MIN_WIDTH / w);
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * ratio), height: Math.round(h * ratio) });
    const url = URL.createObjectURL(new Blob([xml(svg)], { type: 'image/svg+xml' }));
    try {
      const image = new Image();
      image.width = canvas.width;
      image.height = canvas.height;
      image.src = url;
      await image.decode();
      const context = canvas.getContext('2d');
      context.fillStyle = theme.bg;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
    } finally {
      URL.revokeObjectURL(url);
    }
    const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/png'); });
    if (!blob) throw new Error('Prehliadač nevytvoril PNG');
    return { blob, width: canvas.width, height: canvas.height };
  }

  // opts: {background: '#ffffff' | iná farba | 'theme', width, height, scale, theme, element, linked}
  async function png(model, opts = {}) {
    try {
      const { blob, width, height } = await drawPng(model, opts);
      const test = BF.t(`test.${model.kind === 'explain' ? 'first' : model.testId}`);
      const name = fileName({ kind: BF.t(model.kind === 'compare' ? 'export.fileCompare' : 'export.fileChart'),
        name: model.kind === 'digits' ? model.dataset.name : '', test }, 'png');
      download(blob, name);
      return { name, width, height };
    } catch (err) {
      console.error(err);
      throw new BF.Err('internal');
    }
  }

  // ---- CSV ----

  // Bunka začínajúca týmito znakmi by sa v Exceli spustila ako vzorec; apostrof z nej urobí text.
  const FORMULA = /^[=+\-@\t\r\n\uff0b\uff0d\uff1d\uff20]/;

  // rows: polia buniek; číslo sa zapíše ako číslo, všetko ostatné ako text.
  function toCsv(rows) {
    const sk = BF.getLang() === 'sk';
    const separator = sk ? ';' : ',';
    const cell = (value) => {
      if (value === null || value === undefined) return '';
      if (typeof value === 'number') {
        const text = BF.fmt.raw(value);
        return text.includes(separator) ? `"${text}"` : text;
      }
      const text = FORMULA.test(value) ? `'${value}` : value;
      return /["\r\n;,\t]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
    };
    // BOM: bez neho Excel číta UTF-8 ako windows-1250 a pokazí diakritiku.
    return `\ufeff${rows.map((row) => row.map(cell).join(separator)).join('\r\n')}\r\n`;
  }

  const percent = (key) => `${BF.t(key)} (%)`;
  const pointsHeader = () => `${BF.t('table.diff')} (${BF.getLang() === 'sk' ? 'p. b.' : 'pp'})`;
  // 100 · podiel bez chvosta typu 28.999999999999996
  const hundred = (share) => (share === null ? null : Number((100 * share).toPrecision(15)));
  const shortVerdict = (code) => BF.t(`verdictShort.${code}`);
  const sampleOf = (dataset) => (dataset.sampleId ? BF.samples.find((s) => s.id === dataset.sampleId) : null);

  // Riadky [popis, hodnota] o pôvode dát, spoločné pre CSV a správu.
  function origin(dataset) {
    const sample = sampleOf(dataset);
    return [
      [BF.t('compare.name'), dataset.name],
      ...(dataset.sheetName ? [[BF.t('import.sheet'), dataset.sheetName]] : []),
      [BF.t('import.column'), dataset.columnLabel || BF.t('import.columnUntitled', { letter: dataset.columnLetter })],
      ...(sample ? [[BF.t(sample.generated ? 'sample.generated' : 'sample.real'), BF.t('sample.source', { source: sample.source })]] : []),
    ];
  }

  function csvRows(dataset) {
    const { before, main, after } = BF.verdictText(dataset);
    const tests = TEST_IDS.map((id) => dataset.tests[id]);
    return [
      [BF.t('app.title')],
      ...origin(dataset),
      [BF.t('count.total'), dataset.counts.total],
      [BF.t('count.used'), dataset.counts.used],
      [BF.t('count.excluded'), dataset.counts.excluded],
      [BF.t('verdict.title'), [...before, main, ...after].join(' ')],
      ...dataset.warnings.map((w, i) => [i ? '' : BF.t('warnings.title'), BF.msg('warning', w)]),
      [],
      [BF.t('test.label'), BF.t('details.verdict'), BF.t('column.n'), BF.t('column.chi2'), BF.t('details.df'),
        BF.t('details.critical'), BF.t('details.p'), BF.t('column.mad'), BF.t('column.level'),
        BF.t('details.madChance'), BF.t('details.skipped')],
      ...tests.map((t) => [BF.t(`test.${t.id}`), shortVerdict(t.verdict), t.n, t.chi2.value, t.chi2.df,
        t.chi2.critical, t.chi2.p, t.mad.value, BF.msg('mad', { code: t.mad.level }), t.mad.expectedByChance, t.skipped]),
      [],
      [BF.t('test.label'), BF.t('table.digit'), BF.t('table.count'), percent('table.observed'),
        percent('table.expected'), pointsHeader(), BF.t('table.z'), BF.t('table.p'), BF.t('table.flag')],
      ...tests.flatMap((t) => t.digits.map((d) => [BF.t(`test.${t.id}`), d.digit, d.count, hundred(d.observed),
        hundred(d.expected), hundred(d.diff), d.z, d.p, d.flag ? BF.t(`flag.${d.flag}`) : ''])),
      [],
      [BF.t('excluded.title')],
      ...(dataset.excluded.length ? [
        [BF.t('excluded.reason'), BF.t('excluded.count'), BF.t('import.row'), BF.t('rows.value')],
        ...dataset.excluded.flatMap((e) => (e.examples.length ? e.examples : [{ row: null, raw: '' }])
          .map((x, i) => [BF.msg('reason', { code: e.reason }), i ? null : e.count, x.row, x.raw])),
      ] : [[BF.t('excluded.none')]]),
    ];
  }

  function compareRows(datasets, testId) {
    if (!Object.hasOwn(BF.stats.TESTS, testId)) throw new TypeError(`Neznámy test: ${testId}`);
    const { labels, expected } = BF.stats.TESTS[testId];
    return [
      [BF.t('compare.title'), BF.t(`test.${testId}`)],
      [],
      [BF.t('compare.name'), BF.t('column.n'), BF.t('column.mad'), BF.t('column.madChance'), BF.t('column.level'),
        BF.t('column.chi2'), BF.t('details.df'), BF.t('column.p'), BF.t('column.verdict')],
      ...datasets.map((d) => {
        const { n, mad, chi2, verdict } = d.tests[testId];
        return [d.name, n, mad.value, mad.expectedByChance, BF.msg('mad', { code: mad.level }), chi2.value, chi2.df,
          chi2.p, shortVerdict(verdict)];
      }),
      [],
      [BF.t('table.digit'), percent('table.expected'), ...datasets.map((d) => `${d.name} (%)`)],
      ...labels.map((digit, i) => [digit, hundred(expected[i]),
        ...datasets.map((d) => hundred(d.tests[testId].digits[i].observed))]),
    ];
  }

  function downloadCsv(rows, name) {
    download(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), name);
    return { name };
  }
  const csv = (dataset) => downloadCsv(csvRows(dataset), fileName({ kind: BF.t('export.fileResult'), name: dataset.name }, 'csv'));
  const compareCsv = (datasets, testId) => downloadCsv(compareRows(datasets, testId),
    fileName({ kind: BF.t('export.fileCompare'), test: BF.t(`test.${testId}`) }, 'csv'));

  // ---- správa na tlač ----

  const PAGE_WIDTH = 680;      // 180 mm: A4 bez okrajov 15 mm pri 96 px na palec

  // Štýl je súčasťou správy: kým v stránke správa nie je, tlač návrhu neovplyvní. Štýly návrhu sa v správe
  // rušia cez „all“ okrem SVG, kde by zmazali aj farby grafu.
  const REPORT_CSS = `
@page { size: A4; margin: 15mm; }
@media screen { #bf-report { display: none !important; } }
@media print {
  html, body { display: block !important; position: static !important; margin: 0 !important; padding: 0 !important;
    width: auto !important; max-width: none !important; min-width: 0 !important; height: auto !important; min-height: 0 !important;
    overflow: visible !important; background: #fff !important; border: 0 !important; transform: none !important; columns: auto !important; }
  html::before, html::after, body::before, body::after, body > *:not(#bf-report) { display: none !important; }
  #bf-report { all: initial; display: block !important; color: var(--r-ink); font-size: 10pt; line-height: 1.4;
    overflow-wrap: anywhere; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
  #bf-report *:not(svg, svg *) { all: revert; box-sizing: border-box; }
  #bf-report svg { display: block; width: 100%; height: auto; margin: 2mm 0; break-inside: avoid; }
  #bf-report h1 { font-size: 18pt; line-height: 1.2; margin: 0 0 2mm; }
  #bf-report h2 { font-size: 14pt; line-height: 1.25; margin: 0 0 3mm; break-after: avoid; }
  #bf-report h3 { font-size: 11.5pt; line-height: 1.25; margin: 5mm 0 1.5mm; break-after: avoid; }
  #bf-report p { margin: 0 0 2mm; orphans: 3; widows: 3; }
  #bf-report ul { margin: 0 0 2mm; padding-left: 5mm; }
  #bf-report li { margin: 0 0 1mm; break-inside: avoid; }
  #bf-report .r-muted { color: var(--r-muted); }
  #bf-report .r-main { font-size: 12.5pt; font-weight: 700; line-height: 1.35; }
  #bf-report .r-data { break-before: page; }
  #bf-report .r-keep { break-inside: avoid; }
  #bf-report table { width: 100%; border-collapse: collapse; margin: 0 0 3mm; font-size: 9pt; line-height: 1.3;
    font-variant-numeric: tabular-nums; }
  #bf-report thead { display: table-header-group; }
  #bf-report tr { break-inside: avoid; }
  #bf-report th, #bf-report td { padding: 0.8mm 1.5mm; border-bottom: 0.2mm solid var(--r-grid); text-align: left; vertical-align: top; }
  #bf-report th { font-weight: 700; }
  #bf-report thead th { border-bottom: 0.3mm solid var(--r-ink); vertical-align: bottom; }
  #bf-report .r-num { text-align: right; white-space: nowrap; }
  #bf-report .r-facts th { width: 32%; font-weight: 400; color: var(--r-muted); }
  #bf-report .r-stats { display: grid; grid-template-columns: 1fr 1fr; column-gap: 8mm; }
  #bf-report .r-stats th { width: 58%; }
  #bf-report .r-pairs { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 4mm; break-inside: avoid; }
  #bf-report .r-pairs table { font-size: 7.5pt; line-height: 1.1; }
  #bf-report .r-pairs th, #bf-report .r-pairs td { padding: 0.3mm 0.6mm; overflow-wrap: normal; }
  #bf-report .r-pairs th { font-size: 6pt; }
  #bf-report .r-pairs td { white-space: nowrap; }
  #bf-report .r-keep { margin-top: 8mm; }
}`;

  const ARROW = { high: '▲', low: '▼' };
  const cut = (text) => ([...text].length > 60 ? `${[...text].slice(0, 59).join('')}…` : text);

  const facts = (rows, className = 'r-facts') => BF.el('table', { class: className }, BF.el('tbody', {},
    rows.map(([name, value]) => BF.el('tr', {}, BF.el('th', { scope: 'row' }, name), BF.el('td', {}, value)))));

  // columns: [{text, num}]; rows: polia textov
  const grid = (columns, rows) => BF.el('table', {},
    BF.el('thead', {}, BF.el('tr', {}, columns.map((c) => BF.el('th', { scope: 'col', class: c.num ? 'r-num' : null }, c.text)))),
    BF.el('tbody', {}, rows.map((row) => BF.el('tr', {}, row.map((value, i) =>
      BF.el('td', { class: columns[i].num ? 'r-num' : null }, value))))));

  // Znamienko rozdielu a šípka: nápadná číslica sa nedá spoliehať len na farbu.
  function digitTable(digits, compact) {
    const { fmt } = BF;
    const num = (text) => ({ text, num: true });
    const mark = (d) => `${d.digit}${d.flag ? `\u00a0${ARROW[d.flag]}` : ''}`;
    // Tri tabuľky vedľa seba nemajú miesto na jednotky v bunkách, preto sú v hlavičke.
    if (compact) {
      const share = (x) => (x === null ? '–' : fmt.num(100 * x, 1));
      return grid([{ text: BF.t('table.pair') }, num(BF.t('table.count')), num(percent('table.observed')), num(percent('table.expected')), num(pointsHeader())],
        digits.map((d) => [mark(d), fmt.int(d.count), share(d.observed), share(d.expected), fmt.pp(d.diff).replace(/\u00a0.*$/, '')]));
    }
    return grid([{ text: BF.t('table.digit') }, ...['count', 'observed', 'expected', 'diff'].map((key) => num(BF.t(`table.${key}`)))],
      digits.map((d) => [mark(d), fmt.int(d.count), fmt.pct(d.observed), fmt.pct(d.expected), fmt.pp(d.diff)]));
  }

  function flagsText(test) {
    const { minN } = BF.stats.TESTS[test.id];
    if (test.n < minN) return [BF.el('p', {}, BF.t('flags.too_few', { min: minN }))];
    const lines = ['high', 'low'].flatMap((flag) => {
      const digits = test.digits.filter((d) => d.flag === flag);
      return digits.length ? [BF.el('p', {}, `${ARROW[flag]} ${BF.t(`flag.${flag}`)}: ${digits.map((d) => d.digit).join(', ')}`)] : [];
    });
    return lines.length ? [BF.el('p', { class: 'r-muted' }, `${BF.t('flags.title')}. ${BF.t('flags.intro')}`), ...lines]
      : [BF.el('p', {}, BF.t('flags.none'))];
  }

  function testSection(dataset, id, theme) {
    const { fmt } = BF;
    const test = dataset.tests[id];
    const { chi2, mad } = test;
    const unreliable = chi2.reliable ? '' : ` (${BF.t('details.unreliable')})`;
    const { svg } = BF.chart.build({ kind: 'digits', dataset, testId: id }, { theme, width: PAGE_WIDTH, height: 250 });
    const thirds = [0, 30, 60].map((from) => test.digits.slice(from, from + 30));
    return BF.el('section', { class: 'r-keep' },
      BF.el('h2', {}, BF.t(`test.${id}`)),
      BF.el('p', {}, BF.msg('verdict', { code: test.verdict, params: { testId: id, n: test.n } })),
      BF.el('div', { class: 'r-stats' },
        facts([
          [BF.t('details.n'), fmt.int(test.n)],
          [BF.t('details.skipped'), fmt.int(test.skipped)],
          [BF.t('details.chi2'), fmt.num(chi2.value, 3)],
          [BF.t('details.df'), fmt.int(chi2.df)],
          [BF.t('details.critical'), fmt.num(chi2.critical, 3)]]),
        facts([
          [BF.t('details.p'), `${fmt.p(chi2.p)}${unreliable}`],
          [BF.t('column.mad'), fmt.num(mad.value, 5)],
          [BF.t('details.level'), BF.msg('mad', { code: mad.level })],
          [BF.t('details.thresholds'), mad.thresholds.map((x) => fmt.num(x, id === 'first2' ? 4 : 3)).join(' | ')],
          [BF.t('details.madChance'), fmt.num(mad.expectedByChance, 5)]])),
      svg,
      flagsText(test),
      id === 'first2' ? BF.el('div', { class: 'r-pairs' }, thirds.map((part) => digitTable(part, true))) : digitTable(test.digits));
  }

  function datasetSection(dataset, index, theme) {
    const { fmt } = BF;
    const { before, main, after } = BF.verdictText(dataset);
    return BF.el('section', { class: index ? 'r-data' : null },
      BF.el('h2', {}, dataset.name),
      facts([...origin(dataset).slice(1),
        [BF.t('count.total'), fmt.int(dataset.counts.total)],
        [BF.t('count.used'), fmt.int(dataset.counts.used)],
        [BF.t('count.excluded'), fmt.int(dataset.counts.excluded)]]),
      BF.el('h3', {}, BF.t('verdict.title')),
      before.map((text) => BF.el('p', {}, text)),
      BF.el('p', { class: 'r-main' }, main),
      after.map((text) => BF.el('p', {}, text)),
      BF.el('h3', {}, BF.t('warnings.title')),
      dataset.warnings.length
        ? [BF.el('ul', {}, dataset.warnings.map((w) => BF.el('li', {}, BF.msg('warning', w)))),
          BF.el('p', { class: 'r-muted' }, BF.t('warnings.heuristic'))]
        : BF.el('p', {}, BF.t('warnings.none')),
      BF.el('h3', {}, BF.t('excluded.title')),
      dataset.excluded.length
        ? grid([{ text: BF.t('excluded.reason') }, { text: BF.t('excluded.count'), num: true }, { text: BF.t('excluded.examples') }],
          dataset.excluded.map((e) => [BF.msg('reason', { code: e.reason }), fmt.int(e.count),
            e.examples.map((x) => (x.raw === '' ? `${BF.t('import.row').toLowerCase()} ${x.row}`
              : BF.t('excluded.example', { row: String(x.row), value: cut(x.raw) }))).join('; ')]))
        : BF.el('p', {}, BF.t('excluded.none')),
      TEST_IDS.map((id) => testSection(dataset, id, theme)));
  }

  function methodSection() {
    const list = (keys) => BF.el('ul', {}, keys.map((key) => BF.el('li', {}, BF.t(key))));
    return BF.el('section', { class: 'r-data' },
      BF.el('h2', {}, BF.t('method.title')),
      list(['digits', 'skipped', 'chi2', 'mad', 'madSecond', 'flags', 'verdict', 'minimum'].map((k) => `method.${k}`)),
      BF.el('p', {}, BF.t('details.pMeaning')),
      BF.el('p', {}, BF.t('details.madMeaning')),
      BF.el('h3', {}, BF.t('formula.title')),
      facts([...TEST_IDS.map((id) => [BF.t(`test.${id}`), BF.t(`formula.${id}`)]),
        [BF.t('details.chi2'), BF.t('formula.chi2')],
        [BF.t('details.df'), BF.t('formula.df')],
        [BF.t('column.mad'), BF.t('formula.mad')],
        [BF.t('details.madChance'), BF.t('formula.madChance')],
        [BF.t('table.z'), BF.t('formula.z')]]),
      BF.el('p', { class: 'r-muted' }, BF.t('formula.symbols')),
      BF.el('h3', {}, BF.t('limits.title')),
      list(['limits.chance', 'limits.second', 'limits.bounds']));
  }

  let cleanup = null;

  function print(datasets) {
    if (!Array.isArray(datasets) || !datasets.length) throw new TypeError('Správa potrebuje aspoň jeden dataset');
    cleanup?.();
    let report = document.getElementById('bf-report');
    if (!report) report = BF.el('div', { id: 'bf-report' });
    if (report.parentElement !== document.body || report.nextSibling) document.body.appendChild(report);
    report.lang = BF.getLang();

    const theme = { ...BF.chart.onBackground(BF.chart.theme(report), PAPER), bg: 'transparent' };
    for (const [name, value] of Object.entries({ '--r-ink': theme.ink, '--r-muted': theme.muted, '--r-grid': theme.grid, 'font-family': theme.font })) {
      report.style.setProperty(name, value);
    }
    BF.fill(report,
      BF.el('style', {}, REPORT_CSS),
      BF.el('h1', {}, BF.t('report.title')),
      BF.el('p', { class: 'r-muted' }, BF.t('report.date', { date: BF.fmt.date(new Date()) })),
      datasets.map((dataset, i) => datasetSection(dataset, i, theme)),
      methodSection());

    // Prehliadač ponúkne názov stránky ako názov PDF.
    const { title } = document;
    document.title = `${BF.t('report.title')} – ${datasets.map((d) => d.name).join(', ')}`;
    const own = document.title;            // prehliadač medzery v názve upraví
    // Správa zostane, kým používateľ znova niečo neurobí v stránke: na mobile sa tlač pripravuje ešte
    // po udalosti afterprint. Neskoršie Ctrl+P potom vytlačí samotnú appku, nie starú správu.
    const events = ['pointerdown', 'keydown'];
    const restoreTitle = () => { if (document.title === own) document.title = title; };
    cleanup = () => {
      cleanup = null;
      for (const name of events) window.removeEventListener(name, done, true);
      window.removeEventListener('afterprint', restoreTitle);
      restoreTitle();
      BF.fill(report);
    };
    const done = () => cleanup?.();
    window.addEventListener('afterprint', restoreTitle);
    window.print();
    for (const name of events) window.addEventListener(name, done, true);
  }

  // Ostatné funkcie sú pre testy.
  BF.exports = { png, csv, compareCsv, print, toCsv, csvRows, compareRows, fileName };
})();
