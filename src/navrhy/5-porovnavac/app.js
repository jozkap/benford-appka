// Porovnávač: domovom je triedená tabuľka súborov, detail sa otvára v bočnom paneli.
// Používa len API z docs/SPEC.md, časť 6.
(function () {
  'use strict';
  const BF = globalThis.BF;
  const { el, fill, fmt, view, bind } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name) => document.querySelector(`[data-part="${name}"]`);
  const narrow = matchMedia('(max-width: 1023px)');   // zhodné so style.css: detail nahradí tabuľku

  const phone = matchMedia('(max-width: 719px)');     // legenda pod sebou potrebuje vlastnú výšku

  const s = BF.createSession({ onChange: render });
  // Tabuľka súborov je zároveň tabuľkou porovnania, preto ju kreslí návrh.
  const compare = bind.compare(document, s, { table: false, chart: { get height() { return phone.matches ? null : 260; } } });
  const details = bind.details(document, s, { closeClass: 'button', onToggle(open) { if (open) get('details-toggle').scrollIntoView(); } });
  const parts = [
    bind.intro(document, s, { chart: { get height() { return phone.matches ? null : 220; } } }), bind.samples(document, s),
    bind.lang(document, s), bind.status(document, s), bind.notices(document, s),
    bind.input(document, s, { dropTarget: document.body }), bind.import(document, s), bind.rows(document, s),
    details, bind.exports(document, s), compare, bind.explain(document, s, { chart: { height: 280 } }),
  ];

  let prev = s.state;
  let drawn = {};             // časť -> hodnoty, z ktorých je vykreslená
  let area = 'data';          // 'data' | 'compare' | 'explain': čo je v hlavnej ploche
  let detail = false;         // je otvorený bočný panel?
  let batch = false;          // hromadné pridávanie nechá používateľa pri tabuľke
  let sort = null;            // {key, dir}
  let opener = null;          // kotva číslice, ktorá otvorila riadky; tam sa po zavretí vráti fokus
  let submitted = null;       // vložený text, ktorý čaká na potvrdenie importu

  const changed = (key, ...values) => {
    const same = drawn[key] && values.every((v, i) => v === drawn[key][i]);
    drawn[key] = values;
    return !same;
  };
  const activeOf = (state) => state.datasets.find((d) => d.id === state.activeId);

  // ---- navigácia ----

  function layout() {
    const empty = !s.state.datasets.length;
    // Výzva na druhý súbor patrí len do Porovnania.
    const ask = area === 'compare' && s.state.datasets.length < 2;
    part('compare-none').hidden = !ask;
    document.body.toggleAttribute('data-ask', ask);
    const wide = area !== 'explain';
    detail = detail && !empty;
    get('view-data').hidden = !wide || (detail && narrow.matches);
    get('view-explain').hidden = wide;
    get('view-result').hidden = !detail;
    document.body.toggleAttribute('data-detail', detail);
    get('nav-result').disabled = empty;
    const current = detail ? 'result' : area;
    for (const x of ['data', 'result', 'compare', 'explain']) {
      if (x === current) get(`nav-${x}`).setAttribute('aria-current', 'page');
      else get(`nav-${x}`).removeAttribute('aria-current');
    }
  }

  const activeRow = () => document.querySelector('.files [data-current]');
  const onScreen = (box) => box.top > 90 && box.bottom < innerHeight;

  // Otvorením panela sa plocha zúži a riadky sa posunú. Vybraný riadok ostane tam, kde bol, alebo sa ukáže.
  function keepRow(before) {
    const line = activeRow();
    if (!line || !line.getClientRects().length) return;
    if (before && onScreen(before)) scrollBy(0, line.getBoundingClientRect().top - before.top);
    if (!onScreen(line.getBoundingClientRect())) line.scrollIntoView({ block: 'center' });
  }

  // Malý posun by nechal nadpis napoly pod hlavičkou; ak je riadok vidno aj zhora, stránka začne od začiatku.
  function showHeading() {
    const y = scrollY;
    if (!y || y > 200) return;
    scrollTo(0, 0);
    const line = activeRow();
    if (line && !onScreen(line.getBoundingClientRect())) scrollTo(0, y);
  }

  function go(name) {
    const n = s.state.datasets.findIndex((d) => d.id === s.state.activeId) + 1;
    const row = get(`dataset-${n}`);
    const before = row && row.getClientRects().length ? row.getBoundingClientRect() : null;
    if (name === 'result') {
      if (area === 'explain') area = 'data';
      detail = true;
    } else {
      area = name;
      detail = false;
    }
    layout();
    renderTable(s.state);
    if (name === 'compare') get('view-compare').scrollIntoView();
    else if (name !== 'result') scrollTo(0, 0);
    else if (narrow.matches) scrollTo(0, 0);
    else { get('view-result').scrollTop = 0; keepRow(before); showHeading(); }
  }

  function closeDetail() {
    go('data');
    const n = s.state.datasets.findIndex((d) => d.id === s.state.activeId) + 1;
    const button = document.querySelector(`[data-testid="dataset-${n}"] [data-testid="dataset-select"]`);
    if (button) button.focus({ preventScroll: true });
    if (button && !onScreen(button.getBoundingClientRect())) button.scrollIntoView({ block: 'center' });
  }

  for (const x of ['data', 'result', 'compare', 'explain']) get(`nav-${x}`).addEventListener('click', () => go(x));
  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));
  for (const node of [get('another-file'), part('compare-add')]) {
    node.addEventListener('click', () => { go('data'); view.focus('file-input'); });
  }
  part('close').addEventListener('click', closeDetail);
  get('view-result').addEventListener('keydown', (event) => { if (event.key === 'Escape') closeDetail(); });
  narrow.addEventListener('change', layout);
  // Výška hlavičky závisí od oznamov a jazyka; panel aj hlavička tabuľky sa lepia pod ňu.
  new ResizeObserver(([entry]) => {
    document.documentElement.style.setProperty('--head', `${entry.target.offsetHeight}px`);
  }).observe(document.querySelector('.top'));

  // ---- vstup ----

  function layoutInput(state) {
    const pending = state.pending.length > 0;
    document.body.toggleAttribute('data-empty', !state.datasets.length);
    for (const node of [get('intro-card'), part('input'), part('samples-box')]) node.hidden = pending;
    part('list').hidden = !state.datasets.length;
    fill(part('heading'), BF.t(state.datasets.length ? 'ui.heading' : 'ui.headingEmpty'));
  }

  get('paste-submit').addEventListener('click', () => { submitted = get('paste-input').value; });

  // Vložený text sa zmaže, až keď je z neho dataset; zatiaľ zmenený text ostáva.
  function clearUsedPaste(before, state) {
    const [source] = before.pending;
    const used = source && source.kind === 'paste' && state.datasets.length > before.datasets.length;
    if (!used || state.pending.some((x) => x.kind === 'paste')) return;
    if (get('paste-input').value === submitted) get('paste-input').value = '';
    submitted = null;
  }

  // Viac súborov za sebou: detail sa neotvára, výsledkom je tabuľka.
  async function inBatch(work) {
    batch = true;
    try { await work(); } finally { batch = false; }
    if (s.state.pending.length) return;
    go('data');
    const active = document.activeElement;
    const first = get('dataset-select');
    if (first && (active === document.body || !active.getClientRects().length)) first.focus({ preventScroll: true });
  }

  part('all-samples').addEventListener('click', (event) => !view.isRepeat(event) && inBatch(async () => {
    for (const { id } of BF.samples) await s.addSample(id);
  }));

  // Potvrdí súbor na rade a po ňom všetky, pri ktorých nie je čo riešiť.
  part('confirm-all').addEventListener('click', (event) => !view.isRepeat(event) && inBatch(async () => {
    await s.confirmPending();
    for (let next = s.state.pending[0]; next && !next.error && !next.warnings.length; next = s.state.pending[0]) {
      await s.confirmPending();
      if (s.state.pending[0] === next) break;
    }
  }));

  function renderSamples() {
    fill(part('all-samples'), BF.t('ui.allSamples', { n: BF.samples.length }));
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', {},
      el('button', { type: 'button', class: 'link', 'data-testid': `sample-${x.id}`, 'aria-describedby': `sample-${x.id}-info`,
        onclick: async () => {
          await s.addSample(x.id);
          // Ukážka, ktorá už bola aktívna, stav nezmení.
          if (s.state.datasets.some((d) => d.sampleId === x.id)) { go('result'); view.keepFocus('verdict'); }
        } }, x.name),
      el('p', { id: `sample-${x.id}-info` }, x.short, el('span', { class: 'under' }, x.kind)))));
  }

  function renderImport(state) {
    const rest = state.pendingTotal - state.pendingIndex;
    const blocked = !state.pending.length || Boolean(state.pending[0].error);
    part('confirm-all').hidden = rest < 1;
    part('confirm-all-hint').hidden = rest < 1;
    part('confirm-all').disabled = blocked;
    if (rest > 0) fill(part('confirm-all'), BF.t('ui.confirmAll', { n: rest + 1 }));
  }

  // ---- tabuľka súborov ----

  const svg = (tag, attrs, ...children) => el(`svg:${tag}`, attrs, ...children);
  const icon = (d) => svg('svg', { class: 'icon', viewBox: '0 0 16 16', 'aria-hidden': 'true' }, svg('path', { d }));
  // Záver matematickým znakom, aby sa stĺpec dal prebehnúť očami aj bez farby.
  const SIGN = { consistent: '=', small_deviation: '≈', inconclusive: '?', deviation: '≠', too_few: '–' };
  const RANK = ['consistent', 'small_deviation', 'inconclusive', 'deviation', 'too_few'];
  const sign = (code) => el('span', { class: 'sign', 'data-code': code, 'aria-hidden': 'true' }, SIGN[code]);

  // Tvary zodpovedajú značkám rady v grafe porovnania (SPEC, časť 6, seriesSlots).
  const SHAPES = ['M8 3.5a4.5 4.5 0 1 0 0 9a4.5 4.5 0 1 0 0-9z', 'M4 4h8v8H4z', 'M8 3l5.2 9H2.8z', 'M8 2.4L13.6 8L8 13.6L2.4 8z'];
  const seriesMark = (slot) => (slot === undefined ? el('span', { class: 'mark' })
    : svg('svg', { class: 'mark', viewBox: '0 0 16 16', 'aria-hidden': 'true', style: { color: `var(--bf-chart-series-${slot + 1})` } },
      svg('path', { d: SHAPES[slot] })));

  // Malý graf: stĺpce sú dáta, schodovitá čiara zákon. Mierka je vo všetkých riadkoch rovnaká;
  // stĺpec nad ňou je prerušený a má napísanú hodnotu.
  const MINI = { width: 162, plot: 36, height: 50 };
  function mini(dataset) {
    const { digits, n } = dataset.tests.first;
    const { expected, labels } = BF.stats.TESTS.first;
    const slot = MINI.width / labels.length;
    const top = expected[0] * 1.45;
    const y = (share) => MINI.plot - (Math.min(share, top) / top) * MINI.plot;
    const gap = 2.5;
    let label = BF.t('ui.miniEmpty');
    if (n) {
      const most = digits.reduce((a, b) => (Math.abs(b.diff) > Math.abs(a.diff) ? b : a));
      const list = digits.map((d) => BF.t('chart.barSimple', { digit: String(d.digit), n: d.count, observed: fmt.pct(d.observed), expected: fmt.pct(d.expected) }));
      label = BF.t('ui.mini', { list: list.join('; '), digit: String(most.digit), diff: fmt.pp(most.diff) });
    }
    // Hodnota orezaného stĺpca stojí vedľa neho nad nižšími stĺpcami: vpravo, inak vľavo. Zaberie šírku dvoch.
    const low = (i) => !digits[i] || digits[i].observed < top * 0.7;
    let taken = 0;                       // pokiaľ siaha predošlá hodnota
    function overValue(i) {
      const right = i < digits.length - 1 && low(i + 1) && low(i + 2);
      const from = (right ? i + 1 : i - 2) * slot;
      if ((!right && (i === 0 || !low(i - 1) || !low(i - 2))) || from < taken) return null;
      taken = from + 2 * slot;
      return svg('text', { class: 'over', x: right ? from + 2 : i * slot - 2, y: 9, 'text-anchor': right ? 'start' : 'end' }, fmt.pct(digits[i].observed, 0));
    }
    const steps = expected.map((share, i) => `${i ? 'L' : 'M'}${(i * slot).toFixed(2)} ${y(share).toFixed(2)}H${((i + 1) * slot).toFixed(2)}`).join('');
    return svg('svg', { class: 'mini', viewBox: `0 0 ${MINI.width} ${MINI.height}`, width: MINI.width, height: MINI.height, role: 'img', 'aria-label': label },
      digits.map((d, i) => {
        if (!d.count) return null;
        const x = i * slot + gap;
        const cut = d.observed > top;
        return [
          svg('rect', { class: d.flag ? 'bar flag' : 'bar', x: x.toFixed(2), y: y(d.observed).toFixed(2), width: (slot - 2 * gap).toFixed(2),
            height: Math.max(0.8, MINI.plot - y(d.observed)).toFixed(2) }),
          cut && svg('path', { class: 'cut', d: `M${x - 1.5} 9.5L${x + slot - 2 * gap + 1.5} 5.5` }),
          cut && overValue(i),
        ];
      }),
      svg('path', { class: 'law', d: steps }),
      svg('path', { class: 'base', d: `M0 ${MINI.plot + 0.5}H${MINI.width}` }),
      labels.map((digit, i) => svg('text', { class: digits[i].flag ? 'digit flag' : 'digit', x: (i + 0.5) * slot, y: MINI.height - 1.5,
        'text-anchor': 'middle' }, String(digit))));
  }

  // Tabuľka hovorí o prvej číslici; ostatné testy sú v podrobnom porovnaní. extra: stĺpce, ktoré zapne columns-toggle.
  const COLUMNS = [
    { key: 'pick', label: 'ui.colPick', quiet: true },
    { key: 'name', label: 'compare.name', of: (d) => d.name, sort: true },
    { key: 'n', label: 'compare.count', of: (d) => d.counts.used, sort: true },
    { key: 'verdict', label: 'column.verdict', of: (d) => RANK.indexOf(d.verdict.code), sort: true },
    { key: 'chart', label: 'ui.colChart' },
    { key: 'mad', label: 'column.mad', of: (d) => d.tests.first.mad.value, sort: true, extra: true },
    { key: 'chi2', label: 'column.chi2', of: (d) => d.tests.first.chi2.value, sort: true, extra: true },
    { key: 'excluded', label: 'ui.colExcluded', of: (d) => d.counts.excluded, sort: true, extra: true },
    { key: 'actions', label: 'ui.colActions', quiet: true },
  ];
  const columns = bind.disclosure(get('columns-toggle'), part('columns-hint'), { reveals: 'sort-mad sort-chi2',
    show: 'ui.columnsShow', hide: 'ui.columnsHide', onToggle: (open) => {
      // Triedenie podľa skrytého stĺpca by nebolo z čoho spoznať.
      if (!open && sort && COLUMNS.find((c) => c.key === sort.key).extra) sort = null;
      renderTable(s.state);
    } });

  // Poradie pridania drží číslo v kotve; triedenie mení len poradie riadkov. Chýbajúca hodnota je vždy dole.
  function sorted(datasets) {
    const list = datasets.map((d, i) => ({ d, n: i + 1 }));
    if (!sort) return list;
    const { of } = COLUMNS.find((c) => c.key === sort.key);
    const value = ({ d }) => of(d);
    const text = new Intl.Collator(BF.getLang(), { numeric: true });
    return list.sort((a, b) => {
      const [x, y] = [value(a), value(b)];
      if (x === null || y === null) return (x === null) - (y === null) || a.n - b.n;
      return sort.dir * (typeof x === 'string' ? text.compare(x, y) : x - y) || a.n - b.n;
    });
  }

  function head(column) {
    const label = BF.t(column.label);
    const attrs = { scope: 'col', role: 'columnheader', class: `c-${column.key}` };
    if (column.quiet) return el('th', attrs, el('span', { class: 'sr' }, label));
    if (!column.sort) return el('th', attrs, label);
    const dir = sort && sort.key === column.key ? sort.dir : 0;
    return el('th', { ...attrs, 'aria-sort': dir ? (dir > 0 ? 'ascending' : 'descending') : 'none' },
      el('button', { type: 'button', 'data-testid': `sort-${column.key}`, 'aria-label': BF.t('compare.sort', { column: label }),
        onclick: () => { sort = { key: column.key, dir: dir ? -dir : 1 }; renderTable(s.state); } },
      label, svg('svg', { class: 'arrow', viewBox: '0 0 10 12', 'aria-hidden': 'true' },
        svg('path', { d: 'M5 1L8.5 5H1.5z', class: dir > 0 ? 'on' : null }), svg('path', { d: 'M5 11L8.5 7H1.5z', class: dir < 0 ? 'on' : null }))));
  }

  function row({ d, n }, { state, slots, extra }) {
    const { mad, chi2 } = d.tests.first;
    const { code, params } = d.verdict;
    const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => { go('result'); get('verdict').focus({ preventScroll: true }); } });
    select.className = 'link';
    for (const [button, path] of [[reopen, 'M8 3v10M3 8h10'], [remove, 'M4 4l8 8M12 4l-8 8']]) {
      button.className = 'tool';
      fill(button, icon(path), el('span', {}, button.textContent));
    }
    const cell = (key, ...children) => {
      const column = COLUMNS.find((c) => c.key === key);
      return el('td', { role: 'cell', class: `c-${key}`, 'data-label': column.quiet ? null : BF.t(column.label) }, ...children);
    };
    const under = (text) => el('span', { class: 'under' }, text);
    const current = detail && d.id === state.activeId;
    return el('tbody', { role: 'rowgroup', 'data-testid': `dataset-${n}`, 'data-current': current ? '' : null },
      el('tr', { role: 'row', 'data-testid': state.datasets.length > 1 ? `compare-row-${n}` : null,
        // Klik kdekoľvek v riadku je skratka pre myš; klávesnica má tlačidlo s názvom.
        onclick: (event) => {
          if (event.target.closest('button, label, input') || String(getSelection())) return;
          select.click();
        } },
      cell('pick', el('label', {}, compare.toggle(d, n), seriesMark(slots.get(d.id)))),
      el('th', { scope: 'row', role: 'rowheader', class: 'c-name' }, select, under(view.columnName(d))),
      cell('n', el('span', {}, fmt.int(d.counts.used))),
      cell('verdict', sign(code), el('span', { class: 'words' }, el('span', {}, BF.t(`verdictShort.${code}`)),
        params.unsuitable ? under(BF.t('ui.unsuitable')) : null)),
      cell('chart', mini(d)),
      extra && [
        cell('mad', el('span', {}, fmt.num(mad.value, 5)), code !== 'too_few' && under(BF.madText(d.tests.first))),
        cell('chi2', el('span', {}, fmt.num(chi2.value, 3)), under(fmt.pText(chi2.p))),
        cell('excluded', el('span', {}, fmt.int(d.counts.excluded)))],
      cell('actions', reopen, remove)));
  }

  function renderTable(state) {
    const { datasets, compareIds, activeId, lang } = state;
    const many = datasets.length > 1;
    // Vedľa otvoreného detailu na ďalšie stĺpce nie je miesto, slová by sa v nich lámali.
    const extra = columns.open && !detail;
    get('columns-toggle').hidden = detail;
    part('columns-hint').hidden = !extra;
    if (!changed('table', datasets, compareIds, activeId, lang, detail, sort, columns.open)) return;
    if (!datasets.length) {
      sort = null;
      fill(part('table'));
      return;
    }
    const picked = datasets.filter((d) => compareIds.includes(d.id));
    const colors = many ? BF.chart.seriesSlots(picked) : [];
    const slots = new Map(picked.map((d, i) => [d.id, colors[i]]));
    fill(part('table'), el('table', { class: extra ? 'files wide' : 'files', role: 'table', 'data-testid': many ? 'compare-table' : null },
      el('caption', { class: 'sr' }, BF.t('dataset.list')),
      el('thead', { role: 'rowgroup' }, el('tr', { role: 'row' }, COLUMNS.filter((c) => extra || !c.extra).map(head))),
      sorted(datasets).map((x) => row(x, { state, slots, extra }))));
  }

  // ---- detail ----

  async function openRows(testId, digit, from) {
    opener = `${from}-${testId}-${digit}`;
    await s.selectDigit(testId, digit);
    const chosen = s.state.selectedDigit;
    // Aj keď bola číslica už vybraná a stav sa nezmenil.
    if (!chosen || chosen.testId !== testId || chosen.digit !== digit) return;
    get('rows-panel').focus({ preventScroll: true });
    get('rows-panel').scrollIntoView();
  }

  // Kotva s jednou hodnotou, ktorá je v HTML napevno.
  function put(name, item) {
    const node = get(name);
    node.hidden = !item;
    fill(node, item && item.text);
    if (item && item.value !== undefined) node.setAttribute('data-value', item.value);
    if (item && item.code) node.setAttribute('data-code', item.code);
  }

  const paragraphs = (list) => list.map((x) => el('p', {}, x));

  // Metodika nezávisí od dát, len od jazyka.
  function renderMethod() {
    const texts = view.method();
    fill(part('meaning'), paragraphs(texts.meaning));
    fill(part('method'),
      el('h3', {}, BF.t('formula.title')),
      el('dl', { class: 'formulas' }, texts.formulas.map((x) => el('div', {}, el('dt', {}, x.label), el('dd', {}, x.text)))),
      el('p', {}, texts.symbols),
      el('h3', {}, BF.t('method.title')), paragraphs(texts.method),
      el('h3', {}, BF.t('limits.title')), paragraphs(texts.limits));
  }

  function renderResult(state) {
    const dataset = activeOf(state);
    if (!dataset) {
      for (const node of [part('result-name'), get('verdict'), get('verdict-text'), part('warnings'), part('counts'), part('excluded'), get('flags'),
        part('stats')]) fill(node);
      for (const name of ['result-one', 'count-used', 'main-warning', 'result-note']) put(name, null);
      return;
    }
    const { testId, selectedDigit } = state;

    // Základ
    const { verdict, one, used, warning, note } = view.summary(dataset);
    fill(part('result-name'), dataset.name, el('span', { class: 'under' }, view.columnName(dataset)));
    get('verdict').setAttribute('data-code', verdict.code);
    fill(get('verdict'), sign(verdict.code), el('h3', {}, verdict.short), el('p', {}, verdict.text));
    put('result-one', one);
    put('count-used', used);
    put('main-warning', warning);
    put('result-note', note);
    BF.chart.mount(get('chart-first'), { kind: 'digits', dataset, testId: 'first', selectedDigit },
      { simple: true, height: 320, onDigit: (digit) => openRows('first', digit, 'bar') });

    // Podrobnosti
    const { before, main, after } = BF.verdictText(dataset);
    fill(get('verdict-text'), paragraphs(before), el('p', {}, el('strong', {}, main)), paragraphs(after));
    const warnings = view.warnings(dataset);
    fill(part('warnings'), warnings.length ? warnings.map((x) => view.value(x, 'li')) : el('li', {}, BF.t('warnings.none')));
    for (const id of TESTS) {
      get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
      const section = document.querySelector(`section[data-test="${id}"]`);
      section.hidden = id !== testId;
      if (section.hidden) continue;
      if (id !== 'first') {
        BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit }, { onDigit: (digit) => openRows(id, digit, 'bar'), height: 240 });
      }
      fill(section.lastElementChild, view.digitsTable(dataset, id, { selectedDigit, onDigit: (digit) => openRows(id, digit, 'digit') }));
    }
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), items.length > 0 && el('ul', {}, items.map((x) => el('li', {}, x.text, el('span', { class: 'under' }, x.direction)))));
    fill(part('stats'), view.stats(dataset, testId).map((x) => el('div', { class: x.key === 'verdict' ? 'whole' : null },
      el('dt', {}, x.label), view.value(x, 'dd'))));
    fill(part('counts'), view.counts(dataset).filter((x) => x.key !== 'used').map((x) => el('div', {}, el('dt', {}, x.label), view.value(x, 'dd'))));
    fill(part('excluded'), dataset.excluded.length
      ? el('ul', {}, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
        el('span', { class: 'reason' }, x.label), ' ', el('span', { class: 'number' }, x.text), ' ',
        el('span', { class: 'under' }, x.examples.join('; ')))))
      : el('p', {}, BF.t('excluded.none')));
  }

  // ---- prekreslenie ----

  function render(state) {
    const target = view.next(prev, state);
    const closed = prev.selectedDigit && !state.selectedDigit && prev.activeId === state.activeId;
    clearUsedPaste(prev, state);
    prev = state;
    parts.forEach((p) => p.update(state));
    layout();
    layoutInput(state);
    renderImport(state);
    columns.update();
    if (changed('lang', state.lang)) { renderSamples(); renderMethod(); }
    renderTable(state);
    if (changed('result', state.lang, activeOf(state), state.testId, state.selectedDigit)) renderResult(state);

    if (target === 'import') {
      go('data');
      const active = document.activeElement;
      if (active === document.body || !active.getClientRects().length) part('import-heading').focus({ preventScroll: true });
    }
    if (target === 'empty') go('data');
    if (target === 'result' && !batch) { go('result'); view.keepFocus('verdict'); }
    if (target === 'rows') get('rows-panel').scrollIntoView();
    if (closed) view.focus(opener, 'details-toggle');
  }

  render(s.state);
  go('data');
})();
