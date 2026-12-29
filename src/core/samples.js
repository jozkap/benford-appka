// Ukážkové dáta. API: docs/SPEC.md, časť 6 a 10. Výmena ukážok: docs/UKAZKY.md.
// Build vkladá pred skripty UI dátový blok <script type="application/json" id="bf-samples">:
//   {"records": [záznamy z ukazky.json bez zmeny], "files": {"nazov.csv": "<base64>"}}
// Každý súbor je v "files" raz. Ten istý objekt vráti v Node collectSamples(root) z tools/build.mjs.
//
//   BF.samples            zoznam pre návrhy: [{id, name, short, about, source, generated, start}]
//   BF.sampleFile(id)     pre session.js: {file, bytes, sheet, column}
//   BF.loadSamples(block) v prehliadači sa zavolá samo; v Node testoch s výsledkom collectSamples()
(function () {
  'use strict';
  const BF = globalThis.BF;
  let current = { records: [], files: {} };

  // Pole ostáva to isté, len sa mení jeho obsah; návrh si naň smie držať odkaz.
  BF.samples = [];

  BF.loadSamples = function (block) {
    current = block;
    const list = block.records.map(({ id, name, short, about, source, generated, start = false }) => (
      { id, name, short, about, source, generated, start }));
    BF.samples.splice(0, BF.samples.length, ...list);
  };

  // sheet null: prvý viditeľný hárok; column null: stĺpec, ktorý by predvybral import.
  // bytes sú pri každom volaní nové, takže ich možno presunúť do Workera.
  BF.sampleFile = function (id) {
    const record = current.records.find((r) => r.id === id);
    if (!record) throw new BF.Err('internal', { sampleId: id });
    const bytes = Uint8Array.from(atob(current.files[record.file]), (c) => c.charCodeAt(0));
    return { file: record.file, bytes, sheet: record.sheet, column: record.column };
  };

  const node = typeof document === 'undefined' ? null : document.getElementById('bf-samples');
  if (node) BF.loadSamples(JSON.parse(node.textContent));
})();
