// Ukážkové dáta: BF.samples (U-6). API: docs/SPEC.md, časť 6 a 10.
// Build vkladá pred skripty UI dátový blok <script type="application/json" id="bf-samples">:
//   {"records": [záznamy z ukazky.json bez zmeny], "files": {"nazov.csv": "<base64>"}}
// Každý súbor je v "files" raz. Ten istý objekt vráti v Node collectSamples(root) z tools/build.mjs.
(function () {
  'use strict';
  const BF = globalThis.BF;

  BF.samples = [];
})();
