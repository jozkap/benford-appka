// Rozhranie návrhu Spis: spis so záložkami, cesta od číslice s najväčším rozdielom k riadkom dát.
(function () {
  'use strict';
  const BF = globalThis.BF;
  const { el, fill, view, bind, fmt } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const AREAS = ['data', 'result', 'compare', 'explain'];
  const TABS = ['summary', 'traces', 'records', 'protocol'];
  const BIG_CARDS = 12;          // pri 90 dvojiciach sú ďalšie už len malé lístky

  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name) => document.querySelector(`[data-part="${name}"]`);
  const panel = (name) => document.querySelector(`[data-panel="${name}"]`);

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s);
  const parts = [
    bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s, { render: ledger }), bind.details(document),
    bind.exports(document, s), compare, bind.explain(document, s),
  ];

  let prev = s.state;
  let drawn = null;              // stav, z ktorého je stránka vykreslená
  let tab = 'summary';
  let cameFrom = 'traces';       // záložka, z ktorej sa otvorili riadky; tam sa po zavretí vráti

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

  function openTab(name) {
    if (name === 'records' && tab !== 'records') cameFrom = tab;
    tab = name;
    for (const x of TABS) {
      panel(x).hidden = x !== name;
      get(`tab-${x}`).setAttribute('aria-selected', String(x === name));
    }
    bringUp(part('case'));
  }

  for (const x of AREAS) get(`nav-${x}`).addEventListener('click', () => { go(x); bringUp(get(`view-${x}`)); });
  TABS.forEach((x, i) => {
    const node = get(`tab-${x}`);
    node.addEventListener('click', () => openTab(x));
    node.addEventListener('keydown', (event) => {
      const last = TABS.length - 1;
      const to = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: last }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const next = TABS[to < 0 ? last : to > last ? 0 : to];
      openTab(next);
      get(`tab-${next}`).focus();
    });
  });
  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));
  const toTab = (name) => () => { openTab(name); get(`tab-${name}`).focus(); };
  part('all-traces').addEventListener('click', () => { s.setTest('first'); toTab('traces')(); });
  part('to-traces').addEventListener('click', toTab('traces'));
  part('to-data').addEventListener('click', () => { go('data'); view.focus('file-input'); });
  part('switch-select').addEventListener('change', (event) => s.setActive(event.target.value));
  get('compare-test').addEventListener('change', () => renderToggles(s.state));

  async function openRows(testId, digit) {
    await s.selectDigit(testId, digit);
    const chosen = s.state.selectedDigit;
    // Tá istá číslica dvakrát alebo výber z inej záložky: riadky sa ukážu vždy.
    if (chosen && chosen.testId === testId && chosen.digit === digit) {
      openTab('records');
      // Bez posunu: vysoký panel by si prehliadač zarovnal hore a nadpis by zakryl pás záložiek.
      if (!view.keepFocus()) get('rows-panel').focus({ preventScroll: true });
    }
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
  const countText = (d) => BF.t('rows.total', { n: d.count });

  // Kotvu má len lístok v Stopách, skratky v Zhrnutí nie: kotva smie byť v stránke raz.
  function card(testId, d, most, anchored = true) {
    return el('button', { type: 'button', class: 'trace', 'data-flag': d.flag, onclick: () => openRows(testId, d.digit),
      'data-testid': anchored ? `trace-${testId}-${d.digit}` : null },
    el('span', { class: 'trace-digit' }, String(d.digit)),
    el('span', { class: 'trace-main' },
      el('span', { class: 'trace-diff' }, fmt.pp(d.diff)),
      d.flag ? el('span', { class: 'trace-flag' }, BF.t(`flag.${d.flag}`)) : null),
    compareBars(d, most),
    el('span', { class: 'trace-count' }, countText(d)));
  }

  function renderTraces(dataset, testId) {
    const list = ranked(dataset, testId);
    const most = list.length ? mostOf(list) : 1;
    fill(part('trace-tests'), TESTS.map((id) => el('button', { type: 'button', 'aria-pressed': String(id === testId),
      onclick: (event) => {
        const at = [...event.currentTarget.parentElement.children].indexOf(event.currentTarget);
        s.setTest(id);
        part('trace-tests').children[at].focus({ preventScroll: true });
      } }, BF.t(`test.${id}`))));
    fill(part('traces'), list.length
      ? list.slice(0, BIG_CARDS).map((d) => card(testId, d, most))
      : el('p', { class: 'memo' }, BF.t('ui.noTraces')));
    const rest = list.slice(BIG_CARDS);
    fill(part('more-traces'), rest.length ? [
      el('h3', {}, BF.t('ui.moreTraces')),
      el('div', { class: 'chips' }, rest.map((d) => el('button', { type: 'button', class: 'chip', 'data-flag': d.flag,
        'data-testid': `trace-${testId}-${d.digit}`, onclick: () => openRows(testId, d.digit),
        'aria-label': `${BF.t('table.showRows.first2', { digit: String(d.digit) })}, ${fmt.pp(d.diff)}${d.flag ? `, ${BF.t(`flag.${d.flag}`)}` : ''}` },
      el('strong', {}, String(d.digit)), ` ${fmt.pp(d.diff)}`))),
    ] : null);
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), items.length
      ? el('ul', { class: 'notes' }, items.map((x) => el('li', {}, `${x.text} – ${x.direction}`))) : null);
  }

  // ---- záznamy ----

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

  function renderRecords(state) {
    const dataset = activeOf(state);
    const { selectedDigit: chosen } = state;
    part('no-rows').hidden = Boolean(chosen);
    if (!dataset || !chosen) { fill(part('evidence')); return; }
    const { digits } = dataset.tests[chosen.testId];
    const d = digits.find((x) => x.digit === chosen.digit);
    if (d.flag) part('evidence').setAttribute('data-flag', d.flag);
    else part('evidence').removeAttribute('data-flag');
    fill(part('evidence'), d.diff === null ? null : [
      el('p', { class: 'evidence-diff' }, el('strong', {}, fmt.pp(d.diff)), d.flag ? ` ${BF.t(`flag.${d.flag}`)}` : null),
      compareBars(d, mostOf(digits)),
      d.flag === 'high' ? el('p', { class: 'evidence-tip' }, BF.t('ui.lookFor')) : null]);
    part('next-trace').hidden = d.diff === null;
  }
  part('next-trace').addEventListener('click', () => {
    const { selectedDigit: chosen } = s.state;
    if (!chosen) return;
    const list = ranked(activeOf(s.state), chosen.testId);
    const at = list.findIndex((d) => d.digit === chosen.digit);
    openRows(chosen.testId, list[(at + 1) % list.length].digit);
  });

  // ---- zhrnutie ----

  // Zmenšený obraz prvých číslic: stĺpec sú dáta, ryska zákon. Presné hodnoty číta čítačka z popisu.
  function profile(dataset) {
    const { digits } = dataset.tests.first;
    const most = mostOf(digits);
    const list = digits.map((d) => BF.t('ui.profileItem', { digit: String(d.digit), observed: fmt.pct(d.observed), expected: fmt.pct(d.expected) }));
    return el('div', { class: 'profile', role: 'img', 'aria-label': BF.t('ui.profileAlt', { list: list.join('; ') }) },
      el('div', { class: 'profile-bars' }, digits.map((d) => el('div', { class: 'profile-col', 'data-flag': d.flag },
        el('div', { class: 'profile-area' },
          el('div', { class: 'profile-bar', style: { height: `${(100 * d.observed) / most}%` } }),
          el('div', { class: 'profile-tick', style: { bottom: `${(100 * d.expected) / most}%` } })),
        el('span', {}, String(d.digit))))),
      el('div', { class: 'profile-legend' },
        el('span', { class: 'key-bar' }, BF.t('chart.observed')), el('span', { class: 'key-tick' }, BF.t('chart.expected')),
        digits.some((d) => d.flag) ? el('span', { class: 'key-flag' }, BF.t('flags.title')) : null));
  }

  function renderSummary(dataset) {
    const { before, main, after } = BF.verdictText(dataset);
    const { code } = dataset.verdict;
    get('verdict').setAttribute('data-code', code);
    fill(get('verdict'), before.map((x) => el('p', { class: 'verdict-note' }, x)), el('p', { class: 'verdict-main' }, main),
      after.map((x) => el('p', { class: 'verdict-note' }, x)));
    part('stamp').setAttribute('data-code', code);
    fill(part('stamp'), BF.t(`verdictShort.${code}`));
    fill(part('counts'), view.counts(dataset).map((x) => el('div', {}, el('dt', {}, x.label), view.value(x, 'dd'))));
    const list = ranked(dataset, 'first');
    const few = dataset.tests.first.n < BF.stats.TESTS.first.minN;
    const notable = !few && list.some((d) => d.flag);
    fill(part('top-title'), BF.t(notable ? 'ui.topTitle' : 'ui.topTitleCalm'));
    fill(part('top-hint'), BF.t(few ? 'ui.topHintFew' : notable ? 'ui.topHint' : 'ui.topHintCalm'));
    fill(part('top'), list.slice(0, 3).map((d) => card('first', d, mostOf(list), false)));
    fill(part('also'), (dataset.verdict.params.alsoIn || []).map((id) => el('button', { type: 'button', class: 'btn',
      onclick: () => { s.setTest(id); toTab('traces')(); } }, BF.t('ui.tracesIn', { test: BF.t(`test.${id}`) }))));
    fill(part('profile'), profile(dataset));
    const warnings = view.warnings(dataset);
    fill(part('warnings'), warnings.map((x) => view.value(x, 'li')));
    fill(part('warnings-note'), BF.t(warnings.length ? 'warnings.heuristic' : 'warnings.none'));
    fill(part('excluded'), dataset.excluded.length
      ? el('ul', { class: 'notes' }, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
        el('strong', {}, `${x.label}: ${x.text}`), el('span', { class: 'muted' }, ` ${x.examples.join('; ')}`))))
      : el('p', { class: 'muted' }, BF.t('excluded.none')));
  }

  // ---- protokol ----

  function renderProtocol(dataset, { testId, selectedDigit }) {
    for (const id of TESTS) {
      get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
      const section = document.querySelector(`[data-test="${id}"]`);
      section.hidden = id !== testId;
      if (section.hidden) continue;
      const onDigit = (digit) => openRows(id, digit);
      BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit }, { onDigit });
      fill(section.lastElementChild, view.digitsTable(dataset, id, { selectedDigit, onDigit }));
    }
    const texts = view.method();
    const group = (title, list) => el('section', {}, el('h4', {}, BF.t(title)), list);
    fill(get('details-panel'),
      el('h3', {}, `${BF.t('details.title')}: ${BF.t(`test.${testId}`)}`),
      el('dl', { class: 'form' }, view.stats(dataset, testId).map((x) => el('div', {}, el('dt', {}, x.label), view.value(x, 'dd')))),
      texts.meaning.map((x) => el('p', { class: 'measure' }, x)),
      group('formula.title', [
        el('dl', { class: 'formulas' }, texts.formulas.map((x) => el('div', {}, el('dt', {}, x.label), el('dd', {}, x.text)))),
        el('p', { class: 'muted measure' }, texts.symbols)]),
      el('div', { class: 'columns' },
        group('method.title', texts.method.map((x) => el('p', {}, x))),
        group('limits.title', texts.limits.map((x) => el('p', {}, x)))));
  }

  function clearResult() {
    for (const name of ['result-name', 'result-meta', 'stamp', 'counts', 'top-title', 'top-hint', 'top', 'also', 'profile', 'warnings', 'warnings-note', 'excluded',
      'trace-tests', 'traces', 'more-traces']) fill(part(name));
    for (const name of ['verdict', 'flags', 'details-panel']) fill(get(name));
    for (const id of TESTS) document.querySelector(`[data-test="${id}"]`).hidden = true;
  }

  function renderResult(state) {
    const dataset = activeOf(state);
    renderRecords(state);
    if (!dataset) { clearResult(); return; }
    fill(part('result-name'), dataset.name);
    fill(part('result-meta'), BF.t('ui.meta', { column: [dataset.sheetName, view.columnName(dataset)].filter(Boolean).join(' / '),
      numbers: BF.t('count.numbers', { n: dataset.counts.used }) }));
    part('switch').hidden = state.datasets.length < 2;
    fill(part('switch-select'), state.datasets.map((d) => el('option', { value: d.id }, d.name)));
    part('switch-select').value = dataset.id;
    renderSummary(dataset);
    renderTraces(dataset, state.testId);
    renderProtocol(dataset, state);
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
        el('p', { class: 'kind' }, x.kind), el('p', {}, x.about), el('p', { class: 'muted-on-folder' }, x.source)))));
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

  // Spisy vedľa seba; pečiatka a počet patria testu zvolenému v porovnaní, rovnako ako tabuľka pod nimi.
  function renderToggles({ datasets }) {
    const testId = get('compare-test').value || 'first';
    fill(part('toggles'), datasets.map((d, i) => {
      const { n, verdict } = d.tests[testId];
      return el('li', { class: 'folder' },
        el('label', { class: 'folder-tab check' }, compare.toggle(d, i + 1), el('span', {}, d.name)),
        el('div', { class: 'folder-body' }, el('p', {}, BF.t('count.numbers', { n })), smallStamp(verdict)));
    }));
  }

  // ---- vykreslenie ----

  function showResult() {
    go('result');
    openTab('summary');
  }

  function render(state) {
    const target = view.next(prev, state);
    const closed = prev.selectedDigit && !state.selectedDigit && prev.activeId === state.activeId ? prev.selectedDigit : null;
    prev = state;
    parts.forEach((p) => p.update(state));
    const changed = (...keys) => !drawn || keys.some((k) => drawn[k] !== state[k]);
    if (changed('lang')) renderSamples();
    if (changed('lang', 'datasets')) renderDatasets(state);
    if (changed('lang', 'datasets', 'compareIds')) renderToggles(state);
    if (changed('lang', 'datasets', 'activeId', 'testId', 'selectedDigit')) renderResult(state);
    get('nav-result').disabled = !state.datasets.length;
    part('compare-none').hidden = state.datasets.length > 1;
    part('input').hidden = state.pending.length > 0;
    drawn = state;

    if (target === 'import') {
      go('data');
      bringUp(get('import-panel'));
      if (!view.keepFocus()) part('import-heading').focus({ preventScroll: true });
    }
    if (target === 'empty') go('data');
    if (target === 'result') showResult();
    if (target === 'rows') openTab('records');
    if (closed && tab === 'records') {
      openTab(cameFrom);
      view.focus(`${cameFrom === 'protocol' ? 'digit' : 'trace'}-${closed.testId}-${closed.digit}`, `tab-${cameFrom}`);
    }
  }

  openTab('summary');
  go('data');
  render(s.state);
})();
