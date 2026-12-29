// Kontrolná stránka (U-10): všetky kotvy bez vzhľadu. Overuje jadro, SPEC a e2e testy.
//   kontrolna.html             pohľady sa prepínajú, vidno jeden test
//   kontrolna.html?linearna    všetko pod sebou naraz, navigácia len posúva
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
    bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s), bind.details(document), bind.exports(document, s),
    compare, bind.explain(document, s),
  ];

  let area = 'data';
  let prev = s.state;
  let drawn = null;       // stav, z ktorého je vykreslený výsledok

  function go(name) {
    area = name;
    for (const x of AREAS) {
      get(`view-${x}`).hidden = !linear && x !== area;
      if (x === area) get(`nav-${x}`).setAttribute('aria-current', 'page');
      else get(`nav-${x}`).removeAttribute('aria-current');
    }
    if (linear) get(`view-${area}`).hidden = false;
    get(`view-${area}`).scrollIntoView();
  }
  for (const x of AREAS) get(`nav-${x}`).addEventListener('click', () => go(x));
  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));

  part('excluded-open').addEventListener('click', () => { part('excluded').hidden = false; });

  function renderSamples() {
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', {},
      el('button', { type: 'button', 'data-testid': `sample-${x.id}`, 'aria-describedby': `sample-${x.id}-info`,
        onclick: async () => {
          await s.addSample(x.id);
          // Ukážka, ktorá už bola aktívna, stav nezmení.
          if (s.state.datasets.some((d) => d.sampleId === x.id)) go('result');
        } }, x.name),
      el('p', { id: `sample-${x.id}-info` }, `${x.kind}. ${x.about} ${x.source}`))));
  }

  function renderDatasets({ datasets }) {
    part('no-datasets').hidden = datasets.length > 0;
    fill(part('datasets'), datasets.map((d, i) => {
      const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => go('result') });
      return el('li', { 'data-testid': `dataset-${i + 1}` }, select, ` ${view.columnName(d)} `, reopen, remove);
    }));
    fill(part('toggles'), datasets.map((d, i) => el('li', {}, el('label', {}, compare.toggle(d, i + 1), ` ${d.name}`))));
  }

  function renderDetails(dataset, testId) {
    const texts = view.method();
    fill(get('details-panel'),
      TESTS.filter((id) => linear || id === testId).map((id) => [
        el('h3', {}, BF.t(`test.${id}`)),
        el('dl', {}, view.stats(dataset, id).map((x) => [el('dt', {}, x.label), view.value(x, 'dd')]))]),
      el('h3', {}, BF.t('formula.title')),
      el('dl', {}, texts.formulas.map((x) => [el('dt', {}, x.label), el('dd', {}, x.text)])),
      [texts.symbols, ...texts.method, ...texts.meaning, ...texts.limits].map((x) => el('p', {}, x)));
  }

  function renderResult(state) {
    const dataset = state.datasets.find((d) => d.id === state.activeId);
    if (!dataset) {
      // Všetko patriace výsledku preč; prázdne skryté prvky by testy aj čítačka našli.
      for (const node of [part('result-name'), get('verdict'), part('warnings'), part('counts'), part('excluded'), get('flags'), get('details-panel')]) fill(node);
      return;
    }
    const { testId, selectedDigit } = state;
    const { before, main, after } = BF.verdictText(dataset);
    fill(part('result-name'), dataset.name);
    get('verdict').setAttribute('data-code', dataset.verdict.code);
    fill(get('verdict'), before.map((x) => el('p', {}, x)), el('p', {}, el('strong', {}, main)), after.map((x) => el('p', {}, x)));
    fill(part('warnings'), view.warnings(dataset).map((x) => view.value(x, 'li')));
    fill(part('counts'), view.counts(dataset).map((x) => [el('dt', {}, x.label), view.value(x, 'dd')]));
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
      BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit }, { onDigit });
      fill(section.lastElementChild, view.digitsTable(dataset, id, { selectedDigit, onDigit }));
    }
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), el('ul', {}, items.map((x) => el('li', {}, `${x.text} – ${x.direction}`))));
    renderDetails(dataset, testId);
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
    [...get('view-result').children].forEach((n) => {
      if (n.dataset.test || ['rows-panel', 'details-panel'].includes(n.dataset.testid) || n.dataset.part === 'excluded') return;
      n.hidden = empty;
    });
    if (empty) {
      for (const node of document.querySelectorAll('section[data-test]')) node.hidden = true;
      get('details-panel').hidden = true;
    }
    part('input').hidden = !linear && state.pending.length > 0;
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
  go('data');
})();
