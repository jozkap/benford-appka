// Laboratórium: prístrojový panel s prepojenými pohľadmi (SPEC, časť 8, návrh 2).
// Výber číslice sa nemení prekreslením panelu: tabuľka aj matica vzniknú raz pre dáta, test a jazyk
// a pri výbere sa im len prepnú atribúty. Preto je posúvanie šípkami plynulé aj pri 90 dvojiciach.
(function () {
  'use strict';
  const { bind, view, fill, el } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const AREAS = ['data', 'result', 'compare', 'explain'];
  const CHART_HEIGHT = 290;
  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name) => document.querySelector(`[data-part="${name}"]`);
  const wide = matchMedia('(min-width: 1024px)');

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s);
  const parts = [
    bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s), bind.details(document, { open: wide.matches }),
    bind.exports(document, s), compare, bind.explain(document, s),
  ];

  let prev = s.state;
  let drawn = null;          // stav, z ktorého je vykreslený panel
  let table = [];            // [{digit, row, button}] tabuľky zvoleného testu
  let matrix = null;         // {cells: [{node, testId, digit, r, c}], at(r, c)}
  let arrows = false;        // posledný vstup boli šípky

  const activeOf = (state) => state.datasets.find((d) => d.id === state.activeId) || null;
  const shownIn = (state, testId, digit) => BF.chart.selection({ selectedDigit: state.selectedDigit, testId }, digit, true);

  // ---- navigácia ----

  function show(area) {
    for (const x of AREAS) {
      get(`view-${x}`).hidden = x !== area;
      if (x === area) get(`nav-${x}`).setAttribute('aria-current', 'page');
      else get(`nav-${x}`).removeAttribute('aria-current');
    }
    scrollTo(0, 0);
  }
  for (const x of AREAS) get(`nav-${x}`).addEventListener('click', () => show(x));
  part('compare-add').addEventListener('click', () => { show('data'); get('file-input').focus(); });
  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));
  part('active').addEventListener('change', (event) => s.setActive(event.target.value));

  // Lepkavá hlavička rastie o oznamy; posúvanie na prvok s ňou musí počítať.
  const head = part('head');
  new ResizeObserver(() => {
    const top = parseFloat(getComputedStyle(head).top) || 0;
    document.documentElement.style.setProperty('--head', `${head.offsetHeight + top}px`);
  }).observe(head);

  // ---- výber číslice ----

  document.addEventListener('keydown', (event) => { arrows = /^(?:Arrow|Home$|End$)/.test(event.key); }, true);
  document.addEventListener('pointerdown', () => { arrows = false; }, true);

  // Pri držanej šípke sa nečaká na riadky každej preskočenej číslice, načíta sa len posledná.
  let wanted = null;
  let working = false;
  async function pick(testId, digit) {
    wanted = { testId, digit };
    if (working) return;
    working = true;
    try {
      while (wanted) {
        const next = wanted;
        wanted = null;
        await s.selectDigit(next.testId, next.digit);
      }
    } finally {
      working = false;
    }
  }

  part('digits').addEventListener('keydown', (event) => {
    const at = table.findIndex((x) => x.button === event.target);
    if (at === -1 || event.altKey || event.ctrlKey || event.metaKey) return;
    const to = {
      ArrowLeft: at - 1, ArrowUp: at - 1, ArrowRight: at + 1, ArrowDown: at + 1, Home: 0, End: table.length - 1,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    if (!table[to] || to === at) return;
    reachDigit(to);
    table[to].button.focus();
    pick(s.state.testId, table[to].digit);
  });

  // Tabuľka je jedna zastávka tabulátora, inak by ich mala 90.
  const reachDigit = (at) => table.forEach(({ button }, i) => { button.tabIndex = i === at ? 0 : -1; });

  // ---- dáta ----

  function renderLaw() {
    const expected = BF.stats.expected('first');
    fill(part('law'), expected.map((share, i) => el('li', {},
      el('span', { class: 'law-share mono' }, BF.fmt.pct(share)),
      el('span', { class: 'law-bar', style: { height: `${Math.round(share / expected[0] * 96)}px` } }),
      el('span', { class: 'law-digit mono' }, String(i + 1)))));
    fill(part('rate-scale'), [1, 25, 50, 75, 100].map((x) => el('span', { style: { left: `${(x - 1) / 99 * 100}%` } }, BF.fmt.pct(x / 100, 0))));
  }

  function renderSamples() {
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', {},
      el('button', { type: 'button', 'data-testid': `sample-${x.id}`, 'aria-describedby': `sample-${x.id}-info`,
        onclick: async () => {
          await s.addSample(x.id);
          // Ukážka, ktorá už bola aktívna, stav nezmení.
          if (activeOf(s.state)?.sampleId === x.id) show('result');
        } }, x.name),
      el('div', { id: `sample-${x.id}-info` },
        el('span', { class: 'kind', 'data-generated': x.generated }, x.kind),
        el('p', {}, x.about),
        el('p', { class: 'muted' }, x.source)))));
  }

  function renderDatasets({ datasets, activeId }) {
    part('loaded').hidden = !datasets.length;
    part('intro').hidden = datasets.length > 0;
    fill(part('datasets'), datasets.map((d, i) => {
      const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => show('result') });
      return el('li', { 'data-testid': `dataset-${i + 1}`, 'data-active': d.id === activeId ? '' : null },
        select,
        el('p', {}, `${view.columnName(d)}, `, BF.t('count.numbers', { n: d.counts.used }), ', ',
          BF.t(`verdictShort.${d.verdict.code}`).toLowerCase()),
        el('div', { class: 'actions' }, reopen, remove));
    }));
    fill(part('active'), datasets.map((d) => el('option', { value: d.id }, `${d.name} (${view.columnName(d)})`)));
    if (activeId) part('active').value = activeId;
  }

  // ---- záver a stupnica ----

  function renderVerdict(dataset) {
    const { before, main, after } = BF.verdictText(dataset);
    const { code } = dataset.verdict;
    const verdict = get('verdict');
    verdict.setAttribute('data-code', code);
    fill(verdict,
      before.map((x) => el('p', { class: 'before' }, x)),
      el('h2', {}, BF.t(`verdictShort.${code}`)),
      el('p', { class: 'main' }, main),
      after.map((x) => el('p', {}, x)));
    fill(part('counts'), view.counts(dataset).map((x) => el('div', { 'data-key': x.key }, el('dt', {}, x.label), view.value(x, 'dd'))));
    fill(part('warnings'), view.warnings(dataset).map((x) => view.value(x, 'li')));
    fill(part('excluded'), dataset.excluded.length
      ? el('ul', {}, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
        el('span', { class: 'mono count' }, x.text), el('span', {}, x.label), el('p', { class: 'muted' }, x.examples.join('; ')))))
      : el('p', {}, BF.t('excluded.none')));
  }

  // Popis začína pri svojej hranici. Ak by zasiahol do ďalšej, ide o riadok nižšie než jej popis,
  // takže čiarky k nižším riadkom cez žiadny text neprechádzajú.
  // Počíta sa s najužšou stupnicou (280 px) a znakom širokým 7 px, na širšej je miesta len viac.
  const SCALE_WIDTH = 280;
  function tickRows(marks) {
    const rows = [];
    for (let i = marks.length - 1; i >= 0; i--) {
      const { share, text } = marks[i];
      const next = marks[i + 1];
      const fits = !next || share * SCALE_WIDTH + text.length * 7 + 6 <= next.share * SCALE_WIDTH;
      rows[i] = fits ? 0 : rows[i + 1] + 1;
    }
    return rows;
  }

  // Stupnica MAD v skutočnej mierke: hranice pásiem, nameraná hodnota a priemer dát podľa zákona.
  function renderGauge(dataset, testId) {
    const { mad, chi2 } = dataset.tests[testId];
    const { fmt } = BF;
    const digits = testId === 'first2' ? 4 : 3;
    const max = Math.max(mad.thresholds[2] * 1.6, mad.expectedByChance * 1.1);
    const at = (x) => `${Math.min(100, (x / max) * 100)}%`;
    const empty = mad.value === null;
    const edges = [0, ...mad.thresholds, max];
    const marks = mad.thresholds.map((x) => ({ share: x / max, text: fmt.num(x, digits) }));
    const rows = tickRows(marks);
    fill(part('gauge'),
      el('p', { class: 'gauge-test muted' }, BF.t(`test.${testId}`)),
      el('div', {},
        el('h2', {}, BF.t('ui.size')),
        empty ? el('p', {}, BF.t('ui.noValue')) : [
          el('p', { class: 'gauge-value' },
            el('span', { class: 'mono' }, fmt.num(mad.value, 5)), el('span', {}, BF.madText(dataset.tests[testId]))),
          el('div', { class: 'scale', 'data-rows': String(Math.max(...rows) + 1), role: 'img', 'aria-label': BF.t('ui.scale', {
            limits: mad.thresholds.map((x) => fmt.num(x, digits)).join('; '), value: fmt.num(mad.value, 5) }) },
          edges.slice(1).map((edge, i) => el('span', { class: 'band', style: { left: at(edges[i]), width: `${(edge - edges[i]) / max * 100}%` } })),
          marks.map(({ share, text }, i) => [
            el('span', { class: 'tick', 'data-row': String(rows[i]), style: { left: `${share * 100}%` } }),
            el('span', { class: 'tick-label mono', 'data-row': String(rows[i]), style: { left: `${share * 100}%` } }, text)]),
          el('span', { class: 'chance', style: { left: at(mad.expectedByChance) } }),
          el('span', { class: 'needle', 'data-off': mad.value > max ? '' : null, style: { left: at(mad.value) } })),
          el('p', { class: 'chance-note' }, el('span', { class: 'chance-key', 'aria-hidden': 'true' }),
            BF.t('ui.byChance', { value: fmt.num(mad.expectedByChance, 5) }),
            mad.value > max ? `. ${BF.t('ui.offScale')}` : '')]),
      empty ? null : el('div', {},
        el('h2', {}, BF.t('ui.chance')),
        el('p', {}, BF.t(chi2.significant ? 'details.significant' : 'details.notSignificant'), ' ',
          el('span', { class: 'mono p-value' }, fmt.pText(chi2.p)), chi2.reliable ? '' : ` (${BF.t('details.unreliable')})`)));
  }

  // ---- prepojené pohľady ----

  function renderTable(dataset, testId) {
    const node = view.digitsTable(dataset, testId, { onDigit: (digit) => pick(testId, digit) });
    fill(part('digits'), node);
    part('digits').scrollTop = 0;
    table = dataset.tests[testId].digits.map(({ digit }) => {
      const button = node.querySelector(`[data-testid="digit-${testId}-${digit}"]`);
      return { digit, button, row: button.closest('tr') };
    });
  }

  // Okraje matice sú test prvej a druhej číslice, vnútro prvé dve: riadok 4 sú dvojice 40 až 49.
  function renderMatrix(dataset) {
    const cells = [];
    const cell = (tag, testId, d, r, c) => {
      const level = d.z === null ? 0 : Math.min(3, Math.floor(Math.abs(d.z)));
      const label = d.observed === null ? String(d.digit) : BF.t('chart.bar', {
        digit: String(d.digit), n: d.count, observed: BF.fmt.pct(d.observed), expected: BF.fmt.pct(d.expected) });
      const named = testId === 'first2' ? label : BF.t(testId === 'first' ? 'ui.firstDigit' : 'ui.secondDigit', { label });
      const node = el(tag, {
        role: tag === 'td' ? 'gridcell' : c === 0 ? 'rowheader' : 'columnheader', tabindex: '-1', 'data-cell': String(cells.length),
        'data-level': level && d.diff ? `${d.diff > 0 ? 'more' : 'less'}-${level}` : null,
        'aria-label': d.flag ? `${named}, ${BF.t(`flag.${d.flag}`)}` : named,
      }, String(d.digit), d.flag ? el('span', { class: `mark ${d.flag}`, 'aria-hidden': 'true' }) : null);
      cells.push({ node, testId, digit: d.digit, r, c });
      return node;
    };
    const { first, second, first2 } = dataset.tests;
    fill(part('matrix'), el('table', { class: 'matrix mono', role: 'grid', 'aria-label': BF.t('ui.matrix') },
      el('tbody', {},
        el('tr', { role: 'row' }, el('td', { class: 'corner', 'aria-hidden': 'true' }), second.digits.map((d, i) => cell('th', 'second', d, 0, i + 1))),
        first.digits.map((d, i) => el('tr', { role: 'row' }, cell('th', 'first', d, i + 1, 0),
          first2.digits.slice(i * 10, i * 10 + 10).map((x, j) => cell('td', 'first2', x, i + 1, j + 1)))))));
    matrix = cells;

    const swatch = (level) => el('span', { class: 'swatch', 'data-level': level });
    const { minN } = BF.stats.TESTS.first2;
    fill(part('matrix-legend'),
      el('p', {}, BF.t('ui.less'), ' ', ['less-3', 'less-2', 'less-1', null, 'more-1', 'more-2', 'more-3'].map(swatch), ' ', BF.t('ui.more')),
      el('p', {}, el('span', { class: 'mark high' }), el('span', { class: 'mark low' }), ' ', BF.t('ui.notable')),
      el('p', { class: 'muted' }, first2.n < minN ? BF.t('ui.matrixFew', { n: first2.n, min: minN }) : BF.t('ui.levels')));
  }

  const cellOf = (event) => matrix?.[event.target.closest('[data-cell]')?.dataset.cell];
  function useCell(cell) {
    for (const x of matrix) x.node.tabIndex = x === cell ? 0 : -1;
    cell.node.focus({ preventScroll: true });
    pick(cell.testId, cell.digit);
  }
  part('matrix').addEventListener('click', (event) => { const cell = cellOf(event); if (cell) useCell(cell); });
  part('matrix').addEventListener('keydown', (event) => {
    const cell = cellOf(event);
    if (!cell || event.altKey || event.ctrlKey || event.metaKey) return;
    const { r, c } = cell;
    const to = { ArrowLeft: [r, c - 1], ArrowRight: [r, c + 1], ArrowUp: [r - 1, c], ArrowDown: [r + 1, c],
      Home: [r, r ? 0 : 1], End: [r, 10], Enter: [r, c], ' ': [r, c] }[event.key];
    if (!to) return;
    event.preventDefault();
    const next = matrix.find((x) => x.r === to[0] && x.c === to[1]);
    if (next && !(event.repeat && next === cell)) useCell(next);
  });

  function renderChart(state, dataset) {
    const { testId, selectedDigit } = state;
    BF.chart.mount(get(`chart-${testId}`), { kind: 'digits', dataset, testId, selectedDigit }, {
      linked: true, selectOnArrow: true, height: wide.matches ? CHART_HEIGHT : null, onDigit: (digit) => pick(testId, digit) });
  }

  // Prenesie výber do všetkých pohľadov.
  function renderSelection(state, dataset) {
    const { testId, selectedDigit: chosen } = state;
    renderChart(state, dataset);

    let target = null;
    table.forEach((x, i) => {
      const mark = shownIn(state, testId, x.digit);
      if (mark && !target) target = x.row;
      if (mark === 'exact') reachDigit(i);
      if (mark) x.row.setAttribute('data-state', mark); else x.row.removeAttribute('data-state');
      if (mark === 'linked') x.button.setAttribute('data-linked', 'true'); else x.button.removeAttribute('data-linked');
      x.button.setAttribute('aria-pressed', String(mark === 'exact'));
    });
    if (!table.some((x) => x.button.tabIndex === 0 && x.button.getAttribute('aria-pressed') === 'true')) reachDigit(0);
    // Posúva sa len rám tabuľky, nie stránka.
    const frame = part('digits');
    if (target && frame.scrollHeight > frame.clientHeight) {
      const header = frame.querySelector('thead').offsetHeight;
      const top = target.offsetTop - header;
      const last = table.filter((x) => x.row.dataset.state).at(-1).row;
      if (top < frame.scrollTop || last.offsetTop + last.offsetHeight > frame.scrollTop + frame.clientHeight) {
        frame.scrollTop = top - 2 * target.offsetHeight;
      }
    }

    const focused = matrix.find((x) => x.node === document.activeElement);
    const exact = matrix.find((x) => shownIn(state, x.testId, x.digit) === 'exact');
    for (const x of matrix) {
      const mark = shownIn(state, x.testId, x.digit);
      if (mark) x.node.setAttribute('data-state', mark); else x.node.removeAttribute('data-state');
      x.node.setAttribute('aria-selected', String(mark === 'exact'));
      x.node.tabIndex = x === (focused || exact || matrix[10]) ? 0 : -1;
    }

    for (const button of get('flags').querySelectorAll('button')) {
      button.setAttribute('aria-pressed', String(shownIn(state, testId, Number(button.dataset.digit)) === 'exact'));
    }
    part('rows-hint').hidden = Boolean(chosen);
    if (!chosen) renderStart(dataset, testId);
    renderReading(dataset, chosen);
  }

  // Kým nie je nič vybrané, miesto na riadky ponúkne číslice, pri ktorých sa oplatí začať.
  function renderStart(dataset, testId) {
    const { n, digits } = dataset.tests[testId];
    const top = n ? [...digits].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 3) : [];
    part('start').hidden = !top.length;
    fill(part('start'), el('p', {}, BF.t('ui.start')), el('ul', {}, top.map((d) => el('li', {},
      el('button', { type: 'button', onclick: async () => { await pick(testId, d.digit); view.keepFocus(`digit-${testId}-${d.digit}`); } },
        el('strong', { class: 'mono' }, String(d.digit)), el('span', { class: 'mono' }, BF.fmt.pp(d.diff)))))));
  }

  function renderReading(dataset, chosen) {
    if (!chosen) { fill(part('reading'), el('p', { class: 'muted' }, BF.t('ui.pick'))); return; }
    const { fmt } = BF;
    const d = dataset.tests[chosen.testId].digits.find((x) => x.digit === chosen.digit);
    const value = (key, kind, ...text) => el('div', { 'data-kind': kind }, el('dt', {}, BF.t(`table.${key}`)), el('dd', {}, text));
    fill(part('reading'),
      el('p', { class: 'reading-digit' }, el('span', {}, BF.t(`test.${chosen.testId}`)), el('strong', { class: 'mono' }, String(d.digit))),
      el('dl', {}, value('count', null, fmt.int(d.count)), value('observed', 'observed', fmt.pct(d.observed)),
        value('expected', 'expected', fmt.pct(d.expected)),
        value('diff', d.flag ? 'flag' : null, fmt.pp(d.diff),
          d.flag ? el('span', { class: `mark ${d.flag}`, role: 'img', 'aria-label': BF.t(`flag.${d.flag}`) }) : null)));
  }

  function renderFlags(dataset, testId) {
    const { message, items } = view.flags(dataset, testId);
    fill(part('flags-title'), `${BF.t('flags.title')}: ${BF.t(`testInline.${testId}`)}`);
    fill(get('flags'), el('p', {}, message), items.length ? el('ul', {}, items.map((x) => el('li', {},
      el('button', { type: 'button', 'data-digit': String(x.digit), onclick: () => pick(testId, x.digit) },
        el('span', { class: `mark ${x.flag}`, 'aria-hidden': 'true' }), el('span', { class: 'mono' }, x.text),
        el('span', { class: 'direction' }, x.direction))))) : null);
  }

  // ---- podrobnosti: všetky tri testy vedľa seba; na úzkej obrazovke len zvolený ----

  function renderDetails(dataset, testId) {
    const texts = view.method();
    const columns = TESTS.map((id) => view.stats(dataset, id));
    const on = (id) => (id === testId ? '' : null);
    fill(get('details-panel'),
      el('div', { class: 'frame' }, el('table', { class: 'stats' },
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, BF.t('ui.measure')),
          TESTS.map((id) => el('th', { scope: 'col', 'data-on': on(id), 'data-of': id }, BF.t(`test.${id}`))))),
        el('tbody', {}, columns[0].map((row, i) => el('tr', { 'data-key': row.key }, el('th', { scope: 'row' }, row.label),
          columns.map((column, j) => {
            const td = view.value(column[i], 'td');
            td.toggleAttribute('data-on', TESTS[j] === testId);
            td.dataset.of = TESTS[j];
            return td;
          })))))),
      el('div', { class: 'method' },
        el('section', {}, el('h3', {}, BF.t('formula.title')),
          el('dl', {}, texts.formulas.map((x) => [el('dt', {}, x.label), el('dd', {}, x.text)])), el('p', { class: 'muted' }, texts.symbols)),
        el('section', {}, el('h3', {}, BF.t('method.title')), texts.method.map((x) => el('p', {}, x))),
        el('section', {}, el('h3', {}, BF.t('ui.meaning')), texts.meaning.map((x) => el('p', {}, x)),
          el('h3', {}, BF.t('limits.title')), texts.limits.map((x) => el('p', {}, x)))));
  }

  // ---- porovnanie ----

  function renderToggles({ datasets, compareIds }) {
    const picked = datasets.filter((d) => compareIds.includes(d.id));
    const slots = new Map(BF.chart.seriesSlots(picked).map((slot, i) => [picked[i].id, slot]));
    fill(part('toggles'), datasets.map((d, i) => el('li', {}, el('label', {}, compare.toggle(d, i + 1),
      el('span', { class: 'slot', 'data-slot': slots.has(d.id) ? slots.get(d.id) + 1 : null, 'aria-hidden': 'true' }),
      el('span', { class: 'name' }, d.name)))));
    part('compare-add').hidden = datasets.length > 1;
  }

  // ---- celok ----

  function clearResult() {
    for (const node of [get('verdict'), get('flags'), get('details-panel'), ...['counts', 'warnings', 'excluded', 'gauge', 'reading',
      'digits', 'matrix', 'matrix-legend', 'active'].map(part)]) fill(node);
    for (const id of TESTS) get(`chart-${id}`).hidden = true;
    table = [];
    matrix = null;
  }

  function render(state) {
    const target = view.next(prev, state);
    prev = state;
    const changed = (...keys) => !drawn || keys.some((k) => drawn[k] !== state[k]);
    const dataset = activeOf(state);

    // Pohľad sa ukáže pred kreslením: skrytý rám nemá šírku a nedá sa posunúť na začiatok.
    if (target === 'result') show('result');
    if (changed('lang')) BF.applyI18n(document);
    parts.forEach((p) => p.update(state));
    if (changed('lang')) { renderLaw(); renderSamples(); }
    if (changed('lang', 'datasets', 'activeId')) renderDatasets(state);
    if (changed('lang', 'datasets', 'compareIds')) renderToggles(state);
    part('input').hidden = state.pending.length > 0;
    part('intro').hidden = state.pending.length > 0 || state.datasets.length > 0;
    get('nav-result').disabled = !dataset;

    if (!dataset) {
      if (changed('datasets')) clearResult();
    } else {
      const data = changed('lang', 'datasets', 'activeId');
      if (data) { renderVerdict(dataset); renderMatrix(dataset); }
      if (data || changed('testId')) {
        const { testId } = state;
        for (const id of TESTS) {
          get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
          get(`chart-${id}`).hidden = id !== testId;
        }
        renderGauge(dataset, testId);
        renderTable(dataset, testId);
        renderFlags(dataset, testId);
        renderDetails(dataset, testId);
      }
      if (data || changed('testId', 'selectedDigit')) renderSelection(state, dataset);
      if (changed('rows') && state.rows) part('rows-frame').scrollTop = 0;
    }
    drawn = state;

    if (target === 'import' || target === 'empty') show('data');
    if (target === 'rows' && !arrows) revealRows();
  }

  // Stránka sa pohne, len keď by riadky nebolo vidieť; inak by pri každom výbere poskočila.
  function revealRows() {
    const panel = get('rows-panel');
    const { top, bottom, height } = panel.getBoundingClientRect();
    const seen = Math.min(bottom, innerHeight) - Math.max(top, head.getBoundingClientRect().bottom);
    if (height && seen < Math.min(150, height)) panel.scrollIntoView({ block: 'nearest' });
  }

  // Výška grafu závisí od šírky okna.
  wide.addEventListener('change', () => { const d = activeOf(s.state); if (d) renderChart(s.state, d); });

  render(s.state);
  show('data');
})();
