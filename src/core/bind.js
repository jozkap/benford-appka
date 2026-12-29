// Spojenie značiek návrhu s reláciou (U-10). API: docs/SPEC.md, časť 6.
// Návrh si napíše vlastné HTML s kotvami zo SPEC, časť 7, a tieto funkcie ho naplnia a pripoja udalosti.
// Nič nepresúvajú ani neštylizujú; skrývajú atribútom hidden. Chýbajúca kotva je chyba hneď pri spustení.
//
//   const parts = [BF.bind.input(root, s), BF.bind.import(root, s), …];     raz pri štarte
//   parts.forEach((p) => p.update(state));                                 pri každej zmene stavu
//
// [data-field] je obal ovládača aj s popisom: skrýva sa celý. [data-part="…"] sú nepovinné miesta bez kotvy.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const DELIMITERS = [';', ',', '\t', '|', 'space', 'none'];
  const FORMATS = ['comma', 'dot'];
  const TEST_IDS = ['first', 'second', 'first2'];
  const PREVIEW_COLUMNS = 30;            // toľko ďalších stĺpcov ukáže import okrem vybraného

  function find(root, name) {
    const node = root.querySelector(`[data-testid="${name}"]`);
    if (!node) throw new Error(`V stránke chýba kotva ${name}`);
    return node;
  }
  const part = (root, name) => root.querySelector(`[data-part="${name}"]`);
  const on = (node, type, listener) => node.addEventListener(type, listener);
  const anchors = (root, prefix, names) => Object.fromEntries(names.map((name) => [name, find(root, `${prefix}-${name}`)]));

  // Prvok so správami: bez správ je skrytý aj prázdny.
  function messages(node, texts) {
    if (node.childElementCount !== texts.length || texts.some((text, i) => node.children[i].textContent !== text)) {
      BF.fill(node, texts.map((text) => BF.el('p', {}, text)));
    }
    node.hidden = !texts.length;
  }

  // Možnosti sa menia, len keď treba: prepísanie otvoreného zoznamu by ho používateľovi zavrelo.
  function options(select, list, value) {
    const same = select.options.length === list.length
      && list.every(([v, text], i) => select.options[i].value === v && select.options[i].textContent === text);
    if (!same) BF.fill(select, list.map(([v, text]) => BF.el('option', { value: v }, text)));
    if (select.value !== value) select.value = value;
  }

  // ---- jazyk ----

  function lang(root, s) {
    const buttons = anchors(root, 'lang', ['sk', 'en']);
    for (const [code, button] of Object.entries(buttons)) on(button, 'click', () => s.setLang(code));
    let shown = null;
    return {
      update(state) {
        if (state.lang === shown) return;
        shown = state.lang;
        BF.applyI18n(document);
        for (const [code, button] of Object.entries(buttons)) button.setAttribute('aria-pressed', String(code === shown));
      },
    };
  }

  // ---- vstup: file-input, drop-zone, paste-input, paste-submit ----

  const hasFiles = (event) => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files');

  // dropTarget: kam sa dá súbor pustiť, predvolene drop-zone. Počas ťahania má data-dragging.
  function input(root, s, { dropTarget = find(root, 'drop-zone') } = {}) {
    const file = find(root, 'file-input');
    on(file, 'change', () => {
      s.addFiles(file.files);
      file.value = '';                 // ten istý súbor sa dá vybrať znova
    });
    const inside = (event) => dropTarget.contains(event.target) || dropTarget === document.body;
    for (const type of ['dragenter', 'dragover']) {
      on(document, type, (event) => {
        if (!hasFiles(event)) return;
        event.preventDefault();        // aj mimo cieľa: pustený súbor by inak nahradil stránku aj s dátami
        event.dataTransfer.dropEffect = inside(event) ? 'copy' : 'none';
        dropTarget.toggleAttribute('data-dragging', inside(event));
      });
    }
    on(document, 'dragleave', (event) => { if (!event.relatedTarget) dropTarget.removeAttribute('data-dragging'); });
    on(document, 'drop', (event) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dropTarget.removeAttribute('data-dragging');
      if (inside(event)) s.addFiles(event.dataTransfer.files);
    });
    const text = find(root, 'paste-input');
    let adding = null;                 // text, ktorý sa práve pridáva
    on(find(root, 'paste-submit'), 'click', async (event) => {
      const { value } = text;
      if (BF.view.isRepeat(event) || value === adding) return;
      adding = value;
      try { await s.addText(value); } finally { adding = null; }
    });
    // Odchod zo stránky dáta stratí. Ukážka sa dá otvoriť znova, na tú sa prehliadač nepýta.
    on(window, 'beforeunload', (event) => {
      if (!s.state.pending.length && s.state.datasets.every((d) => d.sampleId)) return;
      event.preventDefault();
      event.returnValue = true;        // starší Chrome a Safari
    });
    return { update() {} };
  }

  // ---- import ----

  // Tabuľka prvých riadkov; vybraný stĺpec má data-selected, posledný stĺpec je prečítané číslo.
  // Pri mnohých stĺpcoch ukáže vybraný a prvých 30 ďalších a povie, koľko ich chýba.
  function previewTable({ columns, preview, selection }) {
    const chosen = (i) => (columns[i].index === selection.column ? '' : null);
    let others = 0;
    const visible = [...columns.keys()].filter((i) => chosen(i) === '' || others++ < PREVIEW_COLUMNS);
    const hidden = columns.length - visible.length;
    return [hidden ? BF.el('p', {}, BF.t('import.columnsHidden', { n: hidden })) : null, BF.el('table', {},
      BF.el('caption', {}, BF.t('import.preview')),
      BF.el('thead', {}, BF.el('tr', {},
        BF.el('th', { scope: 'col' }, BF.t('import.row')),
        visible.map((i) => BF.el('th', { scope: 'col', 'data-selected': chosen(i) }, columns[i].letter)),
        BF.el('th', { scope: 'col' }, BF.t('import.value')))),
      BF.el('tbody', {}, preview.map((line) => BF.el('tr', {},
        BF.el('th', { scope: 'row' }, String(line.row)),
        visible.map((i) => BF.el('td', { 'data-selected': chosen(i) }, BF.fmt.cell(line.cells[i]))),
        BF.el('td', {}, line.reason ? BF.msg('reason', { code: line.reason }) : line.value === null ? '' : BF.fmt.num(line.value))))))];
  }

  // Stĺpce s rovnakým názvom rozlíši písmeno, ktoré majú aj v Exceli a v hlavičke ukážky.
  function columnOptions(columns) {
    const times = new Map();
    for (const { label } of columns) times.set(label, (times.get(label) || 0) + 1);
    return columns.map(({ index, label, letter, numericCount }) => [String(index), BF.t('import.columnOption', {
      label: label && times.get(label) > 1 ? BF.t('import.columnRepeated', { name: label, letter })
        : BF.view.columnName({ columnLabel: label, columnLetter: letter }),
      n: numericCount,
    })]);
  }

  // Nadpis importu; návrh mu nemusí nič pridávať, stačí data-i18n="import.title".
  function importHeading(panel) {
    const heading = part(panel, 'import-heading') || panel.querySelector('[data-i18n="import.title"]');
    if (!heading) throw new Error('V import-panel chýba nadpis s data-i18n="import.title"');
    if (!heading.hasAttribute('tabindex')) heading.tabIndex = -1;
    return heading;
  }

  function importPanel(root, s) {
    const panel = find(root, 'import-panel');
    const at = anchors(root, 'import', ['name', 'progress', 'sheet', 'column', 'header', 'delimiter', 'format',
      'preview', 'count', 'warning', 'error', 'confirm', 'cancel']);
    const field = (node) => node.closest('[data-field]') || node;
    const heading = importHeading(panel);
    on(at.sheet, 'change', () => s.updatePending({ sheet: Number(at.sheet.value) }));
    on(at.column, 'change', () => s.updatePending({ column: Number(at.column.value) }));
    on(at.header, 'change', () => s.updatePending({ header: at.header.checked }));
    on(at.delimiter, 'change', () => s.updatePending({ delimiter: at.delimiter.value }));
    on(at.format, 'change', () => s.updatePending({ numberFormat: at.format.value }));
    // Dvojklik by potvrdil alebo zrušil aj ďalší súbor, ktorý sa medzitým ukázal.
    on(at.confirm, 'click', async (event) => { if (BF.view.isRepeat(event)) return; await s.confirmPending(); BF.view.keepFocus('verdict', 'nav-result'); });
    on(at.cancel, 'click', async (event) => { if (BF.view.isRepeat(event)) return; await s.cancelPending(); BF.view.keepFocus('file-input', 'nav-data'); });

    let shown = null;          // {source, lang}
    return {
      update(state) {
        const [source] = state.pending;
        panel.hidden = !source;
        if (!source) { shown = null; return; }
        BF.fill(at.progress, BF.t('import.progress', { index: state.pendingIndex, total: state.pendingTotal }));

        // Kým sa zmena prepočítava, ovládače držia to, čo používateľ zvolil; starý stav by mu voľbu vrátil.
        const waiting = Boolean(state.busy) && shown !== null && shown.source.id === source.id;
        const { sheet, column, header, delimiter, numberFormat } = source.selection;
        const changed = !shown || shown.source !== source || shown.lang !== state.lang;
        const arrived = !shown || shown.source.id !== source.id;
        // Zoznam sa skladá len po zmene zdroja alebo jazyka (stĺpcov môžu byť tisíce), hodnota sa vracia vždy.
        const pick = (select, list, value) => {
          const wanted = waiting ? select.value : String(value);
          if (changed) options(select, list(), wanted);
          else if (select.value !== wanted) select.value = wanted;
        };
        pick(at.sheet, () => source.sheets.map((x, i) => [String(i), x.hidden ? BF.t('import.sheetHidden', { name: x.name }) : x.name]), sheet);
        pick(at.column, () => columnOptions(source.columns), column ?? '');
        pick(at.delimiter, () => DELIMITERS.map((x) => [x, BF.t(`delimiter.${x}`)]), delimiter ?? '');
        pick(at.format, () => FORMATS.map((x) => [x, BF.t(`format.${x}`)]), numberFormat);
        if (!waiting) at.header.checked = header;

        // Až po vykreslení: pohľad s importom ukáže návrh, ktorý beží po tejto funkcii.
        if (arrived) queueMicrotask(() => heading.focus({ preventScroll: true }));
        if (!changed) return;
        shown = { source, lang: state.lang };
        BF.fill(at.name, source.name);
        field(at.sheet).hidden = source.sheets.length < 2;
        field(at.delimiter).hidden = source.delimiter === null;
        field(at.column).hidden = !source.columns.length;
        BF.fill(at.preview, previewTable(source));
        BF.fill(at.count, BF.t('import.count', source.counts));
        at.count.setAttribute('data-value', source.counts.used);
        messages(at.warning, [...source.warnings.map((w) => BF.msg('warning', w)), ...(source.transposed ? [BF.t('import.transposed')] : [])]);
        messages(at.error, source.error ? [BF.msg('error', source.error)] : []);
        at.confirm.disabled = Boolean(source.error);
      },
    };
  }

  // ---- stav a oznamy ----

  // status má byť v HTML od začiatku s aria-live="polite", inak čítačka prvú zmenu neohlási.
  function status(root, s) {
    const node = find(root, 'status');
    let prev = s.state;
    let last = null;           // {key, dataset}
    return {
      update(state) {
        const removed = prev.datasets.find((d) => !state.datasets.some((x) => x.id === d.id));
        if (removed) last = { key: 'status.removed', dataset: removed };
        else if (state.activeId !== prev.activeId) last = { key: 'status.done', dataset: { id: state.activeId } };
        prev = state;
        let text = '';
        if (state.busy) text = BF.t(`busy.${state.busy.phase}`, { name: state.busy.name });
        else if (last) text = BF.t(last.key, { name: (state.datasets.find((d) => d.id === last.dataset.id) || last.dataset).name });
        if (node.textContent !== text) BF.fill(node, text);
      },
    };
  }

  // Prvok s [data-part="notices"] má v HTML role="alert" alebo aria-live; oznamy sa doň pridávajú po jednom.
  function notices(root, s) {
    const box = part(root, 'notices');
    if (!box) throw new Error('V stránke chýba [data-part="notices"]');
    const nodes = new Map();
    return {
      update(state) {
        for (const [id, node] of nodes) {
          if (state.notices.some((n) => n.id === id)) continue;
          const focused = node.contains(document.activeElement);
          node.remove();
          nodes.delete(id);
          if (focused) BF.view.focus('notice-dismiss', 'file-input', 'nav-data');
        }
        for (const notice of state.notices) {
          if (!nodes.has(notice.id)) {
            nodes.set(notice.id, box.appendChild(BF.el('div', { 'data-testid': 'notice' }, BF.el('p'),
              BF.el('button', { type: 'button', 'data-testid': 'notice-dismiss', onclick: () => s.dismissNotice(notice.id) }))));
          }
          const [text, button] = nodes.get(notice.id).children;
          const message = BF.msg('error', notice);
          if (text.textContent !== message) BF.fill(text, message);
          const label = BF.t('notice.dismiss');
          if (button.textContent !== label) BF.fill(button, label);
        }
      },
    };
  }

  // ---- podrobnosti ----

  // Obsah panela plní návrh; open: na začiatku rozbalené (len návrhy 2 a 5 od 1024 px).
  function details(root, { open = false } = {}) {
    const toggle = find(root, 'details-toggle');
    const panel = find(root, 'details-panel');
    const show = () => {
      toggle.setAttribute('aria-expanded', String(open));
      BF.fill(toggle, BF.t(open ? 'details.hide' : 'details.show'));
      panel.hidden = !open;
    };
    on(toggle, 'click', () => { open = !open; show(); });
    return { update: show };
  }

  // ---- riadky ----

  function rowsTable(dataset, rows) {
    const heads = [BF.t('rows.row'), BF.t('rows.value'), ...dataset.columns];
    return BF.el('table', {},
      BF.el('thead', {}, BF.el('tr', {}, heads.map((text) => BF.el('th', { scope: 'col' }, text)))),
      BF.el('tbody', {}, rows.items.map((item) => BF.el('tr', { 'data-testid': 'rows-item', 'data-row': item.row },
        BF.el('th', { scope: 'row' }, String(item.row)),
        [item.raw, ...item.cells].map((cell) => BF.el('td', {}, BF.fmt.cell(cell)))))));
  }

  // render(dataset, rows): vlastná podoba riadkov namiesto tabuľky; každý musí mať rows-item a data-row.
  function rows(root, s, { render = rowsTable } = {}) {
    const panel = find(root, 'rows-panel');
    const at = anchors(root, 'rows', ['total', 'prev', 'next', 'empty', 'close']);
    const list = part(root, 'rows-list');
    if (!list) throw new Error('V stránke chýba [data-part="rows-list"]');
    const title = part(root, 'rows-title');
    const range = part(root, 'rows-range');
    const turn = (step) => () => { const r = s.state.rows; if (r) s.loadRows(Math.max(0, r.offset + step)); };
    on(at.prev, 'click', turn(-50));
    on(at.next, 'click', turn(50));
    on(at.close, 'click', async () => {
      const { testId, digit } = s.state.selectedDigit || {};
      await s.selectDigit(testId || 'first', null);
      BF.view.keepFocus(`digit-${testId}-${digit}`, `test-${testId}`, 'nav-result');
    });
    let shown = [];
    return {
      update(state) {
        const { selectedDigit: chosen, rows: page, lang: language } = state;
        if (shown[0] === chosen && shown[1] === page && shown[2] === language) return;
        shown = [chosen, page, language];
        panel.hidden = !chosen;
        // Kým sa riadky načítavajú, rows-total nemá data-value a zoznam je prázdny.
        panel.setAttribute('aria-busy', String(Boolean(chosen) && !page));
        at.empty.hidden = !page || page.total > 0;
        BF.fill(at.empty, BF.t('rows.empty'));
        if (title && chosen) BF.fill(title, BF.t(`rows.title.${chosen.testId}`, { digit: String(chosen.digit) }));
        if (!page) {
          BF.fill(list);
          BF.fill(at.total);
          at.total.removeAttribute('data-value');
          if (range) BF.fill(range);
          at.prev.disabled = true;
          at.next.disabled = true;
          return;
        }
        const { total, offset, items } = page;
        BF.fill(at.total, BF.t('rows.total', { n: total }));
        at.total.setAttribute('data-value', total);
        if (range) BF.fill(range, total ? BF.t('rows.range', { from: offset + 1, to: offset + items.length, total }) : '');
        BF.fill(list, total ? render(state.datasets.find((d) => d.id === page.datasetId), page) : null);
        const focused = document.activeElement;
        at.prev.disabled = offset === 0;
        at.next.disabled = offset + items.length >= total;
        // Na kraji zoznamu sa práve použité tlačidlo vypne; fokus prejde na druhé.
        if (focused === at.next && at.next.disabled) at.prev.focus();
        if (focused === at.prev && at.prev.disabled) at.next.focus();
      },
    };
  }

  // ---- export ----

  // ownPrint: návrh má vlastné štýly @media print a Ctrl+P má tlačiť jeho stránku, nie správu.
  function exportButtons(root, s, { ownPrint = false } = {}) {
    if (!ownPrint) on(window, 'beforeprint', () => { if (active()) BF.exports.prepare([active()]); });
    const at = anchors(root, 'export', ['png', 'csv', 'report']);
    const active = () => s.state.datasets.find((d) => d.id === s.state.activeId);
    on(at.png, 'click', () => BF.exports.png({ kind: 'digits', dataset: active(), testId: s.state.testId })
      .catch((err) => s.addNotice(err.code)));
    on(at.csv, 'click', () => BF.exports.csv(active()));
    on(at.report, 'click', () => BF.exports.print([active()]));
    return { update(state) { for (const node of Object.values(at)) node.disabled = !state.activeId; } };
  }

  // ---- porovnanie ----

  // Tabuľka má všetky súbory; graf, upozornenie a CSV len zaškrtnuté. Zoznam zaškrtávacích polí skladá návrh cez toggle().
  // table: false, ak si tabuľku kreslí návrh sám. chart: opts pre BF.chart.mount.
  function compare(root, s, { table = true, chart: chartOptions = {} } = {}) {
    const at = anchors(root, 'compare', ['empty', 'test', 'limit', 'size-warning', 'chart', 'export-csv']);
    const slot = part(root, 'compare-table');
    if (table && !slot) throw new Error('V stránke chýba [data-part="compare-table"]');
    const content = part(root, 'compare-content');       // všetko, čo má zmysel až od dvoch súborov
    let testId = 'first';
    let limited = false;
    let shown = [];
    const chosen = (state) => state.datasets.filter((d) => state.compareIds.includes(d.id));

    function update(state) {
      const { datasets, compareIds, lang: language } = state;
      if (shown[0] === datasets && shown[1] === compareIds && shown[2] === language && shown[3] === testId) return;
      if (shown[0] !== datasets || shown[1] !== compareIds) limited = false;
      shown = [datasets, compareIds, language, testId];
      const enough = datasets.length > 1;
      const picked = chosen(state);
      at.empty.hidden = enough;
      BF.fill(at.empty, enough ? null : BF.t('compare.empty', { n: 2 - datasets.length }));
      if (content) content.hidden = !enough;
      options(at.test, TEST_IDS.map((id) => [id, BF.t(`test.${id}`)]), testId);
      messages(at.limit, limited ? [BF.t('compare.limit')] : []);
      messages(at['size-warning'], enough && BF.view.sizesDiffer(picked, testId) ? [BF.t('compare.size')] : []);
      at['export-csv'].disabled = !picked.length;
      if (table) BF.fill(slot, enough ? BF.view.compareTable(datasets, testId) : null);
      at.chart.hidden = !enough;
      if (enough) BF.chart.mount(at.chart, { kind: 'compare', datasets: picked, testId }, chartOptions);
    }

    on(at.test, 'change', () => { testId = at.test.value; update(s.state); });
    on(at['export-csv'], 'click', () => BF.exports.compareCsv(chosen(s.state), testId));

    return {
      update,
      // Zaškrtávacie pole compare-toggle-<n>; n je poradie datasetu od 1. Popis dá návrh, inak ostane aria-label.
      toggle(dataset, n) {
        const box = BF.el('input', { type: 'checkbox', 'data-testid': `compare-toggle-${n}`,
          'aria-label': BF.t('compare.toggle', { name: dataset.name }), checked: s.state.compareIds.includes(dataset.id) });
        on(box, 'change', async () => {
          limited = !await s.toggleCompare(dataset.id);
          box.checked = s.state.compareIds.includes(dataset.id);
          messages(at.limit, limited ? [BF.t('compare.limit')] : []);
        });
        return box;
      },
    };
  }

  // ---- vysvetlenie ----

  // Rozsah, krok a začiatočnú hodnotu posuvníka určuje HTML návrhu. chart: opts pre BF.chart.mount.
  function explain(root, s, { chart: chartOptions = {} } = {}) {
    const at = anchors(root, 'explain', ['rate', 'chart', 'text']);
    const label = part(root, 'explain-rate-value');
    const draw = () => {
      const ratePct = Number(at.rate.value);
      const { shares, counts, note } = BF.explain.growth({ ratePct });
      const steps = counts.reduce((a, b) => a + b, 0);
      const rate = BF.fmt.pct(ratePct / 100);
      const rateText = BF.t('explain.rateValue', { rate });
      at.rate.setAttribute('aria-valuetext', rateText);
      if (label) BF.fill(label, rateText);
      BF.fill(at.text, [
        BF.t('explain.live', { rate, share: BF.fmt.pct(shares[0]), steps, expected: BF.fmt.pct(BF.stats.expected('first')[0]) }),
        note && BF.t(`explain.${note}`), BF.t('explain.why'),
      ].filter(Boolean).map((text) => BF.el('p', {}, text)),
      ['when', 'whenNot'].map((key) => BF.el('div', {}, BF.el('h3', {}, BF.t(`explain.${key}Title`)), BF.el('p', {}, BF.t(`explain.${key}`)))));
      BF.chart.mount(at.chart, { kind: 'explain', shares, observedLabel: BF.t('chart.sequence') }, chartOptions);
    };
    on(at.rate, 'input', draw);
    let shown = null;
    return { update(state) { if (state.lang !== shown) { shown = state.lang; draw(); } } };
  }

  BF.bind = { lang, input, import: importPanel, status, notices, details, rows, exports: exportButtons, compare, explain };
})();
