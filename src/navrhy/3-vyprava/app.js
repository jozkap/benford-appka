// Výprava: sprievodca so šiestimi zastávkami. Prvá je kreslenie odhadu a odkrytie zákona (createGuess).
(function () {
  'use strict';
  const BF = globalThis.BF;
  const { el, fill, view, bind, t, fmt } = BF;
  const TESTS = ['first', 'second', 'first2'];
  const get = (name) => document.querySelector(`[data-testid="${name}"]`);
  const part = (name) => document.querySelector(`[data-part="${name}"]`);
  const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

  // ---- pastelky ----

  // Predkreslená šrafa na celú výšku grafu; stĺpec z nej ukáže len spodok, preto je kreslenie lacné.
  function scribble(width, height, ratio, color, { gap, line, passes }) {
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(width * ratio));
    canvas.height = Math.max(1, Math.ceil(height * ratio));
    const c = canvas.getContext('2d');
    c.scale(ratio, ratio);
    c.strokeStyle = color;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    for (let pass = 0; pass < passes; pass++) {
      c.lineWidth = line;
      c.globalAlpha = pass ? 0.45 : 0.85;
      c.beginPath();
      const lean = width * (pass ? 0.25 : 0.5);
      let right = pass === 0;
      for (let y = height + lean; y > -lean; y -= gap * (0.85 + random() * 0.3)) {
        const x = right ? width - 1 - random() * 2.5 : 1 + random() * 2.5;
        c.lineTo(x, y + (right ? -lean / 2 : lean / 2));
        right = !right;
      }
      c.stroke();
    }
    // Zrno papiera: farba nechytí všade.
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    for (let i = (width * height) / 5; i > 0; i--) {
      c.globalAlpha = random() * 0.55;
      c.fillRect(random() * width, random() * height, 1.1, 1.1);
    }
    return canvas;
  }

  // ---- prvá zastávka: odhad ----

  // Hodnoty sú v percentách; jeden štvorček na výšku sú 2 %, celý graf 40 %.
  function createGuess() {
    const MAX = 40;
    const ROWS = 20;
    const LAW = BF.stats.expected('first').map((x) => x * 100);
    const plot = part('plot');
    const canvas = part('canvas');
    const brush = canvas.getContext('2d');
    const at = Object.fromEntries(['hint', 'digits', 'sum'].map((x) => [x, part(`plot-${x}`)]));
    const answer = part('answer');
    const pct = (x) => fmt.pct(x / 100, Math.abs(x - Math.round(x)) < 0.05 ? 0 : 1);

    let values = LAW.map(() => 0);
    let shown = [...values];               // čo je práve nakreslené; dobieha values
    let phase = 'draw';                    // draw | reveal | done
    let scaled = false;                    // stĺpce sú po dorovnaní, nie priamo nakreslené
    let stuck = false;                     // posledné dorovnanie sa nepodarilo
    let started = 0;
    let frame = 0;
    let size = null;

    const axis = [10, 20, 30, 40].map((x) => plot.appendChild(
      el('span', { class: 'plot-axis', 'aria-hidden': 'true', style: { bottom: `${(x / MAX) * 100}%` } })));
    const bars = LAW.map((_, i) => {
      const guess = el('span', { class: 'mark-guess' });
      const law = el('span', { class: 'mark-law', hidden: true });
      const node = el('div', {
        class: 'plot-bar', role: 'slider', tabindex: '0', 'data-testid': `guess-bar-${i + 1}`,
        'aria-orientation': 'vertical', 'aria-valuemin': '0', 'aria-valuemax': String(MAX),
        onkeydown: (event) => key(event, i),
      }, guess, law);
      plot.appendChild(node);
      at.digits.appendChild(el('span', {}, String(i + 1)));
      return { node, guess, law };
    });

    // Štvorčeky stránky sú zároveň mierkou grafu, preto sa ich rozostup a posun riadi grafom.
    function measure() {
      if (!plot.offsetParent) return;
      const narrow = innerWidth < 900;
      const gutter = narrow ? 34 : 48;
      const room = plot.parentElement.clientWidth - gutter;
      const tall = (innerHeight - (narrow ? 455 : 338)) / ROWS;
      const cell = Math.round(clamp(Math.min(tall, room / 18), 13, 24));
      const span = clamp(Math.floor(room / 9 / cell), 2, 4);
      const root = document.documentElement;
      root.style.setProperty('--cell', `${cell}px`);
      root.style.setProperty('--gutter', `${gutter}px`);
      const box = plot.getBoundingClientRect();
      root.style.setProperty('--paper-x', `${(box.left + scrollX) % cell}px`);
      root.style.setProperty('--paper-y', `${(box.top + scrollY) % cell}px`);
      const ratio = Math.min(3, devicePixelRatio || 1);
      if (size && size.cell === cell && size.span === span && size.ratio === ratio && size.room === room) return;
      // Úzka obrazovka využije celú šírku, aj keď stĺpec potom nie je násobkom štvorčeka.
      const col = narrow ? Math.floor(room / 9) : cell * span;
      root.style.setProperty('--col', `${col}px`);
      const bar = Math.round(col * (span > 2 ? 0.76 : 0.84));
      const over = 46;                     // miesto nad grafom na pastelku
      const side = clamp(Math.floor(root.clientWidth - box.left - col * 9 - 4), 0, over);
      size = { cell, span, ratio, col, bar, over, room, side, width: col * 9, height: cell * ROWS };
      canvas.width = (size.width + side) * ratio;
      canvas.height = (size.height + over + 6) * ratio;
      canvas.style.width = `${size.width + side}px`;
      canvas.style.height = `${size.height + over + 6}px`;
      canvas.style.top = `${-over}px`;
      size.pencil = scribble(bar, size.height, ratio, css('--pencil'), { gap: 3.1, line: 1.5, passes: 2 });
      size.crayon = scribble(bar / 2, size.height, ratio, css('--law'), { gap: 3.3, line: 3.1, passes: 2 });
      request();
    }

    // Kedy sa farbí ktorý stĺpec: trvanie rastie s výškou, jednotka má najdlhší ťah.
    const SPLIT = 320;
    const times = [];
    LAW.reduce((from, x) => { const to = from + 95 + x * 11; times.push([from, to]); return to; }, SPLIT);
    const END = times[8][1];

    function outline(x, y, w, bottom, color, weight) {
      brush.strokeStyle = color;
      brush.lineWidth = weight;
      brush.beginPath();
      brush.moveTo(x + 0.6, bottom);
      brush.quadraticCurveTo(x - 0.8, (y + bottom) / 2, x + 0.4, y + 0.6);
      brush.quadraticCurveTo(x + w * 0.5, y - 1.4, x + w + 0.6, y + 0.5);
      brush.quadraticCurveTo(x + w - 0.9, (y + bottom) / 2, x + w + 0.3, bottom);
      brush.stroke();
    }

    function column(texture, x, w, value, color, weight) {
      const h = (value / MAX) * size.height;
      if (h < 0.5) return;
      const y = size.height - h;
      const { ratio } = size;
      brush.drawImage(texture, 0, texture.height - h * ratio, Math.min(texture.width, w * ratio), h * ratio, x, y, w, h);
      outline(x, y, w, size.height, color, weight);
    }

    // Pastelka alebo ceruzka hrotom v bode x, y.
    function toolAt(x, y, color, body) {
      brush.save();
      brush.translate(x, y);
      brush.rotate(0.62);
      brush.scale(1.25, 1.25);
      brush.lineJoin = 'round';
      brush.lineWidth = 1.5;
      brush.strokeStyle = css('--ink');
      const shape = (color, ...points) => {
        brush.fillStyle = color;
        brush.beginPath();
        points.forEach(([a, b]) => brush.lineTo(a, b));
        brush.closePath();
        brush.fill();
        brush.stroke();
      };
      shape(color, [0, 0], [-6, -14], [6, -14]);
      shape(body, [-6, -14], [-6, -62], [6, -62], [6, -14]);
      shape(color, [-6, -22], [-6, -30], [6, -30], [6, -22]);
      brush.restore();
    }

    function draw(now) {
      frame = 0;
      if (!size || !plot.offsetParent) return;
      const { ratio, col, bar, over, side, width, height } = size;
      const elapsed = phase === 'reveal' ? now - started : phase === 'done' ? Infinity : -1;
      let again = phase === 'reveal';

      brush.setTransform(ratio, 0, 0, ratio, 0, over * ratio);
      brush.clearRect(0, -over, width + side, height + over + 6);
      brush.strokeStyle = css('--rule');
      brush.lineWidth = 1;
      for (const x of [10, 20, 30, 40]) {
        const y = height - (x / MAX) * height + 0.5;
        brush.beginPath();
        brush.moveTo(0, y);
        brush.lineTo(width, y);
        brush.stroke();
      }

      const split = clamp(elapsed / SPLIT, 0, 1);
      const eased = split * split * (3 - 2 * split);
      const pencil = css('--pencil');
      const orange = css('--law');
      let tip = null;
      bars.forEach(({ guess, law }, i) => {
        const gap = values[i] - shown[i];
        if (Math.abs(gap) > 0.05 && !calm.matches) { shown[i] += gap * 0.45; again = true; } else shown[i] = values[i];
        const left = i * col + (col - bar) / 2;
        const slim = bar * (1 - 0.52 * eased);
        column(size.pencil, left, slim, shown[i], pencil, 1.6);
        guess.style.transform = `translateY(${-(shown[i] / MAX) * height}px)`;

        const [from, to] = times[i];
        const progress = clamp((elapsed - from) / (to - from), 0, 1);
        const grown = LAW[i] * progress;
        const x = left + bar * 0.52;
        column(size.crayon, x, bar * 0.48, grown, orange, 2);
        law.hidden = progress < 1;
        if (progress > 0 && progress < 1) {
          tip = [x + bar * 0.24 + Math.sin(elapsed / 17) * bar * 0.2, height - (grown / MAX) * height];
        }
      });

      brush.strokeStyle = css('--ink');
      brush.lineWidth = 2;
      brush.beginPath();
      brush.moveTo(-1, height + 0.5);
      brush.bezierCurveTo(width * 0.3, height + 1.6, width * 0.6, height - 0.6, width, height + 0.8);
      brush.stroke();

      if (tip) toolAt(tip[0], tip[1], orange, '#F3A47F');
      if (phase === 'draw' && !values.some(Boolean)) {
        // Prázdny graf: pokus ceruzkou pod výzvou, ktorý nenapovedá tvar.
        const y = height * 0.62;
        const w = Math.min(width * 0.4, 230);
        brush.strokeStyle = pencil;
        brush.lineWidth = 2;
        brush.beginPath();
        for (let i = 0; i <= 240; i++) {
          const a = (i / 240) * Math.PI * 14;
          brush.lineTo((width - w) / 2 + (w * i) / 240 + Math.cos(a) * 7, y + Math.sin(a) * 11);
        }
        brush.stroke();
        toolAt((width + w) / 2 + 7, y, pencil, '#A9B6D8');
      }
      if (phase === 'reveal' && elapsed >= END) { finish(); return; }
      if (again) request();
    }
    function request() { if (!frame) frame = requestAnimationFrame(draw); }

    // ---- texty ----

    const total = () => values.reduce((a, b) => a + b, 0);

    function labels() {
      const open = phase === 'done';
      const empty = !values.some(Boolean);
      const known = phase !== 'draw';
      axis.forEach((node, i) => fill(node, fmt.pct((i + 1) / 10, 0)));
      bars.forEach(({ node, guess, law }, i) => {
        node.setAttribute('aria-label', t('ui.guessBar', { digit: String(i + 1) }));
        node.setAttribute('aria-valuenow', String(values[i]));
        node.setAttribute('aria-readonly', String(known));
        const said = pct(values[i]);
        node.setAttribute('aria-valuetext', open ? t('ui.guessBoth', { guess: said, law: pct(LAW[i]) })
          : values[i] ? t('ui.guessValue', { guess: said }) : t('ui.guessNone'));
        const short = (x) => fmt.num(Math.round(x * 10) / 10, Math.abs(x - Math.round(x)) < 0.05 ? 0 : 1);
        fill(guess, values[i] ? short(values[i]) : known ? '0' : '?');
        fill(law, short(LAW[i]));
        // Na úzkej obrazovke je popis nad vyšším z dvojice, inak by ležal na stĺpci odhadu.
        const top = innerWidth < 900 ? Math.max(LAW[i], values[i]) : LAW[i];
        law.style.transform = `translateY(${-(top / MAX) * (size ? size.height : 0)}px)`;
      });
      plot.dataset.phase = phase;
      at.hint.hidden = !empty || known;
      const sum = total();
      const off = Math.abs(sum - 100) >= 1;
      fill(part('guess-sum'), empty ? '' : t(off ? 'ui.sumWant' : 'ui.sum', { sum: pct(Math.round(sum)) }));
      part('guess-sum').parentElement.hidden = known;
      part('guess-balance').hidden = empty || !off || known;
      fill(part('guess-stuck'), stuck && !known ? t('ui.balanceFull') : '');
      part('guess-lead').hidden = open && innerWidth >= 900;   // na mobile by graf odskočil
      part('guess-keys').hidden = known;
      part('legend').hidden = !known;
      get('guess-reveal').hidden = known;
      get('guess-reveal').disabled = empty;
      get('guess-skip').hidden = known;
      part('guess-why').hidden = !open;
      part('guess-again').hidden = !open;

      if (!open) { fill(answer); return; }
      const miss = values.map((x, i) => Math.abs(x - LAW[i]));
      const worst = miss.indexOf(Math.max(...miss));
      fill(answer,
        el('p', { class: 'answer-main', tabindex: '-1', 'data-part': 'answer-main' }, t('ui.answerMain', { one: pct(LAW[0]), nine: pct(LAW[8]) })),
        el('p', {}, miss[worst] <= 3 ? t('ui.answerNear')
          : t(scaled ? 'ui.answerFarScaled' : 'ui.answerFar', { digit: String(worst + 1), guess: pct(values[worst]), law: pct(LAW[worst]) })),
        Math.abs(sum - 100) >= 5 ? el('p', {}, t('ui.answerSum', { sum: pct(Math.round(sum)) })) : null,
        el('p', { class: 'small' }, t('ui.answerScope')));
    }

    function set(i, value) {
      const next = clamp(Math.round(value * 2) / 2, 0, MAX);
      if (next === values[i]) return;
      values[i] = next;
      scaled = false;
      stuck = false;
      labels();
      request();
    }

    // Násobí všetky stĺpce rovnako, aby sa tvar odhadu nezmenil. Ak by niektorý presiahol 40 %, nedorovná nič.
    // Zaokrúhľuje na desatiny nadol a zvyšok dostanú stĺpce s najväčším zlomkom, preto je súčet presne 100 %.
    function balance() {
      const sum = total();
      const exact = values.map((x) => (x / sum) * 1000);
      if (Math.max(...exact) > MAX * 10 + 1e-6) {
        stuck = true;
        labels();
        return;
      }
      const tenths = exact.map((x) => Math.floor(x + 1e-6));
      const missing = 1000 - tenths.reduce((a, b) => a + b, 0);
      const byRest = exact.map((x, i) => i).sort((a, b) => (exact[b] - tenths[b]) - (exact[a] - tenths[a]) || a - b);
      for (const i of byRest.slice(0, missing)) tenths[i]++;
      values = tenths.map((x) => x / 10);
      scaled = true;
      labels();
      request();
      bars[0].node.focus({ preventScroll: true });
    }

    // ---- ovládanie ----

    let last = null;
    function stroke(event) {
      const box = plot.getBoundingClientRect();
      const x = clamp((event.clientX - box.left) / size.col, 0, 8.999);
      const y = ((box.bottom - event.clientY) / size.height) * MAX;
      const from = last || { x, y };
      const [a, b] = [Math.floor(from.x), Math.floor(x)];
      const step = Math.sign(b - a);
      // Rýchly ťah preskočí celé stĺpce; dopočítajú sa na spojnici.
      for (let i = a; i !== b; i += step) {
        if (i !== a) set(i, from.y + ((i + 0.5 - from.x) / (x - from.x)) * (y - from.y));
      }
      set(b, y);
      last = { x, y };
    }
    plot.addEventListener('pointerdown', (event) => {
      if (phase !== 'draw' || event.button !== 0 || !event.isPrimary || !size) return;
      plot.setPointerCapture(event.pointerId);
      last = null;
      stroke(event);
    });
    plot.addEventListener('pointermove', (event) => {
      if (phase !== 'draw' || !plot.hasPointerCapture(event.pointerId)) return;
      const path = event.getCoalescedEvents ? event.getCoalescedEvents() : [];
      (path.length ? path : [event]).forEach(stroke);
    });

    function key(event, i) {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
      if (move) { bars[clamp(i + move, 0, 8)].node.focus(); event.preventDefault(); return; }
      const to = { ArrowUp: values[i] + 1, ArrowDown: values[i] - 1, PageUp: values[i] + 5, PageDown: values[i] - 5, Home: 0, End: MAX }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      if (phase === 'draw') set(i, to);
    }

    function finish() {
      phase = 'done';
      labels();
      request();
      const main = part('answer-main');
      if (part('guess').contains(document.activeElement) || document.activeElement === document.body) main.focus({ preventScroll: true });
      if (innerWidth < 900) part('guess-why').scrollIntoView({ block: 'nearest' });
    }

    get('guess-reveal').addEventListener('click', (event) => {
      if (view.isRepeat(event) || phase !== 'draw') return;
      plot.scrollIntoView({ block: 'nearest' });
      if (calm.matches) { finish(); return; }
      phase = 'reveal';
      started = performance.now();
      labels();
      // Tlačidlo zmizlo; kým sa zákon kreslí, fokus drží nadpis a po dokreslení prejde na odpoveď.
      part('guess-heading').focus({ preventScroll: true });
      request();
    });
    part('guess-balance').addEventListener('click', balance);
    part('guess-again').addEventListener('click', () => {
      phase = 'draw';
      values = values.map(() => 0);
      scaled = false;
      stuck = false;
      labels();
      request();
      part('guess-heading').focus({ preventScroll: true });
    });
    addEventListener('resize', () => { measure(); labels(); });

    return { update() { measure(); labels(); request(); } };
  }

  // ---- zastávky ----

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s);
  const parts = [
    bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s), bind.details(document), bind.exports(document, s),
    compare, bind.explain(document, s),
  ];
  const guess = createGuess();

  const STOPS = [
    { area: 'explain', name: 'nav.explain' }, { area: 'data', name: 'nav.data' }, { area: 'result', name: 'ui.stop3' },
    { area: 'result', name: 'flags.title' }, { area: 'compare', name: 'nav.compare' }, { area: 'result', name: 'ui.stop6' },
  ];
  const buttons = [...document.querySelectorAll('[data-stop]')];
  const result = get('view-result');
  let stop = 1;
  let prev = s.state;
  let drawn = null;
  let stay = false;            // výmena dát cez výber vo výsledku nemení zastávku
  let excludedOpen = false;

  const active = () => s.state.datasets.find((d) => d.id === s.state.activeId);
  const openStop = (n) => STOPS[n - 1].area !== 'result' || s.state.datasets.length > 0;
  function neighbour(step) {
    if (step > 0) return stop < 6 && openStop(stop + 1) ? stop + 1 : null;
    for (let n = stop - 1; n > 0; n--) if (openStop(n)) return n;
    return null;
  }

  // Obsah zastávky; stránku neposúva.
  function show(n) {
    stop = n;
    for (const { area } of STOPS) get(`view-${area}`).hidden = area !== STOPS[n - 1].area;
    result.dataset.at = n;
    for (const node of result.querySelectorAll('[data-in]')) node.hidden = !node.dataset.in.split(' ').includes(String(n));
    renderWalk();
    if (STOPS[n - 1].area === 'result') renderCharts(s.state);
    if (n === 1) guess.update();
  }
  function go(n) {
    show(n);
    scrollTo(0, 0);
  }
  function walk(step) {
    const n = neighbour(step);
    if (!n) return;
    go(n);
    const heading = [...get(`view-${STOPS[n - 1].area}`).querySelectorAll('h2')].find((h) => h.getClientRects().length);
    if (heading) heading.focus({ preventScroll: true });
  }

  function renderWalk() {
    for (const button of buttons) {
      const n = Number(button.dataset.stop);
      button.disabled = !openStop(n);
      for (const node of [button, button.parentElement]) {
        if (n === stop) node.setAttribute('aria-current', 'step'); else node.removeAttribute('aria-current');
      }
      button.parentElement.classList.toggle('passed', n < stop);
    }
    part('trail-done').style.clipPath = `inset(-10px ${100 - ((stop - 0.5) / 6) * 100}% -10px 0)`;
    const set = (name, step, key) => {
      const n = neighbour(step);
      const wanted = n || (step > 0 && stop < 6 ? stop + 1 : null);
      get(name).disabled = !n;
      get(name).hidden = !wanted;
      if (wanted) fill(get(name), t(key, { name: t(STOPS[wanted - 1].name) }));
    };
    set('step-prev', -1, 'ui.prev');
    set('step-next', 1, 'ui.next');
    // Na prvej zastávke je hlavný krok odhad, nie odchod.
    get('step-next').className = stop === 1 && !part('guess').hidden ? 'second' : 'main';
    part('walk-hint').hidden = stop === 6 || Boolean(neighbour(1));
  }

  buttons.forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.stop))));
  // Druhý klik dvojkliku by inak preskočil zastávku.
  get('step-prev').addEventListener('click', (event) => { if (!view.isRepeat(event)) walk(-1); });
  get('step-next').addEventListener('click', (event) => { if (!view.isRepeat(event)) walk(1); });
  for (const name of ['more-data', 'to-data']) part(name).addEventListener('click', () => { go(2); get('file-input').focus({ preventScroll: true }); });

  // Prvá zastávka má dve otázky: odhad a prečo.
  function page(name) {
    part('guess').hidden = name !== 'guess';
    part('why').hidden = name !== 'why';
    scrollTo(0, 0);
    guess.update();
    renderWalk();
    part(`${name}-heading`).focus({ preventScroll: true });
  }
  get('guess-skip').addEventListener('click', () => page('why'));
  // Tlačidlo sa objaví tam, kde bolo Odkryť zákon; dvojklik by preskočil odpoveď.
  part('guess-why').addEventListener('click', (event) => { if (!view.isRepeat(event)) page('why'); });
  part('guess-back').addEventListener('click', () => page('guess'));

  // ---- výsledok ----

  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));

  async function pick(testId, digit) {
    s.setTest(testId);
    if (stop !== 4) show(4);
    await s.selectDigit(testId, digit);
    showRows();
  }
  function showRows() {
    const panel = get('rows-panel');
    if (stop === 4 && !panel.hidden) panel.scrollIntoView({ block: 'nearest' });
  }

  part('excluded-open').addEventListener('click', () => { excludedOpen = !excludedOpen; renderExcluded(); });
  function renderExcluded() {
    const dataset = active();
    const button = part('excluded-open');
    button.hidden = !dataset || !dataset.excluded.length;
    button.setAttribute('aria-expanded', String(excludedOpen));
    // data-reveals sľubuje, že klik nič neskryje; po otvorení je z tlačidla prepínač.
    if (excludedOpen) button.removeAttribute('data-reveals'); else button.setAttribute('data-reveals', 'excluded-*');
    fill(button, t(excludedOpen ? 'ui.hideExcluded' : 'ui.showExcluded'));
    part('excluded').hidden = !excludedOpen || button.hidden;
    fill(part('excluded'), dataset ? el('ul', {}, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
      el('strong', {}, `${x.text} × ${x.label}`), el('span', {}, x.examples.join('; '))))) : null);
  }

  // Graf a tabuľka jedného testu; tretia zastávka ukazuje vždy prvú číslicu, o ktorej hovorí záver.
  function renderCharts(state) {
    const dataset = active();
    if (!dataset) return;
    const { testId, selectedDigit } = state;
    const shown = stop === 3 ? 'first' : testId;
    for (const id of TESTS) {
      get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
      const box = document.querySelector(`[data-chart="${id}"]`);
      box.hidden = id !== shown;
      if (!box.hidden) {
        BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit },
          { height: innerWidth < 900 ? 280 : 380, onDigit: (digit) => pick(id, digit) });
      }
    }
    fill(part('digits'), view.digitsTable(dataset, testId, { selectedDigit, onDigit: (digit) => pick(testId, digit) }));
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), items.length ? el('ul', {}, items.map((x) => el('li', {},
      el('button', { type: 'button', 'data-flag': x.flag, onclick: () => pick(testId, x.digit) },
        el('span', {}, el('b', {}, String(x.digit)), x.text.slice(String(x.digit).length)), ' ', el('strong', {}, x.direction))))) : null);
    fill(part('about-png'), t('ui.aboutPng', { test: t(`test.${testId}`) }));
  }

  function renderDetails(dataset) {
    const texts = view.method();
    fill(get('details-panel'),
      el('div', { class: 'details-tests' }, TESTS.map((id) => el('section', {},
        el('h3', {}, t(`test.${id}`)),
        el('dl', {}, view.stats(dataset, id).map((x) => el('div', { class: x.key === 'verdict' ? 'wide' : null }, el('dt', {}, x.label), view.value(x, 'dd'))))))),
      el('h3', {}, t('formula.title')),
      el('dl', { class: 'formulas' }, texts.formulas.map((x) => el('div', {}, el('dt', {}, x.label), el('dd', {}, x.text)))),
      el('p', {}, texts.symbols),
      el('div', { class: 'details-text' },
        el('section', {}, el('h3', {}, t('method.title')), [...texts.meaning, ...texts.method].map((x) => el('p', {}, x))),
        el('section', {}, el('h3', {}, t('limits.title')), texts.limits.map((x) => el('p', {}, x)))));
  }

  function renderResult(state) {
    const dataset = active();
    if (!dataset) {
      // Prázdne skryté prvky s kotvou by čítačka aj testy našli.
      for (const node of [get('verdict'), part('counts'), part('warnings'), part('excluded'), get('flags'), get('details-panel'), part('digits')]) fill(node);
      return;
    }
    const { before, main, after } = BF.verdictText(dataset);
    get('verdict').setAttribute('data-code', dataset.verdict.code);
    fill(get('verdict'), before.map((x) => el('p', { class: 'before' }, x)), el('p', { class: 'verdict-main' }, main), after.map((x) => el('p', {}, x)));
    fill(part('counts'), view.counts(dataset).map((x) => el('div', { class: x.key }, el('dt', {}, x.label), view.value(x, 'dd'))));
    fill(part('warnings'), view.warnings(dataset).map((x) => view.value(x, 'li')));
    renderExcluded();
    renderDetails(dataset);
    const many = state.datasets.length > 1;
    part('which').hidden = !many;
    part('which-one').hidden = many;
    fill(part('which-one'), dataset.name);
    fill(part('which'), state.datasets.map((d) => el('option', { value: d.id }, d.name)));
    part('which').value = dataset.id;
  }
  part('which').addEventListener('change', async () => {
    stay = true;
    await s.setActive(part('which').value);
    stay = false;
  });

  // ---- dáta ----

  function renderSamples() {
    fill(part('samples'), BF.samples.map(view.sample).map((x) => el('li', {},
      el('button', { type: 'button', 'data-testid': `sample-${x.id}`, 'aria-describedby': `ukazka-${x.id}`,
        onclick: async () => {
          await s.addSample(x.id);
          // Ukážka, ktorá už bola aktívna, stav nezmení.
          if (stop !== 3 && s.state.datasets.some((d) => d.sampleId === x.id)) go(3);
          view.keepFocus('verdict');
        } }, x.name),
      el('div', { id: `ukazka-${x.id}` },
        el('p', { class: x.generated ? 'kind' : 'kind real' }, x.kind), el('p', {}, x.about), el('p', { class: 'small' }, x.source)))));
  }

  function renderDatasets({ datasets }) {
    part('loaded').hidden = !datasets.length;
    fill(part('datasets'), datasets.map((d, i) => {
      const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => { go(3); view.keepFocus('verdict'); } });
      return el('li', { 'data-testid': `dataset-${i + 1}` }, select,
        el('span', {}, `${view.columnName(d)}, ${t('count.numbers', { n: d.counts.used })}`), reopen, remove);
    }));
    fill(part('toggles'), datasets.map((d, i) => el('li', {}, el('label', {}, compare.toggle(d, i + 1), ' ', el('span', {}, d.name)))));
  }

  function render(state) {
    const target = view.next(prev, state);
    prev = state;
    parts.forEach((p) => p.update(state));
    const changed = (...keys) => !drawn || drawn.lang !== state.lang || keys.some((k) => drawn[k] !== state[k]);
    if (changed()) { renderSamples(); guess.update(); }
    if (changed('datasets')) renderDatasets(state);
    if (drawn && drawn.activeId !== state.activeId) excludedOpen = false;
    if (changed('datasets', 'activeId')) renderResult(state);
    if (changed('datasets', 'activeId', 'testId', 'selectedDigit')) renderCharts(state);
    part('compare-add').hidden = state.datasets.length > 1;
    part('input').hidden = state.pending.length > 0;
    drawn = state;
    renderWalk();

    if (target === 'import' || target === 'empty') go(2);
    if (target === 'result' && !stay) go(3);
    if (target === 'rows') showRows();
  }

  render(s.state);
  show(1);
  // Písma sú vložené, ale prehliadač ich rozbalí až po prvom vykreslení; výška nadpisu posunie graf.
  document.fonts.ready.then(() => guess.update());
})();
