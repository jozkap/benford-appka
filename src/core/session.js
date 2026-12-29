// BF.createSession: stav appky (U-7). API: docs/SPEC.md, časť 6. DOM sa nedotýka.
// Výpočty bežia vo Workeri zo skriptu #bf-core; keď sa nedá spustiť (Node, starší prehliadač),
// použije sa ten istý engine v hlavnom vlákne.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const MAX_FILE_BYTES = 50 * 1024 * 1024;
  const MAX_COMPARE = 4;

  // ---- spojenie s enginom: call(method, args, transfer) ----

  function localClient() {
    const engine = BF.createEngine();
    return {
      async call(method, args) {
        await new Promise((resolve) => { setTimeout(resolve, 0); });   // stránka stihne ukázať stav
        return engine[method](...args);
      },
    };
  }

  // Resolve null, ak sa Worker nespustí. Do ohlásenia {ready} sa mu nič neposiela, takže sa nič nestratí.
  function startWorker(code, onCrash) {
    return new Promise((resolve) => {
      let worker;
      let url;
      try {
        url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        worker = new Worker(url);
      } catch {
        if (url) URL.revokeObjectURL(url);
        resolve(null);
        return;
      }
      const waiting = new Map();
      let running = false;
      let lastId = 0;

      const crash = () => {
        worker.terminate();
        URL.revokeObjectURL(url);
        if (!running) {
          resolve(null);
          return;
        }
        for (const { reject } of waiting.values()) reject(new BF.Err('internal'));
        waiting.clear();
        onCrash();
      };
      worker.onerror = (event) => {
        event.preventDefault();
        crash();
      };
      worker.onmessageerror = crash;
      worker.onmessage = ({ data }) => {
        if (data.ready) {
          running = true;
          URL.revokeObjectURL(url);
          resolve({
            call: (method, args, transfer = []) => new Promise((done, reject) => {
              waiting.set(++lastId, { done, reject });
              worker.postMessage({ id: lastId, method, args }, transfer);
            }),
          });
          return;
        }
        const { done, reject } = waiting.get(data.id);
        waiting.delete(data.id);
        if (data.error) reject(new BF.Err(data.error.code, data.error.params));
        else done(data.result);
      };
    });
  }

  function createClient(onCrash) {
    let current = null;
    const start = async () => {
      const script = typeof document === 'undefined' ? null : document.getElementById('bf-core');
      const client = script && typeof Worker === 'function'
        ? await startWorker(script.textContent, () => {
          current = null;          // ďalšie volanie spustí nový, prázdny Worker
          onCrash();
        }) : null;
      return client || localClient();
    };
    return async (method, args, transfer) => (await (current ||= start())).call(method, args, transfer);
  }

  // ---- pomocné ----

  // „data.csv“, potom „data.csv (2)“; hľadá od poradia, ktoré názov už mal.
  function uniqueName(base, taken, from = 1) {
    for (let i = from; ; i++) {
      const name = i === 1 ? base : `${base} (${i})`;
      if (!taken.has(name)) return { name, order: i };
    }
  }

  const insert = (list, at, item) => [...list.slice(0, at), item, ...list.slice(at)];

  const normalizeLabel = (text) => text.replace(/\s+/g, ' ').trim();

  function assertDigit(testId, digit) {
    const test = Object.hasOwn(BF.stats.TESTS, testId) ? BF.stats.TESTS[testId] : null;
    if (!test) throw new TypeError(`Neznámy test: ${testId}`);
    if (digit !== null && !test.labels.includes(digit)) throw new TypeError(`Test ${testId} nemá číslicu ${digit}`);
  }

  BF.createSession = function createSession({ onChange = () => {} } = {}) {
    let state = Object.freeze({
      lang: BF.getLang(),
      busy: null,
      pending: [],
      pendingTotal: 0,
      pendingIndex: 0,
      datasets: [],
      activeId: null,
      testId: 'first',
      selectedDigit: null,
      rows: null,
      compareIds: [],
      notices: [],
      removed: null,
    });
    let undo = null;           // čo treba na vrátenie posledného odstránenia
    let lastId = 0;
    let handled = 0;           // potvrdené a zrušené importy z tejto dávky
    let reading = 0;           // súbory z dávky, ktoré ešte len čakajú na prečítanie
    let queue = Promise.resolve();
    // Názvy, ktoré dáva appka (ukážka, vložené čísla), sa prekladajú; názvy súborov nie.
    const naming = new Map();  // id zdroja alebo datasetu -> {base: () => string, order}
    const selections = new Map();   // id datasetu -> výber v zdroji, pre reopen

    const nextId = (prefix) => `${prefix}${++lastId}`;

    function set(patch) {
      const next = { ...state, ...patch };
      const { length } = next.pending;
      if (length + reading === 0) handled = 0;
      next.pendingTotal = handled + length + reading;
      next.pendingIndex = length ? handled + 1 : 0;
      state = Object.freeze(next);
      try {
        onChange(state);
      } catch (err) {
        // Chyba vo vykresľovaní nesmie rozbiť stav ani sa stratiť.
        queueMicrotask(() => { throw err; });
      }
    }

    function notify(code, params = {}) {
      const same = (n) => n.code === code && n.params.name === params.name;
      set({ notices: [...state.notices.filter((n) => !same(n)), { id: nextId('n'), code, params }] });
    }

    // Nový pokus: staré chyby aj ponuka vrátiť odstránené už neplatia. Volá sa hneď pri kliknutí, aby
    // nezmizla chyba súboru, ktorý sa ešte len číta.
    function freshStart() {
      if (state.notices.length) set({ notices: [] });
      forgetRemoved();
    }

    // Do tejto chvíle si engine súbor odstráneného datasetu drží.
    function forgetRemoved() {
      if (!undo) return;
      const { id } = undo.dataset;
      undo = null;
      set({ removed: null });
      enqueue(() => {
        selections.delete(id);
        return release(id);
      });
    }

    // Očakávaná chyba je notice; neočakávaná tiež, ale stopa zostane v konzole.
    function report(err, name) {
      const known = err instanceof BF.Err;
      if (!known) console.error(err);
      notify(known ? err.code : 'internal', { ...(known ? err.params : {}), ...(name ? { name } : {}) });
    }

    const call = createClient(() => {
      // Worker spadol aj s načítanými súbormi. Hotové výsledky zostávajú, rozpracované importy nie.
      set({ pending: [], rows: null, selectedDigit: null });
    });

    // Operácie idú v poradí volania. Chyba jednej nezastaví ďalšie.
    function enqueue(operation) {
      const done = queue.then(operation);
      const settled = done.then(() => {}, () => {}).then(() => {
        if (state.busy) set({ busy: null });
      });
      queue = settled;
      return done.then(() => settled);
    }

    const busy = (phase, name) => set({ busy: { phase, name } });
    const activeDataset = () => state.datasets.find((d) => d.id === state.activeId) || null;

    // ---- zdroje ----

    async function openSource(input, base, transfer) {
      const id = nextId('s');
      const source = await call('open', [{ ...input, id, name: base() }], transfer);
      naming.set(id, { base });
      return source;
    }

    // Zruší zdroj v importe alebo dataset; engine si súbor nechá, kým ho niektorý dataset potrebuje.
    async function release(id) {
      try {
        await call('release', [id]);
      } catch (err) {
        report(err);
      }
    }

    // Prečíta jeden súbor alebo text a zaradí ho do importu.
    async function addPending(base, errorName, readInput) {
      let source = null;
      try {
        busy('reading', base());
        const { input, transfer } = await readInput();
        busy('parsing', base());
        source = await openSource(input, base, transfer);
      } catch (err) {
        reading--;
        report(err, errorName);
        return;
      }
      reading--;
      set({ pending: [...state.pending, { ...source, name: base() }] });
    }

    async function readFile(file) {
      if (file.size > MAX_FILE_BYTES) throw new BF.Err('file_too_large');
      let buffer;
      try {
        buffer = await file.arrayBuffer();
      } catch {
        throw new BF.Err('read_failed');   // súbor zmizol, je to priečinok, chýbajú práva
      }
      return { input: { kind: 'file', bytes: new Uint8Array(buffer) }, transfer: [buffer] };
    }

    // ---- datasety ----

    async function commit(source, { sampleId = null } = {}) {
      const id = nextId('d');
      const { base } = naming.get(source.id);
      const dataset = await call('commit', [source.id, id]);
      const { name, order } = uniqueName(base(), new Set(state.datasets.map((d) => d.name)));
      naming.set(id, { base, order });
      selections.set(id, source.selection);
      if (state.pending.some((p) => p.id === source.id)) handled++;
      set({
        pending: state.pending.filter((p) => p.id !== source.id),
        datasets: [...state.datasets, { ...dataset, name, sampleId }],
        activeId: id,
        selectedDigit: null,
        rows: null,
        compareIds: state.compareIds.length < MAX_COMPARE ? [...state.compareIds, id] : state.compareIds,
        busy: null,
      });
    }

    async function createSample(id) {
      const { name: names } = BF.samples.find((s) => s.id === id) || {};
      const base = () => names[BF.getLang()];
      let source = null;
      try {
        const { file, bytes, sheet, column } = BF.sampleFile(id);
        busy('parsing', base());
        source = await openSource({ kind: 'file', bytes }, base, [bytes.buffer]);
        if (sheet !== null) {
          const index = source.sheets.findIndex((s) => normalizeLabel(s.name) === normalizeLabel(sheet));
          if (index === -1) throw new Error(`Ukážka ${id}: ${file} nemá hárok „${sheet}“`);
          source = await call('select', [source.id, { sheet: index }]);
        }
        if (column !== null) {
          const wanted = normalizeLabel(column);
          source = await call('select', [source.id, { header: true }]);
          const found = source.columns.find((c) => c.label === wanted);
          if (!found) throw new Error(`Ukážka ${id}: ${file} nemá stĺpec „${column}“`);
          source = await call('select', [source.id, { column: found.index }]);
        }
        busy('analyzing', base());
        await commit(source, { sampleId: id });
      } catch (err) {
        if (source) {
          await release(source.id);
        }
        report(err, names ? base() : undefined);
      }
    }

    // Import sa vždy týka zdroja, ktorý používateľ videl pri kliknutí. Dvojklik na „Vyhodnotiť“ tak
    // nepotvrdí aj ďalší súbor, ktorý sa medzitým posunul na jeho miesto.
    function onPending(operation) {
      const seen = state.pending[0];
      return enqueue(async () => {
        const source = state.pending[0];
        if (!source || (seen && seen.id !== source.id)) return;
        try {
          await operation(source);
        } catch (err) {
          report(err, source.name);
        }
      });
    }

    async function fetchRows(offset) {
      const { selectedDigit, activeId } = state;
      if (!activeId || !selectedDigit) return;
      try {
        const page = await call('rows', [activeId, { ...selectedDigit, offset }]);
        set({ rows: { datasetId: activeId, ...selectedDigit, ...page } });
      } catch (err) {
        const dataset = activeDataset();
        report(err, dataset ? dataset.name : undefined);
      }
    }

    return {
      get state() { return state; },

      async addFiles(files) {
        const list = Array.from(files);    // FileList sa vyprázdni, keď stránka vynuluje <input>
        if (list.length) freshStart();
        return enqueue(async () => {
          reading += list.length;
          for (const file of list) {
            const { name } = file;
            await addPending(() => name, name, () => readFile(file));
          }
        });
      },

      async addText(text) {
        const value = String(text);
        const base = () => BF.t('input.pastedName');
        freshStart();
        return enqueue(async () => {
          reading++;
          await addPending(base, undefined, async () => {
            if (value.length > MAX_FILE_BYTES) throw new BF.Err('file_too_large');
            return { input: { kind: 'paste', text: value } };
          });
        });
      },

      async addSample(id) {
        freshStart();
        return enqueue(async () => {
          const existing = state.datasets.find((d) => d.sampleId === id);
          if (!existing) await createSample(id);
          else if (existing.id !== state.activeId) set({ activeId: existing.id, selectedDigit: null, rows: null });
        });
      },

      async updatePending(patch) {
        return onPending(async (source) => {
          busy('parsing', source.name);
          const updated = await call('select', [source.id, { ...patch }]);
          set({ pending: state.pending.map((p) => (p.id === source.id ? { ...updated, name: p.name } : p)) });
        });
      },

      async confirmPending() {
        return onPending(async (source) => {
          if (source.error) return;        // chybu už ukazuje import
          busy('analyzing', source.name);
          await commit(source);
        });
      },

      async cancelPending() {
        return onPending(async (source) => {
          handled++;
          set({ pending: state.pending.filter((p) => p.id !== source.id) });
          await release(source.id);
        });
      },

      async reopen(datasetId) {
        freshStart();
        return enqueue(async () => {
          const dataset = state.datasets.find((d) => d.id === datasetId);
          if (!dataset || state.pending.some((p) => p.id === dataset.sourceId)) return;
          try {
            busy('parsing', dataset.name);
            const source = await call('select', [dataset.sourceId, selections.get(datasetId)]);
            source.name = naming.get(dataset.sourceId).base();
            set({ pending: [source, ...state.pending] });
          } catch (err) {
            report(err, dataset.name);
          }
        });
      },

      async setActive(id) {
        return enqueue(() => {
          if (id === state.activeId || !state.datasets.some((d) => d.id === id)) return;
          set({ activeId: id, selectedDigit: null, rows: null });
        });
      },

      async remove(id) {
        freshStart();
        return enqueue(async () => {
          const at = state.datasets.findIndex((d) => d.id === id);
          if (at === -1) return;
          const datasets = state.datasets.filter((d) => d.id !== id);
          const wasActive = id === state.activeId;
          const neighbour = datasets[Math.min(at, datasets.length - 1)];
          undo = { dataset: state.datasets[at], at, wasActive, compared: state.compareIds.indexOf(id) };
          set({
            datasets,
            removed: { id, name: undo.dataset.name },
            compareIds: state.compareIds.filter((c) => c !== id),
            ...(wasActive ? { activeId: neighbour ? neighbour.id : null, selectedDigit: null, rows: null } : {}),
          });
        });
      },

      // Vráti posledný odstránený dataset na jeho miesto.
      async restore() {
        return enqueue(async () => {
          if (!undo) return;
          const { dataset, at, wasActive, compared } = undo;
          undo = null;
          const entry = naming.get(dataset.id);
          const { name, order } = uniqueName(entry.base(), new Set(state.datasets.map((d) => d.name)), entry.order);
          entry.order = order;
          const compareIds = compared === -1 || state.compareIds.length >= MAX_COMPARE ? state.compareIds
            : insert(state.compareIds, compared, dataset.id);
          set({
            removed: null,
            datasets: insert(state.datasets, at, { ...dataset, name }),
            compareIds,
            ...(wasActive || !state.activeId ? { activeId: dataset.id, selectedDigit: null, rows: null } : {}),
          });
        });
      },

      async dismissRemoved() {
        forgetRemoved();
      },

      async selectDigit(testId, digit) {
        assertDigit(testId, digit);
        return enqueue(async () => {
          if (digit === null || !state.activeId) {
            if (state.selectedDigit) set({ selectedDigit: null, rows: null });
            return;
          }
          set({ selectedDigit: { testId, digit }, rows: null });
          await fetchRows(0);
        });
      },

      async loadRows(offset) {
        if (!Number.isSafeInteger(offset) || offset < 0) throw new TypeError(`Neplatné poradie riadka: ${offset}`);
        return enqueue(() => fetchRows(offset));
      },

      // Tieto nečakajú na rozbehnuté čítanie súboru, stránka reaguje hneď.
      async setTest(testId) {
        assertDigit(testId, null);
        if (testId !== state.testId) set({ testId });
      },

      async toggleCompare(id) {
        if (state.compareIds.includes(id)) {
          set({ compareIds: state.compareIds.filter((c) => c !== id) });
          return true;
        }
        if (!state.datasets.some((d) => d.id === id)) throw new TypeError(`Neznámy dataset: ${id}`);
        if (state.compareIds.length >= MAX_COMPARE) return false;
        set({ compareIds: [...state.compareIds, id] });
        return true;
      },

      async setLang(lang) {
        BF.setLang(lang);
        const datasets = [];
        const taken = new Set();
        for (const dataset of state.datasets) {
          const entry = naming.get(dataset.id);
          const { name, order } = uniqueName(entry.base(), taken, entry.order);
          entry.order = order;
          taken.add(name);
          datasets.push(name === dataset.name ? dataset : { ...dataset, name });
        }
        const pending = state.pending.map((p) => ({ ...p, name: naming.get(p.id).base() }));
        const removed = undo && { id: undo.dataset.id, name: naming.get(undo.dataset.id).base() };
        set({ lang: BF.getLang(), datasets, pending, removed });
      },

      // Chyba mimo relácie, napríklad nevydarený export; code je zo zoznamu „error“ v SPEC, časť 5.
      async addNotice(code, params) {
        notify(code, params);
      },

      async dismissNotice(id) {
        set({ notices: state.notices.filter((n) => n.id !== id) });
      },
    };
  };
})();
