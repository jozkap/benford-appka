// Jediný spôsob, ako v unit testoch načítať jadro.
//
//   const { load, ROOT } = require('../helpers/bf');
//   const BF = load('numbers', 'stats');   // ns.js sa pridá sám
//   const BF = load();                     // celé jadro
//
// Vymenuj všetky súbory jadra, ktoré test potrebuje, aj nepriamo. Načítajú sa v poradí z files.json,
// takže na poradí mien nezáleží. Nevymenované sa nenačítajú: rozrobený súbor kolegu tvoj test nezhodí.
// node --test spúšťa každý testovací súbor vo vlastnom procese, globálne BF sa medzi nimi nemieša.
'use strict';
const path = require('node:path');

const ROOT = path.resolve(__dirname, '../..');
const files = require(path.join(ROOT, 'src/core/files.json'));
const ORDER = [...files.worker, ...files.ui];

function load(...names) {
  const unknown = names.filter((n) => !ORDER.includes(n));
  if (unknown.length) throw new Error(`Jadro nemá súbor: ${unknown.join(', ')}. Má: ${ORDER.join(', ')}`);
  const wanted = names.length ? new Set(['ns', ...names]) : new Set(ORDER);
  for (const name of ORDER) if (wanted.has(name)) require(path.join(ROOT, 'src/core', `${name}.js`));
  return globalThis.BF;
}

module.exports = { load, ROOT };
