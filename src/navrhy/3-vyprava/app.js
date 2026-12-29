// Výprava: sprievodca so štyrmi zastávkami. Nepovinný odhad na prvej z nich je v createGuess.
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

  // ---- odhad ----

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
      if (innerWidth < 900) answer.scrollIntoView({ block: 'nearest' });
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

  // ---- vysvetlivky ----

  // Pojmy sa hľadajú v hotovom texte, preto ich majú aj popisy z jadra. Dlhší pojem je pred kratším: „Pásmo MAD“ pred „MAD“.
  const TERMS = {
    chance: { sk: 'MAD čakané len náhodou|MAD náhodou', en: 'MAD expected by chance|MAD by chance' },
    limits: { sk: 'Hranic[ea] pásiem MAD', en: 'MAD category limits' },
    level: { sk: 'Pásmo MAD', en: 'MAD category' },
    critical: { sk: 'Kritická hodnota', en: 'Critical value' },
    df: { sk: 'Stupne voľnosti', en: 'Degrees of freedom' },
    bonferroni: { sk: 'Bonferroniho opravou', en: 'Bonferroni correction' },
    alpha: { sk: 'hladine významnosti', en: 'significance level' },
    independent: { sk: 'nezávislé pozorovania', en: 'independent observations' },
    z: { sk: 'z-skóre', en: 'z-scores?' },
    p: { sk: 'p-hodnot(?:a|u|y)|^p$', en: 'p-values?|^p$' },
    chi2: { sk: 'chí-kvadrát(?:u)?(?: \\(χ²\\))?|^χ²$', en: 'chi-square(?: \\(χ²\\))?|^χ²$' },
    mad: { sk: 'MAD, priemerná odchýlka podielov|MAD(?![₀\\p{L}])', en: 'MAD, mean absolute deviation|MAD(?![₀\\p{L}])' },
    n: { sk: 'Počet čísel v teste \\(n\\)|^n$', en: 'Numbers in the test \\(n\\)|^n$' },
    skipped: { sk: 'Preskočené krátke čísla', en: 'Short numbers skipped' },
    observed: { sk: '^Pozorované$', en: '^Observed$' },
    expected: { sk: '^Očakávané$', en: '^Expected$' },
    diff: { sk: '^Rozdiel$', en: '^Difference$' },
    flag: { sk: '^Nápadnosť$', en: '^Notable$' },
  };

  // V texte sú skloňované alebo s malým písmenom.
  const NAMES = { bonferroni: 'ui.termBonferroni', alpha: 'ui.termAlpha', independent: 'ui.termIndependent' };

  function createTerms() {
    const tip = part('tip');
    const patterns = {};
    for (const lang of ['sk', 'en']) {
      patterns[lang] = new RegExp(Object.entries(TERMS).map(([key, x]) => `(?<${key}>${x[lang]})`).join('|'), 'giu');
    }
    let anchor = null;
    let timer = 0;
    let language = '';

    function place() {
      if (!anchor) return;
      const box = anchor.getBoundingClientRect();
      if (!anchor.isConnected || !box.width || box.bottom < 0 || box.top > innerHeight) { hide(); return; }
      const { offsetWidth: w, offsetHeight: h } = tip;
      const width = document.documentElement.clientWidth;
      const above = box.top - h - 10;
      tip.style.left = `${clamp(box.left + box.width / 2 - w / 2, 8, Math.max(8, width - w - 8))}px`;
      tip.style.top = `${above >= 8 ? above : box.bottom + 10}px`;
    }
    function show(node) {
      clearTimeout(timer);
      if (anchor !== node) {
        anchor = node;
        const { term: key } = node.dataset;
        fill(tip, el('strong', {}, NAMES[key] ? t(NAMES[key]) : node.textContent), el('span', {}, t(`ui.term.${key}`)));
        tip.hidden = false;
      }
      place();
    }
    function hide() {
      clearTimeout(timer);
      anchor = null;
      tip.hidden = true;
    }
    const later = (action, ms) => { clearTimeout(timer); timer = setTimeout(action, ms); };

    // Myš môže prejsť z pojmu na vysvetlivku, tá pritom nezmizne.
    tip.addEventListener('pointerenter', () => clearTimeout(timer));
    tip.addEventListener('pointerleave', () => later(hide, 200));
    addEventListener('scroll', place, { capture: true, passive: true });
    addEventListener('resize', hide);
    addEventListener('keydown', (event) => { if (event.key === 'Escape') hide(); });
    addEventListener('pointerdown', (event) => {
      if (anchor && !tip.contains(event.target) && !event.target.closest('.term')) hide();
    });

    const term = (key, text) => el('button', {
      type: 'button', class: 'term', 'data-term': key, 'aria-describedby': `pojem-${key}`,
      onpointerenter: (event) => { const node = event.currentTarget; if (event.pointerType === 'mouse') later(() => show(node), 120); },
      onpointerleave: (event) => { if (event.pointerType === 'mouse') later(hide, 200); },
      onfocus: (event) => { if (event.currentTarget.matches(':focus-visible')) show(event.currentTarget); },
      onblur: hide,
      onclick: (event) => show(event.currentTarget),
    }, text);

    return {
      // V každom z prvkov označí prvý výskyt pojmu; odsek plný podčiarknutí by sa zle čítal.
      mark(nodes) {
        const pattern = patterns[language];
        for (const root of nodes) {
          if (root.querySelector('.term')) continue;
          const seen = new Set();
          const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
          const texts = [];
          while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('button, a, label, caption')) texts.push(walker.currentNode);
          for (const node of texts) {
            const out = [];
            let from = 0;
            for (const match of node.data.matchAll(pattern)) {
              const [key] = Object.entries(match.groups).find(([, x]) => x !== undefined);
              if (seen.has(key)) continue;
              seen.add(key);
              out.push(node.data.slice(from, match.index), term(key, match[0]));
              from = match.index + match[0].length;
            }
            if (out.length) node.replaceWith(...out, node.data.slice(from));
          }
        }
      },
      update({ lang }) {
        if (anchor && !anchor.isConnected) hide();
        if (lang === language) return;
        language = lang;
        hide();
        // Odtiaľto číta vysvetlivku čítačka obrazovky; viditeľná bublina je pre ňu skrytá, aby ju nečítala dvakrát.
        fill(part('terms'), Object.keys(TERMS).map((key) => el('p', { id: `pojem-${key}` }, t(`ui.term.${key}`))));
      },
    };
  }
  const terms = createTerms();

  // ---- zastávky ----

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s, { table: false });
  const parts = [
    bind.intro(document, s, { chart: { height: innerWidth < 900 ? 150 : 270 } }), bind.samples(document, s),
    bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s),
    bind.details(document, s, { closeClass: 'second', onToggle(open) { get(open ? 'details-toggle' : 'verdict').scrollIntoView(); } }), bind.exports(document, s),
    compare, bind.explain(document, s),
  ];
  const guess = createGuess();
  const guessBox = bind.disclosure(get('guess-open'), part('guess'), {
    reveals: 'guess-*', show: 'ui.guessOpen', hide: 'ui.guessClose',
    onToggle: (open) => {
      if (!open) return;
      guess.update();
      part('guess').scrollIntoView({ block: 'nearest' });
    },
  });

  const STOPS = [
    { area: 'explain', name: 'nav.explain' }, { area: 'data', name: 'nav.data' },
    { area: 'result', name: 'ui.stop3' }, { area: 'compare', name: 'nav.compare' },
  ];
  const LAST = STOPS.length;
  const buttons = [...document.querySelectorAll('[data-stop]')];
  let stop = 1;
  const visited = new Set();     // odškrtnuté sú len zastávky, na ktorých používateľ naozaj bol
  let prev = s.state;
  let drawn = null;
  let stay = false;            // výmena dát cez výber vo výsledku neposúva stránku

  const active = () => s.state.datasets.find((d) => d.id === s.state.activeId);
  const openStop = (n) => STOPS[n - 1].area !== 'result' || s.state.datasets.length > 0;
  function neighbour(step) {
    if (step > 0) return stop < LAST && openStop(stop + 1) ? stop + 1 : null;
    for (let n = stop - 1; n > 0; n--) if (openStop(n)) return n;
    return null;
  }

  function go(n, scroll = true) {
    stop = n;
    visited.add(n);
    document.body.dataset.at = STOPS[n - 1].area;
    STOPS.forEach(({ area }, i) => { get(`view-${area}`).hidden = i !== n - 1; });
    renderWalk();
    if (n === 1) guess.update();
    if (scroll) scrollTo(0, 0);
  }
  function walk(step) {
    const n = neighbour(step);
    if (!n) return;
    go(n);
    const heading = [...get(`view-${STOPS[n - 1].area}`).querySelectorAll('h2')].find((h) => h.getClientRects().length);
    if (heading) heading.focus({ preventScroll: true });
  }

  const importing = () => stop === 2 && s.state.pending.length > 0;

  function renderWalk() {
    for (const button of buttons) {
      const n = Number(button.dataset.stop);
      button.disabled = !openStop(n);
      for (const node of [button, button.parentElement]) {
        if (n === stop) node.setAttribute('aria-current', 'step'); else node.removeAttribute('aria-current');
      }
      button.parentElement.classList.toggle('passed', n < stop && visited.has(n));
    }
    part('trail-done').style.clipPath = `inset(-10px ${100 - ((stop - 0.5) / LAST) * 100}% -10px 0)`;
    const set = (name, step, key) => {
      const n = neighbour(step);
      const wanted = n || (step > 0 && stop < LAST ? stop + 1 : null);
      // Pri rozpracovanom súbore by Ďalej ukázalo výsledok predošlého.
      get(name).disabled = !n || (step > 0 && importing());
      get(name).hidden = !wanted;
      if (wanted) fill(get(name), t(key, { name: t(STOPS[wanted - 1].name) }));
    };
    set('step-prev', -1, 'ui.prev');
    set('step-next', 1, 'ui.next');
    // Hlavné tlačidlo je na každej zastávke jedno; Ďalej ním je, len keď už sú dáta a treba ísť na výsledok.
    get('step-next').className = stop === 2 && neighbour(1) && !importing() ? 'main' : 'second';
    part('walk').hidden = importing();
    part('walk-hint').hidden = stop === LAST || Boolean(neighbour(1)) || s.state.pending.length > 0;
  }

  buttons.forEach((b) => b.addEventListener('click', () => go(Number(b.dataset.stop))));
  // Druhý klik dvojkliku by inak preskočil zastávku.
  get('step-prev').addEventListener('click', (event) => { if (!view.isRepeat(event)) walk(-1); });
  get('step-next').addEventListener('click', (event) => { if (!view.isRepeat(event)) walk(1); });
  for (const node of [get('another-file'), part('to-data')]) {
    node.addEventListener('click', () => { go(2); get('file-input').focus({ preventScroll: true }); });
  }
  part('to-samples').addEventListener('click', () => {
    go(2);
    const [first] = part('samples').querySelectorAll('button');
    if (!first) return;
    first.focus({ preventScroll: true });
    part('samples').parentElement.scrollIntoView({ block: 'nearest' });
  });

  // ---- výsledok ----

  for (const id of TESTS) get(`test-${id}`).addEventListener('click', () => s.setTest(id));

  async function pick(testId, digit) {
    await s.selectDigit(testId, digit);
    showRows();
  }
  function showRows() {
    if (stop !== 3) return;
    // Keď už začiatok riadkov vidno, stránka sa pod kurzorom nepohne.
    const { top } = get('rows-panel').getBoundingClientRect();
    if (top < 0 || innerHeight - top < 150) get('rows-panel').scrollIntoView({ block: 'nearest' });
  }

  // Kotva s jednou hodnotou, ktorá je v HTML napevno.
  function put(name, item) {
    const node = get(name);
    node.hidden = !item;
    fill(node, item ? item.text : null);
    if (item && item.value !== undefined) node.setAttribute('data-value', item.value);
    if (item && item.code !== undefined) node.setAttribute('data-code', item.code);
  }
  const paragraphs = (texts) => texts.map((x) => el('p', {}, x));
  const pairs = (items) => items.map((x) => el('div', {}, el('dt', {}, x.label), view.value(x, 'dd')));

  function renderBasics(dataset, { datasets, selectedDigit }) {
    const { verdict, one, used, warning, note } = view.summary(dataset);
    get('verdict').setAttribute('data-code', verdict.code);
    fill(get('verdict'), el('h3', {}, verdict.short), el('p', {}, verdict.text));
    put('result-one', one);
    put('count-used', used);
    put('main-warning', warning);
    put('result-note', note);
    BF.chart.mount(get('chart-first'), { kind: 'digits', dataset, testId: 'first', selectedDigit },
      { simple: true, height: innerWidth < 900 ? 300 : clamp(innerHeight - 330, 300, 470), onDigit: (digit) => pick('first', digit) });
    const many = datasets.length > 1;
    part('which').hidden = !many;
    part('which-one').hidden = many;
    fill(part('which-one'), dataset.name);
    fill(part('which'), datasets.map((d) => el('option', { value: d.id }, d.name)));
    part('which').value = dataset.id;
  }

  function renderDetails(dataset, { testId, selectedDigit }) {
    const { before, main, after } = BF.verdictText(dataset);
    fill(get('verdict-text'), paragraphs([...before, main, ...after]));
    const warnings = view.warnings(dataset);
    fill(part('warnings'), warnings.length ? warnings.map((x) => view.value(x, 'li')) : null);
    part('warnings').parentElement.hidden = !warnings.length;

    const onDigit = (digit) => pick(testId, digit);
    for (const id of TESTS) {
      get(`test-${id}`).setAttribute('aria-pressed', String(id === testId));
      if (id === 'first') continue;          // graf prvej číslice je v základe
      const box = document.querySelector(`[data-chart="${id}"]`);
      box.hidden = id !== testId;
      if (!box.hidden) {
        BF.chart.mount(get(`chart-${id}`), { kind: 'digits', dataset, testId: id, selectedDigit },
          { height: innerWidth < 900 ? 280 : 360, onDigit });
      }
    }
    fill(part('digits'), view.digitsTable(dataset, testId, { selectedDigit, onDigit }));
    const { message, items } = view.flags(dataset, testId);
    fill(get('flags'), el('p', {}, message), items.length ? el('ul', {}, items.map((x) => el('li', {},
      el('button', { type: 'button', 'data-flag': x.flag, onclick: () => pick(testId, x.digit) },
        el('span', {}, el('b', {}, String(x.digit)), x.text.slice(String(x.digit).length)), ' ', el('strong', {}, x.direction))))) : null);
    fill(part('stats'), pairs(view.stats(dataset, testId)));

    fill(part('counts'), pairs(view.counts(dataset).filter((x) => x.key !== 'used')));
    fill(part('excluded'), dataset.excluded.length
      ? el('ul', {}, view.excluded(dataset).map((x) => el('li', { 'data-testid': x.anchor, 'data-value': x.value },
        el('strong', {}, `${x.text} × ${x.label}`), el('span', {}, x.examples.join('; ')))))
      : el('p', {}, t('excluded.none')));

    const texts = view.method();
    fill(part('formulas'), el('dl', {}, texts.formulas.map((x) => el('div', {}, el('dt', {}, x.label), el('dd', {}, x.text)))), el('p', {}, texts.symbols));
    fill(part('method'), paragraphs([...texts.meaning, ...texts.method]));
    fill(part('limits'), paragraphs(texts.limits));
    fill(part('about-png'), t('ui.aboutPng', { test: t(`test.${testId}`) }));
    terms.mark([...get('details-panel').querySelectorAll('dt, thead th'), get('verdict-text'), part('method'), part('limits')]);
  }

  function renderResult(state) {
    const dataset = active();
    if (dataset) {
      renderBasics(dataset, state);
      renderDetails(dataset, state);
      return;
    }
    // Prázdne skryté prvky s kotvou by čítačka aj testy našli.
    for (const node of [get('verdict'), get('verdict-text'), get('flags'), ...['warnings', 'digits', 'stats', 'counts', 'excluded'].map(part)]) fill(node);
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
      el('p', { id: `ukazka-${x.id}` }, el('span', {}, x.short), ' ', el('span', { class: 'kind' }, x.kind)))));
  }

  function renderDatasets({ datasets }) {
    part('loaded').hidden = !datasets.length;
    fill(part('datasets'), datasets.map((d, i) => {
      const { select, reopen, remove } = view.datasetControls(d, s, { onSelect: () => { go(3); view.keepFocus('verdict'); } });
      return el('li', { 'data-testid': `dataset-${i + 1}` }, select,
        el('span', {}, `${view.columnName(d)}, ${t('count.numbers', { n: d.counts.used })}`), reopen, remove);
    }));
    // Zaškrtnutie, čo je v grafe, patrí priamo k názvu v tabuľke; druhý zoznam súborov netreba.
    fill(part('compare-table'), datasets.length > 1 ? view.compareTable(datasets, (d, i) => el('label', {}, compare.toggle(d, i + 1), ' ', el('span', {}, d.name))) : null);
  }

  function render(state) {
    const target = view.next(prev, state);
    prev = state;
    parts.forEach((p) => p.update(state));
    guessBox.update();
    terms.update(state);
    const changed = (...keys) => !drawn || drawn.lang !== state.lang || keys.some((k) => drawn[k] !== state[k]);
    if (changed()) { renderSamples(); guess.update(); }
    if (changed('datasets')) renderDatasets(state);
    if (changed('datasets', 'activeId', 'testId', 'selectedDigit')) renderResult(state);
    terms.mark(part('compare-detail-table').querySelectorAll('thead th'));
    part('compare-add').hidden = state.datasets.length > 1;
    part('input').hidden = state.pending.length > 0;
    drawn = state;
    renderWalk();

    if (target === 'import' || target === 'empty') go(2);
    if (target === 'result' && !stay) go(3);
    if (target === 'rows') showRows();
  }

  render(s.state);
  go(1, false);
  // Písma sú vložené, ale prehliadač ich rozbalí až po prvom vykreslení; výška nadpisu posunie graf.
  document.fonts.ready.then(() => guess.update());
})();
