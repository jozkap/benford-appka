// Obsah spoločný pre všetky návrhy (U-10). API: docs/SPEC.md, časť 6.
// Hovorí, ČO sa má ukázať a pod akou kotvou, nie kde a ako: rozloženie, poradie a vzhľad určuje návrh.
//
// Položka (Item) = {key, anchor, label, text, value?, code?}; prvok z nej urobí BF.view.value(item).
//
//   BF.view.columnName(dataset)              názov stĺpca, bez hlavičky „Stĺpec B“
//   BF.view.summary(dataset)                 základ výsledku: {verdict, one, used, warning, note}
//   BF.view.notable(dataset)                 najnápadnejšia prvá číslica pri odchýlke, inak null
//   BF.view.sample(sample)                   {id, name, short, about, source, kind, generated} v jazyku appky
//   BF.view.counts(dataset)                  Item[]: count-total, count-used, count-excluded
//   BF.view.warnings(dataset)                Item[]: warning-<code>
//   BF.view.excluded(dataset)                (Item + examples: [string])[]: excluded-<reason>
//   BF.view.flags(dataset, testId)           {message, items: [{digit, flag, text, direction}]}; obsah kotvy flags
//   BF.view.stats(dataset, testId)           Item[]: hodnoty podrobností jedného testu
//   BF.view.method()                         {method, meaning, formulas, symbols, limits}: texty metodiky
//   BF.view.digitsTable(dataset, testId, o)  <table data-testid="digits-<test>">; o: selectedDigit, linked, onDigit
//   BF.view.compareTable(datasets, name)     <table data-testid="compare-table">: súbor, počet čísel, záver; name(d, i): obsah bunky s názvom
//   BF.view.compareDetails(datasets, testId) <table data-testid="compare-detail-table">: všetky hodnoty testu
//   BF.view.sizesDiffer(datasets, testId)    treba upozornenie na rozdielne n?
//   BF.view.datasetControls(dataset, s, o)   {select, reopen, remove}: tlačidlá; o: onSelect
//   BF.view.next(prev, state)                čo má návrh po zmene stavu ukázať
//   BF.view.focus(...anchors)                fokus na prvú viditeľnú kotvu
//   BF.view.keepFocus(...anchors)            to isté, ale len keď prvok s fokusom zmizol
//   BF.view.isRepeat(event)                  je to druhý klik dvojkliku?
(function () {
  'use strict';
  const BF = globalThis.BF;

  const TEST_IDS = ['first', 'second', 'first2'];
  const MAX_EXAMPLE = 60;

  const cut = (text) => ([...text].length > MAX_EXAMPLE ? `${[...text].slice(0, MAX_EXAMPLE - 1).join('')}…` : text);
  const columnName = (dataset) => dataset.columnLabel || BF.t('import.columnUntitled', { letter: dataset.columnLetter });

  // Prvok s hodnotou: data-value je nezaokrúhlené číslo ('' keď neexistuje), data-code kód.
  function value({ anchor = null, text, value: number, code }, tag = 'span') {
    return BF.el(tag, {
      'data-testid': anchor,
      'data-value': number === undefined ? null : number ?? '',
      'data-code': code === undefined ? null : code ?? '',
    }, text);
  }

  // ---- texty a hodnoty ----

  function sample({ id, name, short, about, source, generated, start }) {
    const lang = BF.getLang();
    return {
      id, generated, name: name[lang], about: about[lang],
      // Komu je jedno, ktorou začať, tomu pomôže jedno odporúčanie.
      short: start ? `${BF.t('sample.first')} ${short[lang]}` : short[lang],
      source: BF.t('sample.source', { source }), kind: BF.t(generated ? 'sample.generated' : 'sample.real'),
    };
  }

  // Prázdna bunka nemá čo ukázať, zostane len číslo riadka bez dvojbodky.
  const example = ({ row, raw }) => (raw.trim() === '' ? BF.t('excluded.exampleEmpty', { row: String(row) })
    : BF.t('excluded.example', { row: String(row), value: cut(raw) }));

  const counts = ({ counts: c }) => ['total', 'used', 'excluded'].map((key) => (
    { key, anchor: `count-${key}`, label: BF.t(`count.${key}`), text: BF.fmt.int(c[key]), value: c[key] }));

  const warnings = (dataset) => dataset.warnings.map((w) => (
    { key: w.code, anchor: `warning-${w.code}`, text: BF.msg('warning', w) }));

  // Najviac jedno upozornenie k výsledku: najprv nevhodné dáta (MATH.md, časť 8), potom veľa
  // vyradených hodnôt a málo čísel. Presnejší dôvod má prednosť pred úzkym rozsahom, ktorý platí zvyčajne s ním.
  // Pri týchto záveroch o počte čísel hovorí už samotný záver.
  const BY_PRIORITY = ['years', 'sequential', 'leading_zeros', 'narrow_range', 'same_length', 'many_excluded'];
  const UNSUITABLE = BY_PRIORITY.slice(0, 5);
  const SAYS_FEW = ['too_few', 'inconclusive'];
  function mainWarning({ warnings: list, verdict }) {
    const has = (code) => list.some((w) => w.code === code);
    const code = BY_PRIORITY.find(has) || (has('small_sample') && !SAYS_FEW.includes(verdict.code) ? 'small_sample' : null);
    return code && { key: 'main-warning', anchor: 'main-warning', text: BF.t(`mainWarning.${code}`), code };
  }

  // Číslica, o ktorej hovorí veta pri výsledku a ktorú označí základný graf: spomedzi nápadných tá
  // s najväčším rozdielom. Pri zhode a malom počte čísel by zvýraznenie tvrdilo viac, než záver.
  const SAYS_DIFFERENT = ['small_deviation', 'inconclusive', 'deviation'];
  function notable({ verdict, tests: { first } }) {
    if (!SAYS_DIFFERENT.includes(verdict.code) || first.n < BF.stats.TESTS.first.minN) return null;
    return first.digits.filter((d) => d.flag)
      .reduce((most, d) => (most && Math.abs(most.diff) >= Math.abs(d.diff) ? most : d), null);
  }

  // Všetko, čo má byť pri výsledku vidno pred otvorením podrobností, okrem grafu a tlačidiel.
  function summary(dataset) {
    const digit = notable(dataset);
    const { observed, expected } = digit || dataset.tests.first.digits[0];
    // Rozdiel, ktorý by po zaokrúhlení na celé percentá zmizol, potrebuje desatinné miesto.
    const places = digit && BF.fmt.pct(observed, 0) === BF.fmt.pct(expected, 0) ? 1 : 0;
    const warning = mainWarning(dataset);
    return {
      verdict: BF.verdictPlain(dataset, { warned: warning !== null && UNSUITABLE.includes(warning.code) }),
      one: { key: 'one', anchor: 'result-one', value: observed, code: digit ? String(digit.digit) : '1',
        text: BF.t(digit ? 'result.notable' : 'result.one', { ...(digit ? { digit: String(digit.digit) } : {}),
          observed: BF.fmt.pct(observed, places), expected: BF.fmt.pct(expected, places) }) },
      used: counts(dataset).find((x) => x.key === 'used'),
      warning,
      note: { key: 'note', anchor: 'result-note', text: BF.t('verdictNote.always') },
    };
  }

  const excluded = (dataset) => dataset.excluded.map(({ reason, count, examples }) => ({
    key: reason, anchor: `excluded-${reason}`, label: BF.msg('reason', { code: reason }), text: BF.fmt.int(count), value: count,
    examples: examples.map(example),
  }));

  function flags(dataset, testId) {
    const { n, digits } = dataset.tests[testId];
    const { minN } = BF.stats.TESTS[testId];
    if (n < minN) return { message: BF.t('flags.too_few', { min: minN }), items: [] };
    const items = digits.filter((d) => d.flag).map((d) => ({
      digit: d.digit, flag: d.flag, direction: BF.t(`flag.${d.flag}`),
      text: BF.t('flags.item', { digit: String(d.digit), observed: BF.fmt.pct(d.observed), expected: BF.fmt.pct(d.expected) }),
    }));
    return { message: BF.t(items.length ? 'flags.intro' : 'flags.none'), items };
  }

  function stats(dataset, testId) {
    const { fmt } = BF;
    const { n, skipped, chi2, mad, verdict } = dataset.tests[testId];
    const item = (key, label, text, rest) => ({ key, label: BF.t(label), text, ...rest });
    const number = (key, label, text, x) => item(key, label, text, { anchor: `${key}-${testId}`, value: x });
    const note = chi2.reliable || chi2.p === null ? '' : ` (${BF.t('details.unreliable')})`;
    return [
      item('verdict', 'details.verdict', BF.msg('verdict', { code: verdict, params: { testId, n } }), { anchor: `verdict-${testId}`, code: verdict }),
      item('n', 'details.n', fmt.int(n)),
      number('skipped', 'details.skipped', fmt.int(skipped), skipped),
      number('chi2', 'details.chi2', fmt.num(chi2.value, 3), chi2.value),
      number('df', 'details.df', fmt.int(chi2.df), chi2.df),
      item('critical', 'details.critical', fmt.num(chi2.critical, 3)),
      number('p', 'details.p', fmt.p(chi2.p) + note, chi2.p),
      number('mad', 'details.mad', fmt.num(mad.value, 5), mad.value),
      item('level', 'details.level', BF.madText(dataset.tests[testId]), { anchor: `level-${testId}`, code: mad.level }),
      item('thresholds', 'details.thresholds', mad.thresholds.map((x) => fmt.num(x, testId === 'first2' ? 4 : 3)).join(' | ')),
      number('mad-chance', 'details.madChance', fmt.num(mad.expectedByChance, 5), mad.expectedByChance),
    ];
  }

  function method() {
    const texts = (prefix, keys) => keys.map((key) => BF.t(`${prefix}.${key}`));
    return {
      method: texts('method', ['digits', 'skipped', 'chi2', 'mad', 'madSecond', 'flags', 'verdict', 'minimum']),
      meaning: texts('details', ['pMeaning', 'madMeaning', 'levelNote']),
      formulas: [
        ...TEST_IDS.map((id) => [`test.${id}`, id]),
        ['details.chi2', 'chi2'], ['details.df', 'df'], ['column.mad', 'mad'], ['details.madChance', 'madChance'], ['table.z', 'z'],
      ].map(([label, key]) => ({ label: BF.t(label), text: BF.t(`formula.${key}`) })),
      symbols: BF.t('formula.symbols'),
      limits: texts('limits', ['chance', 'second', 'bounds']),
    };
  }

  // ---- tabuľky ----

  const table = (attrs, caption, heads, rows) => BF.el('table', attrs,
    BF.el('caption', {}, caption),
    BF.el('thead', {}, BF.el('tr', {}, heads.map((text) => BF.el('th', { scope: 'col' }, text)))),
    BF.el('tbody', {}, rows));

  // data-state na riadku: 'exact' vybraná číslica, 'linked' súvisiaca z iného testu (len s linked: true).
  function digitsTable(dataset, testId, { selectedDigit = null, linked = false, onDigit = () => {} } = {}) {
    const { fmt } = BF;
    const pairs = testId === 'first2';
    return table({ 'data-testid': `digits-${testId}` }, BF.t('table.caption', { test: BF.t(`test.${testId}`) }),
      [pairs ? 'table.pair' : 'table.digit', 'table.count', 'table.observed', 'table.expected', 'table.diff', 'table.flag'].map((k) => BF.t(k)),
      dataset.tests[testId].digits.map((d) => {
        const state = BF.chart.selection({ selectedDigit, testId }, d.digit, linked);
        const button = BF.el('button', {
          type: 'button', onclick: () => onDigit(d.digit),
          'data-testid': `digit-${testId}-${d.digit}`, 'data-count': d.count, 'data-flag': d.flag,
          'data-linked': state === 'linked' ? 'true' : null, 'aria-pressed': String(state === 'exact'),
          'aria-label': BF.t(`table.showRows.${testId}`, { digit: String(d.digit) }),
        }, String(d.digit));
        return BF.el('tr', { 'data-flag': d.flag, 'data-state': state },
          BF.el('th', { scope: 'row' }, button),
          [fmt.int(d.count), fmt.pct(d.observed), fmt.pct(d.expected), fmt.pp(d.diff), d.flag ? BF.t(`flag.${d.flag}`) : '']
            .map((text) => BF.el('td', {}, text)));
      }));
  }

  // Poradie riadkov je poradie pridania, preto compare-row-<n> patrí k dataset-<n>.
  const compareTable = (datasets, name = (d) => d.name) => table({ 'data-testid': 'compare-table' }, BF.t('compare.title'),
    ['compare.name', 'compare.count', 'column.verdict'].map((k) => BF.t(k)),
    datasets.map((d, i) => BF.el('tr', { 'data-testid': `compare-row-${i + 1}` },
      BF.el('th', { scope: 'row' }, name(d, i)),
      BF.el('td', {}, BF.fmt.int(d.counts.used)),
      BF.el('td', { 'data-code': d.verdict.code }, BF.t(`verdictShort.${d.verdict.code}`)))));

  const compareDetails = (datasets, testId) => table({ 'data-testid': 'compare-detail-table' },
    `${BF.t('compare.title')}: ${BF.t(`test.${testId}`)}`,
    ['compare.name', 'column.n', 'column.mad', 'column.madChance', 'column.level', 'column.chi2', 'column.p', 'column.verdict'].map((k) => BF.t(k)),
    datasets.map((d, i) => {
      const { n, mad, chi2, verdict } = d.tests[testId];
      const { fmt } = BF;
      return BF.el('tr', { 'data-testid': `compare-detail-row-${i + 1}` },
        BF.el('th', { scope: 'row' }, d.name),
        [fmt.int(n), fmt.num(mad.value, 5), fmt.num(mad.expectedByChance, 5), BF.madText(d.tests[testId]),
          fmt.num(chi2.value, 3), fmt.p(chi2.p), BF.t(`verdictShort.${verdict}`)].map((text) => BF.el('td', {}, text)));
    }));

  // MATH.md, časť 9: najväčšie n je aspoň dvojnásobok najmenšieho.
  function sizesDiffer(datasets, testId) {
    const sizes = datasets.map((d) => d.tests[testId].n);
    const most = Math.max(...sizes);
    return sizes.length > 1 && most > 0 && most >= 2 * Math.min(...sizes);
  }

  // ---- fokus a priebeh ----

  // Nie checkVisibility(): Safari ho má až od verzie 17.4.
  const visible = (node) => node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible';

  function focus(...anchors) {
    for (const anchor of anchors) {
      const node = [...document.querySelectorAll(`[data-testid="${anchor}"]`)].find((n) => visible(n) && !n.disabled);
      if (!node) continue;
      node.focus();
      if (document.activeElement === node) return true;
    }
    return false;
  }

  // Skrytý prvok prehliadač zbaví fokusu až pri ďalšom vykreslení, preto nestačí porovnať s <body>.
  function keepFocus(...anchors) {
    const active = document.activeElement;
    if (active && active !== document.body && visible(active) && !active.disabled) return true;
    return focus(...anchors);
  }

  // Druhý klik dvojkliku. Po prvom sa mohlo na to isté miesto posunúť iné tlačidlo, napríklad na odstránenie
  // ďalšieho súboru. Klávesnica a čítačka majú detail 0; dotyk počet klikov nehlási všade, preto aj čas.
  const DOUBLE_TAP = 400;
  let lastTap = -Infinity;
  function isRepeat(event) {
    const quick = event.pointerType === 'touch' && event.timeStamp - lastTap < DOUBLE_TAP;
    if (event.pointerType === 'touch') lastTap = event.timeStamp;
    return event.detail > 1 || quick;
  }

  function datasetControls(dataset, s, { onSelect = () => {} } = {}) {
    const { name } = dataset;
    const button = (key, onclick, label, text) => BF.el('button',
      { type: 'button', 'data-testid': `dataset-${key}`, onclick, 'aria-label': label === text ? null : label }, text);
    return {
      select: button('select', async () => { await s.setActive(dataset.id); onSelect(); }, BF.t('dataset.select', { name }), name),
      reopen: button('reopen', () => s.reopen(dataset.id), BF.t('dataset.reopenNamed', { name }), BF.t('dataset.reopen')),
      remove: button('remove', async (event) => {
        if (isRepeat(event)) return;
        await s.remove(dataset.id);
        // Tlačidlo zmizlo aj s fokusom; bez neho by čítačka a klávesnica začínali od začiatku stránky.
        keepFocus('dataset-select', 'file-input', 'nav-data');
      }, BF.t('dataset.removeNamed', { name }), BF.t('dataset.remove')),
    };
  }

  // Čo má byť po zmene stavu viditeľné bez ďalšieho kliknutia (SPEC, časť 7, pravidlo 5):
  //   'import'  na rade je iný import      'result'  vyhodnotený alebo zvolený iný dataset
  //   'rows'    načítali sa riadky         'empty'   zmizol posledný dataset          null  zostať
  function next(prev, state) {
    const pending = state.pending[0];
    if (pending && (!prev.pending[0] || prev.pending[0].id !== pending.id)) return 'import';
    if (prev.datasets.length && !state.datasets.length) return 'empty';
    // Po odstránení sa aktivuje sused, ale používateľ zostáva v zozname.
    if (state.activeId !== prev.activeId && state.datasets.length >= prev.datasets.length) return 'result';
    if (state.rows && !prev.rows) return 'rows';
    return null;
  }

  BF.view = {
    value, columnName, sample, summary, notable, mainWarning, counts, warnings, excluded, flags, stats, method,
    digitsTable, compareTable, compareDetails, sizesDiffer, datasetControls, next, focus, keepFocus, isRepeat, cut, example,
  };
})();
