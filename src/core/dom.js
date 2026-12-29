// Bezpečné vytváranie DOM (U-5). API: docs/SPEC.md, časť 6.
// Text, atribúty aj názvy súborov idú do stránky len ako text; HTML sa z reťazca nikdy neskladá.
//
//   BF.el('button', { type: 'button', class: 'x', disabled: false, onclick: fn }, 'Text', [uzol, null])
//   BF.el('svg:rect', { x: 1, width: 5 })        // prvok SVG
//   BF.fill(uzol, 'nový obsah')                  // nahradí obsah; fokus vráti prvku s tou istou kotvou
(function () {
  'use strict';
  const BF = globalThis.BF;

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const FORBIDDEN_TAGS = new Set(['script', 'iframe', 'object', 'embed', 'base', 'meta', 'link',
    'foreignobject']);
  const URL_ATTRS = new Set(['href', 'src', 'xlink:href', 'action', 'formaction', 'poster', 'data']);
  // Relatívna adresa, kotva alebo schéma, ktorá nevie spustiť skript.
  const SAFE_URL = /^(?:https?:|mailto:|blob:|data:image\/(?:png|jpeg|gif|webp);|[^:]*(?:[/?#]|$))/i;

  function setAttr(node, name, value) {
    const key = name.toLowerCase();
    if (key.startsWith('on')) {
      if (value === null || value === undefined) return;
      if (typeof value !== 'function') throw new TypeError(`BF.el: ${name} musí byť funkcia`);
      node.addEventListener(key.slice(2), value);
      return;
    }
    if (key === 'srcdoc') throw new TypeError('BF.el: srcdoc nie je povolený');
    if (value === null || value === undefined) return;
    if (key === 'style') {
      if (typeof value !== 'object') throw new TypeError('BF.el: style musí byť objekt');
      for (const [prop, v] of Object.entries(value)) node.style.setProperty(prop, String(v));
      return;
    }
    if (typeof value === 'boolean' && !/^(?:aria|data)-/.test(key)) {
      if (value) node.setAttribute(name, '');
      return;
    }
    const text = String(value);
    // Prehliadač riadiace znaky a medzery v schéme ignoruje, preto sa kontroluje adresa bez nich.
    if (URL_ATTRS.has(key) && !SAFE_URL.test(text.replace(/[\u0000-\u0020]/g, ''))) {
      throw new TypeError(`BF.el: nepovolená adresa v ${name}`);
    }
    node.setAttribute(name, text);
  }

  function append(node, children) {
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || typeof child === 'boolean') continue;
      if (typeof child === 'object') {
        if (!child.nodeType) throw new TypeError('BF.el: dieťa musí byť text alebo uzol');
        node.appendChild(child);
      } else node.appendChild(document.createTextNode(String(child)));
    }
  }

  BF.el = function el(tag, attrs, ...children) {
    const svg = tag.startsWith('svg:');
    const name = svg ? tag.slice(4) : tag;
    if (FORBIDDEN_TAGS.has(name.toLowerCase())) throw new TypeError(`BF.el: prvok ${name} nie je povolený`);
    const node = svg ? document.createElementNS(SVG_NS, name) : document.createElement(name);
    const { value, ...rest } = attrs || {};
    for (const [key, v] of Object.entries(rest)) setAttr(node, key, v);
    append(node, children);
    // value až nakoniec: <select> potrebuje možnosti a <input type="range"> hranice.
    if (value !== null && value !== undefined) node.value = String(value);
    return node;
  };

  // Kotvy od prvku po node, napr. „dataset-remove dataset-2“; null, ak prvok sám kotvu nemá.
  function anchorPath(from, node) {
    const names = [];
    for (let n = from; n && n !== node; n = n.parentElement) if (n.dataset.testid) names.push(n.dataset.testid);
    return from.dataset.testid ? names.join(' ') : null;
  }

  // Prekreslenie zoznamu či tabuľky nesmie používateľovi klávesnice zobrať miesto v stránke.
  BF.fill = function fill(node, ...children) {
    const active = document.activeElement;
    const path = active && active !== node && node.contains(active) ? anchorPath(active, node) : null;
    while (node.firstChild) node.removeChild(node.firstChild);
    append(node, children);
    if (path) {
      const same = [...node.querySelectorAll('[data-testid]')].find((n) => anchorPath(n, node) === path);
      if (same) same.focus({ preventScroll: true });
    }
    return node;
  };
})();
