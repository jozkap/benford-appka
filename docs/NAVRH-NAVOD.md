# Ako začať návrh

Správanie, API a kotvy určuje [SPEC.md](SPEC.md): časť 6 (API), 7 (kotvy a cesta k nim), 8 (model a vzhľad návrhu). Funkčný príklad celého zapojenia je `tests/kontrolna/`. Preberá sa z neho zapojenie, nie rozloženie ani ovládanie: v tých sa návrhy majú líšiť.

## Postup

1. V `src/navrhy/<id>/` napíš `index.html` s vlastným rozložením a všetkými kotvami z časti 7. Texty sú `data-i18n="kľúč"`, spoločné kľúče sú v `src/core/i18n.js`.
2. Vlastné texty daj do `i18n.js` cez `BF.addMessages`, kľúče s predponou `ui.`, vždy SK aj EN.
3. V `style.css` nastav na `:root` premenné `--bf-chart-*` a začni pravidlom `[hidden] { display: none !important; }`.
4. V `app.js` pripoj `BF.bind.*` a napíš navigáciu, výsledok a to, čím je návrh iný.
5. Build a testy len svojho návrhu, potom pozri snímky pri 375 a 1280 px a tlač do PDF.

## Čo ukázať hneď a čo pod tlačidlom

Pravidlá sú v SPEC, časť 7, „Čo je vidno hneď“, a meria ich `jednoduchost.spec.js`. V skratke:

- Základ výsledku dá `view.summary(dataset)`. Vlastný text k nemu nepridávaj: limit je 110 slov aj s tlačidlami, legendou a popismi osi.
- Graf prvej číslice kresli s `simple: true` a vždy, bez ohľadu na `testId`. V podrobnostiach k prvej číslici patrí len tabuľka.
- Všetko technické, aj vlastné doplnky návrhu, je v `details-panel`. Ten má na začiatku `details.lead` a časti s nadpismi.
- Zbalenie vlastnej časti rob cez `bind.disclosure`, nie vlastným kódom: nastaví `aria-expanded`, `hidden` aj `data-reveals`.
- `details-toggle` má triedu hlavného tlačidla, ostatné tri akcie sú menej výrazné.

## Minimálna kostra app.js

```js
(function () {
  'use strict';
  const { bind, view, fill, el } = BF;
  const get = (name) => document.querySelector(`[data-testid="${name}"]`);

  const s = BF.createSession({ onChange: render });
  const compare = bind.compare(document, s);
  const parts = [bind.intro(document, s), bind.samples(document, s), bind.lang(document, s), bind.status(document, s), bind.notices(document, s), bind.input(document, s),
    bind.import(document, s), bind.rows(document, s), bind.details(document, s), bind.exports(document, s), compare,
    bind.explain(document, s)];
  let prev = s.state;

  function show(area) { /* navigácia návrhu: ukáže alebo posunie na view-<area> */ }

  function render(state) {
    const target = view.next(prev, state);
    prev = state;
    parts.forEach((p) => p.update(state));
    const dataset = state.datasets.find((d) => d.id === state.activeId);
    // Ukážky (view.sample), zoznam súborov (view.datasetControls, compare.toggle).
    // Ak je dataset, základ: view.summary a BF.chart.mount(chart-first, {kind: 'digits', testId: 'first', …}, {simple: true, …}).
    // Do details-panel: BF.verdictText, counts, warnings, excluded, flags, stats, method, grafy second a first2, view.digitsTable.
    // Ak nie je: tieto časti vyprázdniť a skryť, aj s nadpismi.
    if (target === 'import' || target === 'empty') show('data');
    if (target === 'result') { show('result'); get('verdict').scrollIntoView(); }
    if (target === 'rows') get('rows-panel').scrollIntoView({ block: 'nearest' });
  }

  render(s.state);     // prvé vykreslenie; onChange sa pri vytvorení nevolá
})();
```

## Časté chyby

- **`view.next` len pri niektorých zmenách.** Relácia volá `onChange` aj viackrát za operáciu; ak sa `prev` neuloží vždy, stránka preskočí inam alebo vôbec.
- **Bunka vložená priamo do stránky.** Číslo z XLSX by malo aj v slovenčine bodku. Vždy `BF.fmt.cell(bunka)`.
- **Skrytý prvok, ktorý vidno.** `display: grid` v štýle prebije atribút `hidden`; preto pravidlo s `!important`.
- **Klik na už aktívnu ukážku nič neurobí.** Stav sa nezmenil, na výsledok treba prejsť po `await s.addSample(id)`.
- **Kotva dvakrát** v mobilnom a desktopovom rozložení. V DOM smie byť raz; rozloženie mení CSS.
- **Kotva pod dvoma tlačidlami.** Ku každej vedie najviac jeden ovládač s `data-reveals` po navigácii, v podrobnostiach ešte voľba testu. Rozbaľovacia časť vnútri `details-panel` test zhodí.
- **`rows-panel` v podrobnostiach.** Patrí ku grafu v základe, inak ho klik na stĺpec neukáže. Po kliknutí v podrobnostiach k nemu treba posunúť.
- **Hárok v `import-options` mimo `[data-field]`.** Import skrýva celé pole, bez obalu zostane popis.
- **Riadky alebo záver mimo záberu.** Po kliknutí na číslicu a po vyhodnotení musia byť viditeľné bez posúvania.
- **Strata fokusu** po zmiznutí tlačidla. `BF.bind` a `BF.fill` ju riešia; pri vlastných prvkoch použi `view.keepFocus`.
- **Pohyb.** `scroll-behavior: smooth`, prechody a animácie len v `@media (prefers-reduced-motion: no-preference)`.
- **Natívny výber súboru** píše „Choose Files“ v jazyku prehliadača. Skry ho vizuálne, nie cez `display: none`, a fokus ukáž na jeho popise.

## Príkazy

```
node tools/build.mjs --only=<id>
node tools/build.mjs --check --only=<id>
npm run test:e2e -- --project="<id>-*" --output=test-results/<id>
npm run test:e2e -- --project="<id>-*" jednoduchost model
npm run test:e2e -- --project="<id>-*" -g "AK-34"
npm test
```

Ak chýba `playwright/test`, pridaj pred príkaz `NODE_PATH="$(npm root -g)"`. Chyba v `src/core` sa hlási vlastníkovi jadra, návrh ju neobchádza.
