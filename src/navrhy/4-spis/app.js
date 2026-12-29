// Rozhranie návrhu Spis: spis s dvoma záložkami, v podrobnostiach cesta od číslice s najväčším rozdielom k riadkom dát.
(function () {
  'use strict';
  const BF = globalThis.BF;
  const { el, fill, view, bind, fmt } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const AREAS = ['data', 'result', 'compare', 'explain'];
  const TABS = ['tab-summary', 'details-toggle'];
  const phone = matchMedia('(max-width: 600px)');     // zhodné so style.css
  const BIG_CARDS = 12;          // pri 90 dvojiciach sú ďalšie už len malé lístky

  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name) => document.querySelector(`[data-part="${name}"]`);

  const s = BF.createSession({ onChange: render });
  // Spisy položené vedľa seba sú zároveň tabuľkou porovnania, preto ich kreslí návrh.
  const compare = bind.compare(document, s, { table: false });
  // Druhá záložka je details-toggle: klik ju otvorí, zatvára ju Zhrnutie.
  const details = bind.details(document, s, { closeClass: null, keepOpen: true, hide: 'details.show', onToggle: syncTabs });
  const parts = [
    bind.intro(document, s, { chart: { get height() { return phone.matches ? null : 230; } } }), bind.samples(document, s), bind.lang(document, s), bind.status(document, s), bind.notices(document, s),
    bind.input(document, s), bind.import(document, s), bind.rows(document, s, { render: ledger }), details,
    bind.exports(document, s), compare, bind.explain(document, s),
  ];

  let prev = s.state;
  let drawn = null;              // stav, z ktorého je stránka vykreslená
  let opener = null;             // kotva číslice, ktorá otvorila riadky; tam sa po zavretí vráti fokus

  const activeOf = (state) => state.datasets.find((d) => d.id === state.activeId);

  // ---- navigácia ----

  function go(area) {
    for (const x of AREAS) {
      get(`view-${x}`).hidden = x !== area;
      if (x === area) get(`nav-${x}`).setAttribute('aria-current', 'page');
      else get(`nav-${x}`).removeAttribute('aria-current');
    }
  }

  // Začiatok obsahu do záberu, len ak v ňom nie je. Kde sa zmestí aj hlavička s navigáciou, ukáže sa s ňou.
  function bringUp(node) {
    const { top } = node.getBoundingClientRect();
    const near = innerHeight * 0.2;
    if (top >= 0 && top <= near) return;
    if (top + scrollY <= near) scrollTo(0, 0);
    else node.scrollIntoView();
  }

  function syncTabs(open) {
    part('summary').hidden = open;
    get('tab-summary').setAttribute('aria-selected', String(!open));
    get('details-toggle').setAttribute('aria-selected', String(open));
    if (open) get('tab-summary').setAttribute('data-reveals', 'verdict result-* chart-first bar-first-* main-warning');
    else get('tab-summary').removeAttribute('data-reveals');
  }

  for (const x of AREAS) get(`nav-${x}`).addEventListener('click', () => { go(x); bringUp(get(`view-${x}`)); });
  get('tab-summary').addEventListener('click', () => details.set(false));
  TABS.forEach((x, i) => {
    get(x).addEventListener('click', () => bringUp(part('case')));
    get(x).addEventListener('keydown', (event) => {
      const next = { ArrowRight: 1 - i, ArrowDown: 1 - i, ArrowLeft: 1 - i, ArrowUp: 1 - i, Home: 0, End: 1 }[event.key];
      if (next === undefined) return;
      event.preventDefault();
      get(TABS[next]).click();
      get(TABS[next]).focus({ preventScroll: true });
    });
  });
  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));
  const toInput = () => {
    go('data');
    view.focus('file-input');
    bringUp(get('drop-zone'));
  };
  part('to-data').addEventListener('click', toInput);
  get('another-file').addEventListener('click', toInput);
  part('switch-select').addEventListener('change', (event) => s.setActive(event.target.value));

  async function openRows(testId, digit, from) {
    opener = `${from}-${testId}-${digit}`;
    await s.selectDigit(testId, digit);
    const chosen = s.state.selectedDigit;
    // Aj keď bola číslica už vybraná a stav sa nezmenil.
    if (!chosen || chosen.testId !== testId || chosen.digit !== digit) return;
    get('rows-panel').focus({ preventScroll: true });
    get('rows-panel').scrollIntoView();
  }

  // ---- stopy ----

  // Číslice od najväčšieho rozdielu; pri zhode rozhodne menšia číslica.
  const ranked = (dataset, testId) => dataset.tests[testId].digits.filter((d) => d.diff !== null)
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff) || a.digit - b.digit);

  const width = (share, most) => ({ width: `${(100 * share) / most}%` });
  const compareBars = (d, most) => el('span', { class: 'bars' },
    [['observed', 'ui.observedShort'], ['expected', 'ui.expectedShort']].map(([key, label]) => el('span', { class: 'bar-line' },
      el('span', { class: 'bar-name' }, BF.t(label)),
      el('span', { class: 'bar-track' }, el('span', { class: `bar-${key}`, style: width(d[key], most) })),
      el('span', { class: 'bar-value' }, fmt.pct(d[key])))));

  const mostOf = (digits) => Math.max(...digits.flatMap((d) => [d.observed, d.expected]));

  function card(testId, d, most) {
    return el('button', { type: 'button', class: 'trace', 'data-flag': d.flag, 'data-testid': `trace-${testId}-${d.digit}`,
      onclick: () => openRows(testId, d.digit, 'trace') },
    el('span', { class: 'trace-digit' }, String(d.digit)),
    el('span', { class: 'trace-main' },
      el('span', { class: 'trace-diff' }, fmt.pp(d.diff)),
      d.flag ? el('span', { class: 'trace-flag' }, BF.t(`flag.${d.flag}`)) : null),
    compareBars(d, most),
    el('span', { class: 'trace-count' }, BF.t('rows.total', { n: d.count })));
  }

  function renderTraces(dataset, testId) {
    const list = ranked(dataset, testId);
    const most = list.length ? mostOf(list) : 1;
    const few = dataset.tests[testId].n < BF.stats.TESTS[testId].minN;
    const notable = !few && list.some((d) => d.flag);
    fill(part('traces-title'), BF.t(notable ? 'ui.topTitle' : 'ui.topTitleCalm'));
    fill(part('traces-hint'), BF.t(few ? 'ui.topHintFew' : !notable ? 'ui.topHintCalm' : testId === 'first' ? 'ui.topHint' : 'ui.topHintTest'),
      notable ? ` ${BF.t('ui.lookFor')}` : null, ` ${BF.t('ui.ppNote')}`);
    fill(part('traces'), list.length
      ? list.slice(0, BIG_CARDS).map((d) => card(testId, d, most))
      : el('p', { class: 'memo' }, BF.t('ui.noTraces')));
    const rest = list.slice(BIG_CARDS);
    fill(part('more-traces'), rest.length ? [
      el('h4', {}, BF.t('ui.moreTraces')),
      el('div', { class: 'chips' }, rest.map((d) => el('button', { type: 'button', class: 'chip', 'data-flag': d.flag,
        'data-testid': `trace-${testId}-${d.digit}`, onclick: () => openRows(testId, d.digit, 'trace'),
        'aria-label': `${BF.t('table.showRows.first2', { digit: String(d.digit) })}, ${fmt.pp(d.diff)}${d.flag ? `, ${BF.t(`flag.${d.flag}`)}` : ''}` },
      el('strong', {}, String(d.digit)), ` ${fmt.pp(d.diff)}`))),
    ] : null);
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), items.length
      ? el('ul', { class: 'notes' }, items.map((x) => el('li', {}, `${x.text} – ${x.direction}`))) : null);
  }

  // ---- riadky ----

  // Miesto platných číslic v zápise, len na zvýraznenie. Ak zápis nesedí s vybranou číslicou (napr. 1E5), nezvýrazní sa nič.
  function markDigits(text, { testId, digit }) {
    const start = text.search(/[1-9]/);
    if (start < 0) return text;
    const next = text.slice(start + 1).search(/\d/);
    const second = next < 0 ? -1 : start + 1 + next;
    const places = { first: [start], second: [second], first2: [start, second] }[testId];
    if (places.includes(-1) || places.map((i) => text[i]).join('') !== String(digit)) return text;
    return [...places.map((at, i) => [text.slice(i ? places[i - 1] + 1 : 0, at), el('mark', {}, text[at])]),
      text.slice(places.at(-1) + 1)];
  }

  function ledger(dataset, rows) {
    const heads = [BF.t('rows.row'), dataset.columnLabel || BF.t('rows.value'), ...dataset.columns];
    return el('table', {},
      el('thead', {}, el('tr', {}, heads.map((text) => el('th', { scope: 'col' }, text)))),
      el('tbody', {}, rows.items.map((item) => el('tr', { 'data-testid': 'rows-item', 'data-row': item.row },
        el('th', { scope: 'row' }, String(item.row)),
        el('td', { class: 'raw' }, markDigits(fmt.cell(item.raw), rows)),
        item.cells.map((cell) => el('td', {}, fmt.cell(cell)))))));
  }

  // ---- zhrnutie a podrobnosti ----

  // Kotva s jednou hodnotou, ktorá je v HTML napevno.
  function put(name, item) {
    const node = get(name);
    node.hidden = !item;
    fill(node, item && item.text);
    if (item && item.value !== undefined) node.setAttribute('data-value', item.value);
    if (item && item.code) node.setAttribute('data-code', item.code);
  }

  function renderSummary(dataset, selectedDigit) {
    const { verdict, one, used, warning, note } = view.summary(dataset);
    get('verdict').setAttribute('data-code', verdict.code);
    fill(get('verdict'), el('h3', { class: 'stamp', 'data-code': verdict.code }, verdict.short), el('p', {}, verdict.text));
    put('result-one', one);
    put('count-used', used);
    put('main-warning', warning);
    put('result-note', note);
    BF.chart.mount(get('chart-first'), { kind: 'digits', dataset, testId: 'first', selectedDigit },
      { simple: true, get height() { return phone.matches ? 300 : 370; }, onDigit: (digit) => openRows('first', digit, 'bar') });
  }

  const rowsOf = (items) => items.map((x) => el('div', {}, el('dt', {}, x.label), view.value(x, 'dd')));

  function renderDetails(dataset, { testId, selectedDigit }) {
    renderTraces(dataset, testId);
    for (const id of TESTS) {
      get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
      const section = document.querySelector(`[data-test="${id}"]`);
      section.hidden = id !== testId;
      if (section.hidden) continue;
      if (id !== 'first') {
        BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit }, { onDigit: (digit) => openRows(id, digit, 'bar') });
      }
      fill(section.lastElementChild, view.digitsTable(dataset, id, { selectedDigit, onDigit: (digit) => openRows(id, digit, 'digit') }));
    }
    fill(part('stats'), rowsOf(view.stats(dataset, testId)));

    const { before, main, after } = BF.verdictText(dataset);
    fill(get('verdict-text'), before.map((x) => el('p', {}, x)), el('p', { class: 'verdict-main' }, main), after.map((x) => el('p', {}, x)));
    const warnings = view.warnings(dataset);
    fill(part('warnings'), warnings.map((x) => view.value(x, 'li')));
    fill(part('warnings-note'), BF.t(warnings.length ? 'warnings.heuristic' : 'warnings.none'));
    fill(part('counts'), rowsOf(view.counts(dataset).filter((x) => x.key !== 'used')));
    fill(part('excluded'), dataset.excluded.length
      ? el('ul', { class: 'notes' }, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
        el('strong', {}, `${x.label}: ${x.text}`), el('span', { class: 'muted' }, ` ${x.examples.join('; ')}`))))
      : el('p', { class: 'muted' }, BF.t('excluded.none')));
  }

  // Metodika nezávisí od dát, len od jazyka.
  function renderMethod() {
    const texts = view.method();
    const paragraphs = (list) => list.map((x) => el('p', {}, x));
    fill(part('meaning'), paragraphs(texts.meaning));
    fill(part('formulas'), el('dl', { class: 'form' }, texts.formulas.map((x) => el('div', {}, el('dt', {}, x.label), el('dd', {}, x.text)))),
      el('p', { class: 'muted' }, texts.symbols));
    fill(part('method'), [['method.title', texts.method], ['limits.title', texts.limits]].map(([title, list]) =>
      el('section', {}, el('h3', {}, BF.t(title)), paragraphs(list))));
  }

  function clearResult() {
    for (const name of ['result-name', 'result-column', 'traces-title', 'traces-hint', 'traces', 'more-traces', 'stats', 'warnings', 'warnings-note',
      'counts', 'excluded']) fill(part(name));
    for (const name of ['verdict', 'verdict-text', 'flags']) fill(get(name));
    for (const name of ['result-one', 'count-used', 'main-warning', 'result-note']) put(name, null);
    for (const id of TESTS) document.querySelector(`[data-test="${id}"]`).hidden = true;
  }

  function renderResult(state) {
    const dataset = activeOf(state);
    if (!dataset) { clearResult(); return; }
    fill(part('result-name'), dataset.name);
    fill(part('result-column'), `${[dataset.sheetName, view.columnName(dataset)].filter(Boolean).join(' / ')}. `);
    part('switch').hidden = state.datasets.length < 2;
    fill(part('switch-select'), state.datasets.map((d) => el('option', { value: d.id }, d.name)));
    part('switch-select').value = dataset.id;
    renderSummary(dataset, state.selectedDigit);
    renderDetails(dataset, state);
  }

  // ---- spisy v zásuvke a porovnanie ----

  function renderSamples() {
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', { class: 'folder' },
      el('button', { type: 'button', class: 'folder-tab', 'data-testid': `sample-${x.id}`, 'aria-describedby': `ukazka-${x.id}`,
        onclick: async () => {
          await s.addSample(x.id);
          const active = activeOf(s.state);
          if (active && active.sampleId === x.id) showResult();       // už aktívna ukážka stav nezmení
        } }, x.name),
      el('div', { class: 'folder-body', id: `ukazka-${x.id}` },
        el('p', { class: 'kind' }, x.kind), el('p', {}, x.short)))));
  }

  const smallStamp = (code) => el('span', { class: 'stamp stamp-small', 'data-code': code }, BF.t(`verdictShort.${code}`));

  function renderDatasets({ datasets }) {
    part('filed').hidden = !datasets.length;
    fill(part('datasets'), datasets.map((d, i) => {
      const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: showResult });
      select.classList.add('folder-tab');
      reopen.classList.add('btn');
      remove.classList.add('btn');
      return el('li', { class: 'folder', 'data-testid': `dataset-${i + 1}` }, select,
        el('div', { class: 'folder-body' },
          el('p', {}, BF.t('ui.meta', { column: view.columnName(d), numbers: BF.t('count.numbers', { n: d.counts.used }) })),
          smallStamp(d.verdict.code),
          el('div', { class: 'buttons' }, reopen, remove)));
    }));
  }

  // Spisy vedľa seba: názov so zaškrtnutím, počet čísel a záver.
  function renderCompared({ datasets }) {
    fill(get('compare-table'), datasets.length < 2 ? null : datasets.map((d, i) => el('li', { class: 'folder', 'data-testid': `compare-row-${i + 1}` },
      el('label', { class: 'folder-tab check' }, compare.toggle(d, i + 1), el('span', {}, d.name)),
      el('div', { class: 'folder-body' }, el('p', {}, BF.t('count.numbers', { n: d.counts.used })), smallStamp(d.verdict.code)))));
  }

  // ---- vykreslenie ----

  function showResult() {
    go('result');
    details.set(false);
    bringUp(part('case'));
    view.keepFocus('verdict');
  }

  function render(state) {
    const target = view.next(prev, state);
    const closed = prev.selectedDigit && !state.selectedDigit && prev.activeId === state.activeId;
    prev = state;
    parts.forEach((p) => p.update(state));
    const changed = (...keys) => !drawn || keys.some((k) => drawn[k] !== state[k]);
    if (changed('lang')) { renderSamples(); renderMethod(); }
    if (changed('lang', 'datasets')) renderDatasets(state);
    if (changed('lang', 'datasets', 'compareIds')) renderCompared(state);
    if (changed('lang', 'datasets', 'activeId', 'testId', 'selectedDigit')) renderResult(state);
    document.body.toggleAttribute('data-loaded', state.datasets.length > 0);
    get('nav-result').disabled = !state.datasets.length;
    part('compare-none').hidden = state.datasets.length > 1;
    get('intro-card').hidden = part('input').hidden = state.pending.length > 0;
    drawn = state;

    if (target === 'import') {
      go('data');
      bringUp(get('import-panel'));
      if (!view.keepFocus()) part('import-heading').focus({ preventScroll: true });
    }
    if (target === 'empty') go('data');
    if (target === 'result') showResult();
    if (target === 'rows') get('rows-panel').scrollIntoView();
    if (closed) view.focus(opener, 'details-toggle');
  }

  syncTabs(false);
  go('data');
  render(s.state);
})();
