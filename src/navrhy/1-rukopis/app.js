// Rukopis: jeden súvislý článok, ktorý sa napíše z dát. Používa len API z docs/SPEC.md, časť 6.
// Navigácia iba posúva stránku. Základ je Abstrakt s obrázkom 1, details-toggle rozvinie zvyšok článku;
// riadky z dát sú poznámka na okraji pri obrázku 1.
(function () {
  'use strict';
  const BF = globalThis.BF;
  const { el, fill, view, bind, t, fmt } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const FIGURE = { first: 1, second: 2, first2: 3 };
  const MANY = 12;         // od toľkých nápadných číslic diskusia uvedie len ich počet

  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name, root = document) => root.querySelector(`[data-part="${name}"]`);
  const section = (id) => document.querySelector(`[data-test="${id}"]`);

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s);
  const details = bind.details(document, s, { onToggle: showParts });
  const parts = [
    bind.intro(document, s, { chart: { height: 190 } }), bind.samples(document, s), bind.lang(document, s), bind.status(document, s), bind.notices(document, s),
    bind.input(document, s), bind.import(document, s), bind.rows(document, s, { render: rowsList }), details,
    bind.exports(document, s), compare, bind.explain(document, s),
  ];

  let prev = s.state;
  let drawn = {};          // stav, z ktorého je článok práve napísaný

  // ---- pohyb v článku ----

  const entries = [...document.querySelectorAll('[data-goto]')];

  // Metódy, Výsledky a Diskusia sú v obsahu, len keď sú rozvinuté.
  function showParts(open) {
    for (const entry of entries) if (entry.matches('.wide')) entry.hidden = !open;
    if (open) get('details-toggle').scrollIntoView();      // rozvinutý text by inak začal až pod okrajom okna
    markCurrent();
  }

  function go(id) {
    const target = document.getElementById(id);
    target.scrollIntoView();
    markCurrent();
  }

  // Obsah ukazuje časť, ktorej začiatok je najbližšie nad hornou tretinou okna.
  function markCurrent() {
    const line = window.innerHeight / 3;
    let current = null;
    for (const entry of entries) {
      const node = document.getElementById(entry.dataset.goto);
      if (node.getClientRects().length && node.getBoundingClientRect().top <= line) current = entry;
    }
    // Úzky obsah má len štyri položky, časti výsledku v ňom zastupuje Abstrakt.
    if (current && !current.getClientRects().length) current = get('nav-result');
    for (const entry of entries) {
      if (entry === current) entry.setAttribute('aria-current', 'true');
      else entry.removeAttribute('aria-current');
    }
  }
  let queued = false;
  function onScroll() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; markCurrent(); });
  }
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll);

  for (const entry of entries) {
    entry.addEventListener('click', () => {
      go(entry.dataset.goto);
      // Klávesnica a čítačka pokračujú od nadpisu časti, nie od ďalšej položky obsahu.
      document.querySelector(`#${entry.dataset.goto} h2`).focus({ preventScroll: true });
    });
  }
  for (const id of TESTS) {
    get(`test-${id}`).addEventListener('click', () => { s.setTest(id); section(id).scrollIntoView(); });
  }
  get('another-file').addEventListener('click', () => {
    part('input').scrollIntoView();
    view.focus('file-input');
  });

  // ---- drobnosti sadzby ----

  // Číslo tabuľky vypíše CSS pred názvom; názvy tabuliek z jadra sa tým nemenia.
  const numbered = (node, n) => node.style.setProperty('--number', `"${t('ui.table', { n: String(n) })}\u00a0"`);
  const caption = (node, n, text) => fill(node, el('b', {}, t('ui.figure', { n: String(n) })), ' ', text);

  // Vzorec: premenné kurzívou, dolný index ako <sub>.
  const formula = (text) => text.split(/(ᵢ|(?<![A-Za-zÀ-ž])[A-Za-z](?![A-Za-zÀ-ž]))/u).map((x, i) => (
    i % 2 ? (x === 'ᵢ' ? el('sub', {}, 'i') : el('i', {}, x)) : x));
  const equation = (key, n) => el('p', { class: 'equation' }, el('span', {}, formula(t(key))), el('span', {}, `(${n})`));

  // Hodnota sa od svojho znaku nesmie odtrhnúť na ďalší riadok.
  const solid = (text) => text.replace(/ ([=<>]) /g, '\u00a0$1\u00a0');

  const where = (d) => (d.columnLabel ? t('ui.where.label', { label: view.cut(d.columnLabel) }) : t('ui.where.letter', { letter: d.columnLetter }));

  // ---- riadky z dát ako poznámka ----

  function rowsList(dataset, { items }) {
    return [
      el('p', { class: 'rows-head', 'aria-hidden': 'true' }, el('span', {}, t('rows.row')), el('span', {}, t('rows.value'))),
      el('ol', {}, items.map(({ row, raw, cells }) => el('li', { 'data-testid': 'rows-item', 'data-row': row },
        el('span', { class: 'row-no' }, String(row)), ' ',
        el('span', { class: 'row-body' }, el('strong', {}, fmt.cell(raw)),
          cells.map((cell, i) => (fmt.cell(cell) === '' ? null
            : el('span', { class: 'row-cell' }, ' ', el('i', {}, dataset.columns[i]), ` ${fmt.cell(cell)}`))))))),
    ];
  }

  // ---- Dáta ----

  function renderSamples() {
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', {},
      el('button', { type: 'button', class: 'plain', 'data-testid': `sample-${x.id}`, 'aria-describedby': `sample-${x.id}-info`,
        onclick: async () => {
          await s.addSample(x.id);
          // Ukážka, ktorá už bola zobrazená, stav nezmení.
          if (s.state.datasets.some((d) => d.sampleId === x.id)) go('view-result');
        } }, x.name),
      el('p', { id: `sample-${x.id}-info` }, x.short, ', ', el('i', {}, x.kind)))));
  }

  function renderDatasets({ datasets, activeId }) {
    part('listing').hidden = !datasets.length;
    fill(part('listing'), datasets.length ? el('table', { class: 'data' },
      el('caption', {}, t('ui.data.caption')),
      el('thead', {}, el('tr', {}, ['compare.name', 'compare.count', 'column.verdict'].map((k) => el('th', { scope: 'col' }, t(k))))),
      el('tbody', {}, datasets.map((d, i) => {
        const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => go('view-result') });
        const active = d.id === activeId;
        for (const button of [select, reopen, remove]) button.classList.add('plain');
        if (active) select.setAttribute('aria-current', 'true');
        return el('tr', { 'data-testid': `dataset-${i + 1}`, class: active ? 'active' : null },
          el('th', { scope: 'row' }, select,
            el('p', { class: 'small' }, where(d), d.sheetName ? t('ui.where.sheet', { sheet: d.sheetName }) : '', '. ',
              active ? `${t('ui.data.shown')}.` : ''),
            el('p', { class: 'row-actions' }, reopen, ' ', remove)),
          el('td', {}, fmt.int(d.counts.used)), el('td', {}, t(`verdictShort.${d.verdict.code}`)));
      }))) : null);
    fill(part('toggles'), datasets.map((d, i) => el('li', {}, el('label', {}, compare.toggle(d, i + 1), el('span', {}, d.name)))));
  }

  // Názov článku: bez dát má prázdne miesto, počas importu v ňom už stojí názov súboru.
  function renderTitle(dataset, pending) {
    const name = dataset || pending;
    fill(part('title'), t('ui.heading.before'),
      name ? t('ui.heading.name', { name: view.cut(name.name) }) : el('span', { class: 'blank', 'aria-hidden': 'true' }),
      t('ui.heading.after'));
    part('byline').hidden = !dataset;
    fill(part('byline'), dataset ? t('ui.byline', {
      where: where(dataset), sheet: dataset.sheetName ? t('ui.where.sheet', { sheet: dataset.sheetName }) : '',
      n: dataset.counts.used, date: fmt.date(new Date()) }) : null);
    document.title = dataset ? t('ui.titleWith', { name: dataset.name }) : t('ui.title');
  }

  // ---- článok ----

  // Kotva základu, ktorá je v HTML napevno.
  function put(name, item) {
    const node = get(name);
    node.hidden = !item;
    fill(node, item && item.text);
    if (item && item.value !== undefined) node.setAttribute('data-value', item.value);
    if (item && item.code) node.setAttribute('data-code', item.code);
  }

  function renderAbstract(dataset) {
    const { verdict, one, used, warning, note } = view.summary(dataset);
    fill(part('result-name'), dataset.name);
    get('verdict').setAttribute('data-code', verdict.code);
    fill(get('verdict'), el('h3', {}, verdict.short), el('p', {}, verdict.text));
    put('result-one', one);
    put('count-used', used);
    put('main-warning', warning);
    put('result-note', note);
    fill(part('figure-first'), t('ui.figure', { n: String(FIGURE.first) }));
  }

  function renderFull(dataset) {
    const { before, main, after } = BF.verdictText(dataset);
    fill(get('verdict-text'), [...before, main, ...after].map((x) => el('p', {}, x)));
    const warnings = view.warnings(dataset);
    fill(part('warnings'), warnings.length ? [el('ul', {}, warnings.map((x) => view.value(x, 'li'))), el('p', { class: 'small' }, t('warnings.heuristic'))]
      : el('p', {}, t('warnings.none')));
    fill(part('counts'), view.counts(dataset).filter((x) => x.key !== 'used')
      .map((x) => el('div', {}, el('dt', {}, x.label), view.value(x, 'dd'))));
  }

  function renderMethods(dataset, tab) {
    const { total, used } = dataset.counts;
    fill(part('methods'),
      el('p', {}, t('ui.methods.data', { total, used }), ' ',
        dataset.excluded.length ? t('ui.methods.excluded', { tab: String(tab.excluded) }) : t('excluded.none')),
      el('p', {}, t('ui.methods.law')), equation('formula.first', 1),
      el('p', {}, t('ui.methods.chi2')), equation('formula.chi2', 2),
      el('p', {}, t('ui.methods.mad')), equation('formula.mad', 3),
      el('p', {}, formula(t('formula.symbols'))));
    const list = view.excluded(dataset);
    fill(part('excluded'), list.length ? el('table', { class: 'excluded' },
      el('caption', {}, t('excluded.title')),
      el('thead', {}, el('tr', {}, ['reason', 'count', 'examples'].map((k) => el('th', { scope: 'col' }, t(`excluded.${k}`))))),
      el('tbody', {}, list.map((x) => el('tr', { 'data-testid': x.anchor, 'data-value': x.value },
        el('th', { scope: 'row' }, x.label), el('td', {}, x.text), el('td', {}, x.examples.join('; ')))))) : null);
    if (list.length) numbered(part('excluded'), tab.excluded);
  }

  function renderOverview(dataset, testId, tab) {
    fill(part('results-lead'), t('ui.results.lead', { tab: String(tab.overview) }));
    numbered(document.querySelector('.overview'), tab.overview);
    for (const id of TESTS) {
      const button = get(`test-${id}`);
      const { n, mad, chi2, verdict } = dataset.tests[id];
      button.setAttribute('aria-pressed', String(id === testId));
      [fmt.int(n), fmt.num(mad.value, 5), fmt.p(chi2.p), t(`verdictShort.${verdict}`)]
        .forEach((text, i) => fill(button.closest('tr').children[i + 1], text));
    }
    fill(part('png-note'), t('ui.export.png', { fig: String(FIGURE[testId]), test: t(`testInline.${testId}`), tab: String(tab.overview) }));
  }

  function renderTest(dataset, id, state, tab) {
    const root = section(id);
    const { selectedDigit } = state;
    const items = Object.fromEntries(view.stats(dataset, id).map((x) => [x.key, x]));
    const { n, chi2 } = dataset.tests[id];
    fill(part('prose', root), view.value(items.verdict), ' ',
      n ? [solid(t('ui.results.stats', { chi2: items.chi2.text, df: items.df.text, mad: items.mad.text, level: items.level.text, n,
        p: chi2.reliable ? fmt.pText(chi2.p) : `${fmt.pText(chi2.p)} (${t('details.unreliable')})` })), ' '] : null,
      t('ui.results.refs', { fig: String(FIGURE[id]), tab: String(tab[id]) }));

    const onDigit = (digit) => s.selectDigit(id, digit);
    if (id === 'first') {
      BF.chart.mount(get('chart-first'), { kind: 'digits', dataset, testId: 'first', selectedDigit }, { simple: true, height: 330, onDigit });
    } else {
      caption(root.querySelector('figcaption'), FIGURE[id], t('ui.figure.digits', { test: t(`test.${id}`) }));
      BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit }, { onDigit });
    }
    fill(part('table', root), view.digitsTable(dataset, id, { selectedDigit, onDigit }));
    numbered(part('table', root), tab[id]);

    const { message, items: flagged } = view.flags(dataset, id);
    const flags = part('flags', root);
    flags.classList.toggle('long', flagged.length > MANY);
    if (flagged.length > MANY) flags.setAttribute('tabindex', '0');
    else flags.removeAttribute('tabindex');
    fill(flags, el('h4', {}, t('flags.title')), el('p', {}, message),
      flagged.length ? el('ul', {}, flagged.map((x) => el('li', { 'data-flag': x.flag }, x.text, el('span', {}, ` ${x.direction}`)))) : null);
  }

  function renderStats(dataset) {
    const columns = TESTS.map((id) => view.stats(dataset, id).filter((x) => x.key !== 'verdict'));
    const { method, meaning, formulas, symbols, limits } = view.method();
    const list = (texts) => el('ul', {}, texts.map((x) => el('li', {}, x)));
    fill(part('stats'),
      el('div', { class: 'frame', tabindex: '0', role: 'region', 'aria-label': t('details.title') }, el('table', { class: 'stats' },
        el('thead', {}, el('tr', {}, el('td', {}), TESTS.map((id) => el('th', { scope: 'col' }, t(`test.${id}`))))),
        el('tbody', {}, columns[0].map((x, i) => el('tr', {}, el('th', { scope: 'row' }, x.label),
          columns.map((c) => el('td', {}, view.value(c[i])))))))),
      meaning.map((x) => el('p', {}, x)),
      el('h4', {}, t('formula.title')),
      el('dl', { class: 'formulas' }, formulas.map((x) => el('div', {}, el('dt', {}, x.label), el('dd', {}, x.text)))),
      el('p', {}, symbols),
      el('h4', {}, t('method.title')), list(method),
      el('h4', {}, t('limits.title')), list(limits));
  }

  function renderDiscussion(dataset) {
    const { orders, spread90 } = dataset.summary;
    const digits = (id) => {
      const { n } = dataset.tests[id];
      if (n < BF.stats.TESTS[id].minN) return t('ui.discussion.few');
      const { items } = view.flags(dataset, id);
      if (!items.length) return t('ui.discussion.none');
      return items.length > MANY ? t('ui.discussion.many', { n: items.length }) : items.map((x) => x.digit).join(', ');
    };
    const list = TESTS.map((id) => t('ui.discussion.flagsItem', { test: t(`testInline.${id}`), digits: digits(id) })).join('; ');
    fill(part('discussion'),
      el('p', {}, t('ui.discussion.range', { orders: fmt.num(orders, 1), spread: fmt.num(spread90, 1) }), ' ', t('explain.askBounds')),
      el('p', {}, t('ui.discussion.flags', { list }), ' ', t('ui.discussion.meaning')),
      el('p', {}, t('limits.chance')));
  }

  // Číslujú sa len tabuľky v rozvinutej časti, a to podľa toho, ktoré v nej naozaj sú.
  function tableNumbers(dataset) {
    let n = 0;
    const tab = {};
    if (dataset.excluded.length) tab.excluded = ++n;
    for (const key of ['overview', ...TESTS]) tab[key] = ++n;
    return tab;
  }

  function renderArticle(state, changed) {
    const dataset = state.datasets.find((d) => d.id === state.activeId);
    get('view-result').hidden = !dataset;
    get('nav-result').disabled = !dataset;
    if (!dataset) {
      // Skrytý článok nesmie držať texty odstránených dát.
      for (const node of [get('verdict'), get('verdict-text'), get('result-one'), get('count-used'), get('main-warning'),
        ...['result-name', 'counts', 'warnings', 'methods', 'excluded', 'discussion', 'stats'].map((x) => part(x))]) fill(node);
      get('verdict').removeAttribute('data-code');
      for (const id of TESTS) {
        const root = section(id);
        for (const name of ['prose', 'flags', 'table']) fill(part(name, root));
        part('flags', root).removeAttribute('data-testid');
      }
      return;
    }
    const tab = tableNumbers(dataset);
    if (changed('lang', 'activeId', 'datasets')) {
      renderAbstract(dataset);
      renderFull(dataset);
      renderMethods(dataset, tab);
      renderStats(dataset);
      renderDiscussion(dataset);
    }
    renderOverview(dataset, state.testId, tab);
    for (const id of TESTS) {
      if (changed('lang', 'activeId', 'datasets', 'selectedDigit')) renderTest(dataset, id, state, tab);
      // Nápadné číslice sú pri každom teste; spoločnú kotvu má ten, ktorý je zvolený.
      if (id === state.testId) part('flags', section(id)).setAttribute('data-testid', 'flags');
      else part('flags', section(id)).removeAttribute('data-testid');
    }
  }

  function render(state) {
    const target = view.next(prev, state);
    prev = state;
    const changed = (...keys) => keys.some((k) => drawn[k] !== state[k]);
    parts.forEach((p) => p.update(state));
    get('intro-card').hidden = part('input').hidden = state.pending.length > 0;
    if (changed('lang')) renderSamples();
    if (changed('lang', 'datasets', 'activeId')) renderDatasets(state);
    if (changed('lang', 'datasets', 'activeId', 'pending')) {
      const pending = state.datasets.length ? null : state.pending[0];
      renderTitle(state.datasets.find((d) => d.id === state.activeId), pending);
    }
    if (changed('lang', 'datasets', 'activeId', 'testId', 'selectedDigit')) renderArticle(state, changed);
    drawn = state;

    if (target === 'import') get('import-panel').scrollIntoView();
    if (target === 'empty') go('data');
    if (target === 'result') go('view-result');
    if (target === 'rows') get('rows-panel').scrollIntoView({ block: 'nearest' });
    onScroll();
  }

  render(s.state);
})();
