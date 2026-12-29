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

  // ---- rozbaľovacie časti ----

  // Tlačidlo s aria-expanded a časť, ktorú ukáže. Kým je zatvorená, má tlačidlo data-reveals (SPEC, časť 7, pravidlo 3).
  // show, hide: kľúče textu; bez nich si text určí návrh. Text ide do [data-part="label"] v tlačidle, ak tam je.
  // keepOpen: klik len otvára (záložka), zatvára set(false). onToggle(open) sa volá po každej zmene.
  function disclosure(button, panel, { reveals, show, hide = show, open = false, keepOpen = false, onToggle = () => {} } = {}) {
    function update() {
      panel.hidden = !open;
      button.setAttribute('aria-expanded', String(open));
      if (open || !reveals) button.removeAttribute('data-reveals');
      else button.setAttribute('data-reveals', reveals);
      if (!show) return;
      const label = part(button, 'label') || button;
      const text = BF.t(open ? hide : show);
      if (label.textContent !== text) BF.fill(label, text);
    }
    function set(next) {
      if (open === next) return;
      open = next;
      update();
      onToggle(open);
    }
    on(button, 'click', () => set(keepOpen || !open));
    update();
    return { update, set, get open() { return open; } };
  }

  // ---- úvodná karta: intro-card ----

  // Texty sú v HTML cez data-i18n="intro.*". Obrázok zákona ide do [data-part="intro-chart"]. chart: opts pre BF.chart.mount.
  function intro(root, s, { chart: chartOptions = {} } = {}) {
    const slot = part(find(root, 'intro-card'), 'intro-chart');
    if (!slot) throw new Error('V intro-card chýba [data-part="intro-chart"]');
    let shown = null;
    return {
      update(state) {
        if (state.lang === shown) return;
        shown = state.lang;
        BF.chart.mount(slot, { kind: 'law' }, chartOptions);
      },
    };
  }

  // ---- „O ukážkach“: samples-toggle, about-<id> ----

  // Dlhé opisy a zdroje všetkých ukážok na jednom mieste, v [data-part="samples-about"].
  function samples(root, s) {
    const box = part(root, 'samples-about');
    if (!box) throw new Error('V stránke chýba [data-part="samples-about"]');
    const more = disclosure(find(root, 'samples-toggle'), box, { reveals: 'about-*', show: 'sample.info', hide: 'sample.infoHide' });
    let shown = null;
    return {
      update(state) {
        if (state.lang === shown) return;
        shown = state.lang;
        more.update();
        BF.fill(box, BF.samples.map(BF.view.sample).map((x) => BF.el('div', { 'data-testid': `about-${x.id}` },
          BF.el('h3', {}, x.name), BF.el('p', {}, x.about), BF.el('p', {}, x.source))));
      },
    };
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

  // ---- vstup: file-input, drop-zone, paste-open, paste-input, paste-submit ----

  const hasFiles = (event) => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files');

  // dropTarget: kam sa dá súbor pustiť, predvolene drop-zone. Počas ťahania má data-dragging.
  // Tlačidlá [data-part="file-open"] kdekoľvek v stránke otvoria výber súboru; vkladanie je v [data-part="paste-box"].
  function input(root, s, { dropTarget = find(root, 'drop-zone') } = {}) {
    const file = find(root, 'file-input');
    on(file, 'change', () => {
      s.addFiles(file.files);
      file.value = '';                 // ten istý súbor sa dá vybrať znova
    });
    for (const button of root.querySelectorAll('[data-part="file-open"]')) on(button, 'click', () => file.click());
    const box = part(root, 'paste-box');
    if (!box) throw new Error('V stránke chýba [data-part="paste-box"]');
    const paste = disclosure(find(root, 'paste-open'), box, {
      reveals: 'paste-input paste-submit', show: 'input.pasteOpen', hide: 'input.pasteClose' });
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
    return { update: paste.update };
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

  // Veta s počtom a prvými číslami tak, ako sú v súbore; podľa nich používateľ spozná správny stĺpec.
  function foundText({ counts, preview, columns, selection }) {
    const at = columns.findIndex((c) => c.index === selection.column);
    const examples = preview.filter((line) => line.value !== null).slice(0, 3).map((line) => BF.view.cut(BF.fmt.cell(line.cells[at]).trim()));
    if (!examples.length) return BF.t('import.foundOnly', { n: counts.used });
    const last = examples.pop();
    return BF.t('import.found', { n: counts.used,
      examples: examples.length ? BF.t('list.and', { list: examples.join(', '), last }) : last });
  }

  // Nastavenia a ukážka riadkov sú v [data-part="import-options"] pod import-more. Otvoria sa samy, keď je čo riešiť.
  function importPanel(root, s) {
    const panel = find(root, 'import-panel');
    const at = anchors(root, 'import', ['name', 'progress', 'sheet', 'column', 'header', 'delimiter', 'format',
      'preview', 'count', 'warning', 'error', 'confirm', 'cancel']);
    const field = (node) => node.closest('[data-field]') || node;
    const heading = importHeading(panel);
    const box = part(panel, 'import-options');
    if (!box) throw new Error('V import-panel chýba [data-part="import-options"]');
    const more = disclosure(find(root, 'import-more'), box, {
      reveals: 'import-sheet import-header import-delimiter import-format import-preview', show: 'import.more', hide: 'import.less' });
    const total = part(panel, 'import-total');       // nepovinné: použité z koľkých hodnôt
    let needed = false;
    on(at.sheet, 'change', () => s.updatePending({ sheet: Number(at.sheet.value) }));
    on(at.column, 'change', () => s.updatePending({ column: Number(at.column.value) }));
    on(at.header, 'change', () => s.updatePending({ header: at.header.checked }));
    on(at.delimiter, 'change', () => s.updatePending({ delimiter: at.delimiter.value }));
    on(at.format, 'change', () => s.updatePending({ numberFormat: at.format.value }));
    // Dvojklik by potvrdil alebo zrušil aj ďalší súbor, ktorý sa medzitým ukázal.
    on(at.confirm, 'click', async (event) => { if (BF.view.isRepeat(event)) return; await s.confirmPending(); BF.view.keepFocus('verdict', 'nav-result'); });
    // Pri súbore bez čísel je jediný zmysluplný krok vybrať iný, preto ho Zrušiť rovno ponúkne.
    const wantsAnother = (state) => state.pending.length > 0 && state.pendingIndex === state.pendingTotal
      && Boolean(state.pending[0].error) && state.pending[0].error.code === 'no_numbers_file';
    on(at.cancel, 'click', async (event) => {
      if (BF.view.isRepeat(event)) return;
      const another = wantsAnother(s.state);
      await s.cancelPending();
      BF.view.keepFocus('file-input', 'nav-data');
      if (another) find(root, 'file-input').click();
    });

    let shown = null;          // {source, lang}
    return {
      update(state) {
        const [source] = state.pending;
        panel.hidden = !source;
        if (!source) { shown = null; return; }
        // „1 z 1“ nič nehovorí.
        at.progress.hidden = state.pendingTotal < 2;
        BF.fill(at.progress, BF.t('import.progress', { index: state.pendingIndex, total: state.pendingTotal }));
        const cancel = BF.t(wantsAnother(state) ? 'import.another' : 'import.cancel');
        if (at.cancel.textContent !== cancel) BF.fill(at.cancel, cancel);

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
        BF.fill(at.count, foundText(source));
        if (total) BF.fill(total, BF.t('import.count', source.counts));
        at.count.setAttribute('data-value', source.counts.used);
        messages(at.warning, [...source.warnings.map((w) => BF.msg('warning', w)), ...(source.transposed ? [BF.t('import.transposed')] : [])]);
        messages(at.error, source.error ? [BF.msg('error', source.error)] : []);
        at.confirm.disabled = Boolean(source.error);
        const need = !at.warning.hidden || !at.error.hidden || source.sheets.length > 1;
        if (arrived) more.set(need);
        else if (need && !needed) more.set(true);
        needed = need;
        more.update();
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
        else if (last) {
          const dataset = state.datasets.find((d) => d.id === last.dataset.id) || last.dataset;
          text = BF.t(last.key, { name: dataset.name, ...(dataset.verdict ? { verdict: BF.t(`verdictShort.${dataset.verdict.code}`) } : {}) });
        }
        if (node.textContent !== text) BF.fill(node, text);
      },
    };
  }

  // Prvok s [data-part="notices"] má v HTML role="alert" alebo aria-live; oznamy sa doň pridávajú po jednom.
  function notices(root, s) {
    const box = part(root, 'notices');
    if (!box) throw new Error('V stránke chýba [data-part="notices"]');
    const nodes = new Map();
    let undo = null;           // {id, node}: ponuka vrátiť posledný odstránený súbor
    function offerUndo({ removed }) {
      if (undo && (!removed || removed.id !== undo.id)) {
        const focused = undo.node.contains(document.activeElement);
        undo.node.remove();
        undo = null;
        if (focused) BF.view.focus('dataset-select', 'file-input', 'nav-data');
      }
      if (!removed) return;
      if (!undo) {
        const button = (name, onclick) => BF.el('button', { type: 'button', 'data-testid': name, onclick });
        undo = { id: removed.id, node: box.appendChild(BF.el('div', { 'data-testid': 'removed', 'data-kind': 'info' }, BF.el('p'),
          BF.el('span', { class: 'undo-buttons' }, button('removed-undo', () => s.restore()), button('removed-dismiss', () => s.dismissRemoved())))) };
      }
      const [text, buttons] = undo.node.children;
      BF.fill(text, BF.t('status.removed', { name: removed.name }));
      BF.fill(buttons.children[0], BF.t('undo.remove'));
      BF.fill(buttons.children[1], BF.t('notice.dismiss'));
    }
    let offered = [];
    return {
      update(state) {
        if (offered[0] !== state.removed || offered[1] !== state.lang) offerUndo(state);
        offered = [state.removed, state.lang];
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

  // Čo smie čakať na details-toggle. V základnom pohľade z toho nesmie byť vidno nič.
  const DETAILS = ['details-panel', 'verdict-*', 'count-total', 'count-excluded', 'excluded-*', 'warning-*', 'flags', 'test-*',
    'chart-second', 'chart-first2', 'bar-second-*', 'bar-first2-*', 'digits-*', 'digit-*', 'chi2-*', 'df-*', 'p-*', 'mad-*',
    'level-*', 'skipped-*', 'export-csv'].join(' ');

  // Obsah panela plní návrh. Po každom novom vyhodnotení a po výbere iného súboru sa zatvorí.
  // opts ako pri disclosure: záložka použije keepOpen a vlastné show.
  // closeClass: trieda tlačidla „Skryť“, ktoré sa pridá na koniec panela; null ho nepridá.
  function details(root, s, { closeClass = '', ...opts } = {}) {
    const toggle = find(root, 'details-toggle');
    const panel = find(root, 'details-panel');
    const more = disclosure(toggle, panel, { reveals: DETAILS, show: 'details.show', hide: 'details.hide', ...opts });
    const close = closeClass === null ? null : panel.appendChild(BF.el('button', { type: 'button', 'data-testid': 'details-close',
      class: closeClass || null, onclick: () => {
        more.set(false);
        toggle.focus({ preventScroll: true });
        toggle.scrollIntoView({ block: 'center' });
      } }));
    let { activeId } = s.state;
    return {
      set: more.set,
      get open() { return more.open; },
      update(state) {
        if (state.activeId !== activeId) {
          activeId = state.activeId;
          more.set(false);
        }
        more.update();
        if (close) BF.fill(close, BF.t('details.hide'));
      },
    };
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

  // Tlač, aj cez Ctrl+P, je vždy celá správa: stránka má podrobnosti zvyčajne zatvorené.
  function exportButtons(root, s) {
    on(window, 'beforeprint', () => { if (active()) BF.exports.prepare([active()]); });
    const at = anchors(root, 'export', ['png', 'csv', 'report']);
    const active = () => s.state.datasets.find((d) => d.id === s.state.activeId);
    // So zatvorenými podrobnosťami je na obrazovke len graf prvej číslice, hoci zvolený test mohol zostať iný.
    const panel = find(root, 'details-panel');
    const shownTest = () => (panel.hidden ? 'first' : s.state.testId);
    on(at.png, 'click', () => BF.exports.png({ kind: 'digits', dataset: active(), testId: shownTest() })
      .catch((err) => s.addNotice(err.code)));
    on(at.csv, 'click', () => BF.exports.csv(active()));
    on(at.report, 'click', () => BF.exports.print([active()]));
    return { update(state) { for (const node of Object.values(at)) node.disabled = !state.activeId; } };
  }

  // ---- porovnanie ----

  // Základ: tabuľka súbor, počet, záver a graf prvej číslice. Technické hodnoty, voľba testu a CSV sú v compare-details.
  // Tabuľky majú všetky súbory; graf, upozornenie a CSV len zaškrtnuté. Zoznam zaškrtávacích polí skladá návrh cez toggle().
  // table: false, ak si základnú tabuľku kreslí návrh sám. chart: opts pre BF.chart.mount.
  function compare(root, s, { table = true, chart: chartOptions = {} } = {}) {
    const at = anchors(root, 'compare', ['empty', 'test', 'limit', 'size-warning', 'chart', 'export-csv']);
    const slot = part(root, 'compare-table');
    if (table && !slot) throw new Error('V stránke chýba [data-part="compare-table"]');
    const detail = part(root, 'compare-detail-table');
    if (!detail) throw new Error('V stránke chýba [data-part="compare-detail-table"]');
    const more = disclosure(find(root, 'compare-more'), find(root, 'compare-details'), {
      reveals: 'compare-details compare-test compare-size-warning compare-detail-* compare-export-csv',
      show: 'compare.more', hide: 'compare.less', onToggle: () => update(s.state) });
    const content = part(root, 'compare-content');       // všetko, čo má zmysel až od dvoch súborov
    let testId = 'first';
    let limited = false;
    let shown = [];
    const chosen = (state) => state.datasets.filter((d) => state.compareIds.includes(d.id));

    function update(state) {
      const { datasets, compareIds, lang: language } = state;
      const charted = more.open ? testId : 'first';
      const now = [datasets, compareIds, language, testId, charted];
      if (now.every((x, i) => x === shown[i])) return;
      if (shown[0] !== datasets || shown[1] !== compareIds) limited = false;
      shown = now;
      more.update();
      const enough = datasets.length > 1;
      const picked = chosen(state);
      at.empty.hidden = enough;
      BF.fill(at.empty, enough ? null : BF.t('compare.empty', { n: 2 - datasets.length }));
      if (content) content.hidden = !enough;
      options(at.test, TEST_IDS.map((id) => [id, BF.t(`test.${id}`)]), testId);
      messages(at.limit, limited ? [BF.t('compare.limit')] : []);
      messages(at['size-warning'], enough && BF.view.sizesDiffer(picked, testId) ? [BF.t('compare.size')] : []);
      at['export-csv'].disabled = !picked.length;
      if (table) BF.fill(slot, enough ? BF.view.compareTable(datasets) : null);
      BF.fill(detail, enough ? BF.view.compareDetails(datasets, testId) : null);
      at.chart.hidden = !enough;
      if (enough) BF.chart.mount(at.chart, { kind: 'compare', datasets: picked, testId: charted }, { simple: true, ...chartOptions });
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
      const { shares, note } = BF.explain.growth({ ratePct });
      const rate = BF.fmt.pct(ratePct / 100);
      const rateText = BF.t('explain.rateValue', { rate });
      at.rate.setAttribute('aria-valuetext', rateText);
      if (label) BF.fill(label, rateText);
      BF.fill(at.text, [
        BF.t('explain.live', { rate, share: BF.fmt.pct(shares[0]), expected: BF.fmt.pct(BF.stats.expected('first')[0]) }),
        note && BF.t(`explain.${note}`),
      ].filter(Boolean).map((text) => BF.el('p', {}, text)),
      ['when', 'whenNot'].map((key) => BF.el('div', {}, BF.el('h3', {}, BF.t(`explain.${key}Title`)),
        BF.el('ul', {}, [1, 2, 3].map((i) => BF.el('li', {}, BF.t(`explain.${key}${i}`)))))));
      BF.chart.mount(at.chart, { kind: 'explain', shares, observedLabel: BF.t('chart.sequence') }, { simple: true, ...chartOptions });
    };
    on(at.rate, 'input', draw);
    let shown = null;
    return { update(state) { if (state.lang !== shown) { shown = state.lang; draw(); } } };
  }

  BF.bind = { disclosure, intro, samples, lang, input, import: importPanel, status, notices, details, rows, exports: exportButtons, compare, explain };
})();
