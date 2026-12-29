// Kontrolná stránka (U-10): všetky kotvy bez vzhľadu. Overuje jadro, SPEC a e2e testy.
//   kontrolna.html             pohľady sa prepínajú, vidno jeden test
//   kontrolna.html?linearna    všetko pod sebou naraz, navigácia len posúva; v podrobnostiach sú všetky tri testy
(function () {
  'use strict';
  const BF = globalThis.BF;
  const { el, fill, view, bind } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const AREAS = ['data', 'result', 'compare', 'explain'];
  const linear = location.search === '?linearna';

  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name) => document.querySelector(`[data-part="${name}"]`);

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s);
  const parts = [
    bind.intro(document, s), bind.samples(document, s), bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s), bind.details(document, s), bind.exports(document, s),
    compare, bind.explain(document, s),
  ];

  let area = 'data';
  let prev = s.state;
  let drawn = null;       // stav, z ktorého je vykreslený výsledok

  function go(name, scroll = true) {
    area = name;
    for (const x of AREAS) {
      get(`view-${x}`).hidden = !linear && x !== area;
      if (x === area) get(`nav-${x}`).setAttribute('aria-current', 'page');
      else get(`nav-${x}`).removeAttribute('aria-current');
    }
    if (linear) get(`view-${area}`).hidden = false;
    if (scroll) get(`view-${area}`).scrollIntoView();
  }
  for (const x of AREAS) get(`nav-${x}`).addEventListener('click', () => go(x));
  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));

  get('another-file').addEventListener('click', () => { go('data'); view.focus('file-input'); });

  function renderSamples() {
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', {},
      el('button', { type: 'button', 'data-testid': `sample-${x.id}`, 'aria-describedby': `sample-${x.id}-info`,
        onclick: async () => {
          await s.addSample(x.id);
          // Ukážka, ktorá už bola aktívna, stav nezmení.
          if (s.state.datasets.some((d) => d.sampleId === x.id)) go('result');
        } }, x.name),
      el('p', { id: `sample-${x.id}-info` }, `${x.kind}, ${x.short}`))));
  }

  function renderDatasets({ datasets }) {
    part('dataset-box').hidden = !datasets.length;
    fill(part('datasets'), datasets.map((d, i) => {
      const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => go('result') });
      return el('li', { 'data-testid': `dataset-${i + 1}` }, select, ` ${view.columnName(d)} `, reopen, remove);
    }));
    fill(part('toggles'), datasets.map((d, i) => el('li', {}, el('label', {}, compare.toggle(d, i + 1), ` ${d.name}`))));
  }

  function renderStats(dataset, testId) {
    const texts = view.method();
    fill(part('stats'),
      TESTS.filter((id) => linear || id === testId).map((id) => [
        el('h4', {}, BF.t(`test.${id}`)),
        el('dl', {}, view.stats(dataset, id).map((x) => [el('dt', {}, x.label), view.value(x, 'dd')]))]),
      el('h4', {}, BF.t('formula.title')),
      el('dl', {}, texts.formulas.map((x) => [el('dt', {}, x.label), el('dd', {}, x.text)])),
      el('p', {}, texts.symbols),
      el('h4', {}, BF.t('method.title')), [...texts.method, ...texts.meaning].map((x) => el('p', {}, x)),
      el('h4', {}, BF.t('limits.title')), texts.limits.map((x) => el('p', {}, x)));
  }

  // Kotva s jednou hodnotou, ktorá je v HTML napevno.
  function put(name, item) {
    const node = get(name);
    node.hidden = !item;
    fill(node, item ? item.text : null);
    if (item && item.value !== undefined) node.setAttribute('data-value', item.value);
    if (item && item.code !== undefined) node.setAttribute('data-code', item.code);
  }

  function renderResult(state) {
    const dataset = state.datasets.find((d) => d.id === state.activeId);
    part('result').hidden = !dataset;
    if (!dataset) {
      // Všetko patriace výsledku preč; prázdne skryté prvky by testy aj čítačka našli.
      for (const node of [part('result-name'), get('verdict'), get('verdict-text'), part('warnings'), part('counts'),
        part('excluded'), get('flags'), part('stats')]) fill(node);
      return;
    }
    const { testId, selectedDigit } = state;

    // Základ
    const { verdict, one, used, warning, note } = view.summary(dataset);
    fill(part('result-name'), dataset.name);
    get('verdict').setAttribute('data-code', verdict.code);
    fill(get('verdict'), el('h3', {}, verdict.short), el('p', {}, verdict.text));
    put('result-one', one);
    put('count-used', used);
    put('main-warning', warning);
    put('result-note', note);
    BF.chart.mount(get('chart-first'), { kind: 'digits', dataset, testId: 'first', selectedDigit },
      { simple: true, height: 300, onDigit: (digit) => s.selectDigit('first', digit) });

    // Podrobnosti
    const { before, main, after } = BF.verdictText(dataset);
    fill(get('verdict-text'), [...before, main, ...after].map((x) => el('p', {}, x)));
    const warnings = view.warnings(dataset);
    fill(part('warnings'), warnings.length ? warnings.map((x) => view.value(x, 'li')) : el('li', {}, BF.t('warnings.none')));
    fill(part('counts'), view.counts(dataset).filter((x) => x.key !== 'used').map((x) => [el('dt', {}, x.label), view.value(x, 'dd')]));
    fill(part('excluded'), dataset.excluded.length
      ? el('ul', {}, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
        `${x.label} (${x.text}): ${x.examples.join('; ')}`)))
      : BF.t('excluded.none'));
    for (const id of TESTS) {
      get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
      const section = document.querySelector(`section[data-test="${id}"]`);
      section.hidden = !linear && id !== testId;
      if (section.hidden) continue;
      const onDigit = (digit) => s.selectDigit(id, digit);
      if (id !== 'first') BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit }, { onDigit });
      fill(section.lastElementChild, view.digitsTable(dataset, id, { selectedDigit, onDigit }));
    }
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), el('ul', {}, items.map((x) => el('li', {}, `${x.text} – ${x.direction}`))));
    renderStats(dataset, testId);
  }

  function render(state) {
    const target = view.next(prev, state);
    prev = state;
    parts.forEach((p) => p.update(state));
    if (!drawn || drawn.lang !== state.lang) renderSamples();
    if (!drawn || drawn.lang !== state.lang || drawn.datasets !== state.datasets) renderDatasets(state);
    if (!drawn || ['lang', 'datasets', 'activeId', 'testId', 'selectedDigit'].some((k) => drawn[k] !== state[k])) renderResult(state);
    const empty = !state.datasets.length;
    get('nav-result').disabled = empty;
    get('intro-card').hidden = part('input').hidden = !linear && state.pending.length > 0;
    drawn = state;

    if (target === 'import') { go('data'); get('import-panel').scrollIntoView(); }
    if (target === 'empty') go('data');
    if (target === 'result') {
      go('result');
      get('verdict').scrollIntoView();
    }
    if (target === 'rows') get('rows-panel').scrollIntoView();
  }

  render(s.state);
  go('data', false);     // po otvorení je hore začiatok stránky
})();
