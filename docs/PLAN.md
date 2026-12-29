# Plán stavby

Správanie, API a kotvy určuje [SPEC.md](SPEC.md), matematiku [MATH.md](MATH.md).

## Príkazy

Požiadavky: Node 22+. Na e2e globálny Playwright s Chromiom (v prostredí už je, neinštalovať).

| Účel | Príkaz |
|---|---|
| Inštalácia | žiadna; projekt nemá závislosti |
| Spustenie | otvoriť `index.html` alebo `navrhy/<id>.html` dvojklikom |
| Build všetkého | `npm run build` (`node tools/build.mjs`) |
| Build jedného návrhu | `node tools/build.mjs --only=4-spis` |
| Kontrola, že HTML zodpovedá zdrojom | `npm run check` (`node tools/build.mjs --check`) |
| Kontrolná stránka | `node tools/build.mjs --kontrolna`, potom `npm run test:e2e -- --project="kontrolna*"` |
| Unit testy | `npm test` (`node --test "tests/unit/**/*.test.js"`) |
| E2E všetko | `npm run test:e2e` (`playwright test -c tests/e2e/playwright.config.js`) |
| E2E jeden návrh | `npm run test:e2e -- --project="4-spis-*"` |

Ak e2e nenájde `playwright/test`: `NODE_PATH="$(npm root -g)" npm run test:e2e`.

Príkazy fungujú od U-1.

## Pravidlá paralelnej práce

- Každý vývojár mení len súbory svojej úlohy. `src/core/files.json`, `package.json` a build sú hotové po U-1 a ďalej sa nemenia.
- Chybu jadra, ktorú nájde vývojár návrhu, nahlási. Opraví ju jeden vlastník jadra, pridá test a spustí celý build. Návrh ju neobchádza vlastným výpočtom.
- Vývojár návrhu spúšťa build iba s `--only`. Celý build robí koordinátor po zlúčení.
- Stav v tomto súbore počas paralelných vĺn označuje koordinátor, aby sa zmeny nebili.
- E2E súbežných návrhov používajú vlastný výstup: `--output=test-results/<id>`.

## Poradie

| Vlna | Úlohy | Čaká na |
|---|---|---|
| A | U-1 | nič |
| B (paralelne) | U-2, U-3, U-4, U-5, U-6 | U-1; U-2 a U-5 aj na hotový MATH.md |
| C | U-7 | U-2 až U-6 |
| D (paralelne) | U-8, U-9 | U-7 |
| E | U-10 | U-8, U-9 |
| F (paralelne) | U-11 až U-15 | U-10 |
| G | U-16 | U-11 až U-15 |

## Úlohy

### Vlna A

- [x] **U-1 Kostra, build a testy**
  - Súbory: `package.json`, `tools/build.mjs`, `src/core/files.json` a prázdne súbory jadra, `src/navrhy/<id>/{index.html,style.css,app.js,i18n.js}` pre všetkých päť, `navrhy/*.html`, `index.html`, `.gitignore` (doplniť `__pycache__/`), `tests/unit/build.test.js`, `tests/unit/zakazane.test.js`, `tests/e2e/playwright.config.js`, `tests/e2e/smoke.spec.js`.
  - `files.json` má hneď konečný zoznam: worker `ns, numbers, stats, table, xlsx, analyze, engine, worker`; ui `i18n, format, dom, samples, chart, explain, exports, session`.
  - Build: do šablóny vloží CSS, fonty ako `data:`, worker časť ako `<script id="bf-core">`, UI časť, ukážky a skript návrhu; dopočíta CSP hashe. Skončí chybou pri neplatnej syntaxi JS (`vm.Script`), pri `</script` v obsahu, pri chýbajúcom súbore a pri `http(s)://` v `src`, `href` alebo `url()` načítavanom za behu. Náhrady v šablóne robí funkciou, aby `$&` v kóde nič nepokazilo. Výstup je deterministický, bez dátumu.
  - `--check` neprepíše súbory a skončí chybou, ak sa líšia.
  - Playwright má projekty `<id>-desktop` (1280 px) a `<id>-mobil` (375 px), len Chromium, otvára `file://`.
  - Každá stránka má zatiaľ nadpis a smoke test ju otvorí bez chyby v konzole.
  - AK: základ AK-1, AK-36.
  - Doplnené oproti plánu:
    - `tests/helpers/bf.js` je jediný spôsob, ako načítať jadro v unit testoch: `load('numbers', 'stats')`. Návod je v jeho hlavičke.
    - `ns.js` je hotový vrátane `BF.Err`; nemá ho žiadna ďalšia úloha.
    - `data/ukazky/ukazky.json` je zatiaľ `[]`, naplní ho U-6. Tvar vloženého bloku `#bf-samples` opisuje hlavička `src/core/samples.js`; v Node ho vráti `collectSamples()` z `tools/build.mjs`.
    - `.gitattributes` drží LF v zdrojoch a hotovom HTML a nemení bajty vo fixtures a ukážkach.
    - Playwright má navyše projekty `rozcestnik-desktop` a `rozcestnik-mobil`; len v nich bežia `index.spec.js` a `zhoda.spec.js`. `model.spec.js` sa na kontrolnej stránke nespúšťa. Projekt `kontrolna` existuje iba pri `--project=kontrolna`.
    - Test zistí svoju stránku z `testInfo.project.metadata` (`id`, `url`, `viewport`).
    - `index.html` build nespracúva. Keď do neho U-16 pridá skript, musí doplniť aj jeho hash do CSP.

### Vlna B: jadro

- [x] **U-2 Čísla a štatistika**
  - Súbory: `src/core/{numbers,stats}.js`, `tests/unit/{numbers,stats}.test.js`.
  - Testy čítajú priamo `tests/reference/reference.json` (konštanty, `chi2Sf`, `parse`, `doubles`, `columns`, `vectors`, `states`) s toleranciami z neho. `tests/reference/` patrí matematikovi, vývojár ju nemení.
  - AK-10, AK-19, časť AK-22.

- [x] **U-3 Textové tabuľky**
  - Súbory: `src/core/table.js`, `tests/unit/table.test.js`, `tests/fixtures/csv/`.
  - Fixtures sú skutočné bajty: UTF-8 s BOM a bez, UTF-16LE, windows-1250; každý oddeľovač; úvodzovky, zalomenie v bunke, CRLF; `12,5` na riadok; `100 200 300` v jednom riadku.
  - AK-8, AK-9, časť AK-7.

- [x] **U-4 Čítač XLSX**
  - Súbory: `src/core/xlsx.js`, `tests/unit/xlsx.test.js`, `tests/fixtures/xlsx/`, `tests/fixtures/make-xlsx.js`.
  - Fixtures skladá skript (ZIP s metódou 0 aj 8, data descriptor). Pokryť každé pravidlo XLSX zo SPEC, časť 6, vrátane poškodeného archívu, šifrovaného súboru, `.xls` a prekročeného stropu.
  - Skript nevytvorí presne to, čo Excel. Kontrola na súbore uloženom skutočným Excelom alebo LibreOffice zostáva ako položka U-16.
  - AK-11, časť AK-12.

- [x] **U-5 Preklady, formát a bezpečný DOM**
  - Súbory: `src/core/{i18n,format,dom}.js`, `tests/unit/{i18n,format}.test.js`.
  - Obsahuje texty pre všetky kódy zo SPEC, časť 5, vzorce, metodiku, vysvetlenie a popisy grafov. Interpretačné vety sú podľa MATH.md.
  - Testy: rovnaké kľúče a parametre v SK aj EN; každý kód má text; rovnaká kontrola pre `i18n.js` každého návrhu.
  - AK-3, AK-4, AK-16, AK-33.

- [x] **U-6 Ukážkové dáta**
  - Súbory: `data/ukazky/*`, `src/core/samples.js`, `docs/UKAZKY.md`, `tests/unit/samples.test.js`.
  - Šesť súborov podľa SPEC, časť 10, skopírovať z `tests/reference/datasets/`; pri `obyvatelstvo` CSV so stĺpcom krajín.
  - `docs/UKAZKY.md` je podrobný návod na výmenu za autorov Excel podľa SPEC, časť 10, vrátane pregenerovania referenčných hodnôt.
  - E2e testy nesmú závisieť od konkrétnych `id` ukážok, čítajú ich z `ukazky.json`.
  - `samples.test.js` overuje záznamy, súbory, preklady a že každé `id` má referenciu. Že jadro nájde uvedený hárok a stĺpec a výsledok sedí s referenciou, overí `session.test.js` v U-7.
  - AK-31, AK-32.

### Vlna C

- [x] **U-7 Analýza, engine, Worker a relácia**
  - Súbory: `src/core/{analyze,engine,worker,session}.js`, `tests/unit/{analyze,engine,session}.test.js`.
  - `session` musí v Node bežať bez Workera. Testy: poradie súbežných volaní, viac súborov naraz s jedným chybným, zrušenie importu, posledný odstránený dataset, päť v porovnaní, 100 000 riadkov, súčet riadkov pod číslicou rovný počtu a časti `datasets`, `edgeInputs`, `heuristics`, `resolution` z `reference.json`.
  - AK-5 až AK-7, AK-12 až AK-15, AK-19 až AK-24, AK-26 (logika).
  - Doplnené oproti plánu:
    - `tests/e2e/relacia.spec.js` skúša reláciu v Chromiu s Workerom: ukážka, XLSX, 100 000 riadkov, pád Workera a beh bez neho. U-9 ho nemení.
    - Nový kód chyby `browser_unsupported` (XLSX v prehliadači bez `DecompressionStream`), nový text `import.value`.
    - `Source.preview` má navyše `value` a `reason`, bez nich by sa pri prepnutí desatinného znaku (AK-10) v ukážke nič nezmenilo. `Dataset` má navyše `columnLetter`.
    - SPEC, časti 5 a 6, je zosúladený so skutočným API po U-2 až U-7.
    - Kontrola poradových čísel nerozpisuje celé čísla dlhšie než 1000 číslic; také čísla sa za poradové nepovažujú.

### Vlna D

- [x] **U-8 Grafy, vysvetlenie a exporty**
  - Súbory: `src/core/{chart,explain,exports}.js`, `tests/unit/{chart,explain,exports}.test.js`.
  - Správa na tlač je v `#bf-report`, mimo tlače skrytá. Obsah je spoločný, farby berie z CSS premenných návrhu.
  - AK-27 až AK-30, AK-33 (logika).

- [x] **U-9 Spoločná sada e2e testov**
  - Súbory: `tests/e2e/*.spec.js` okrem smoke, `tests/e2e/helpers.js`, `tests/fixtures/e2e/`.
  - Jeden súbor testov na oblasť, len cez kotvy zo SPEC, časť 7; žiadne podmienky podľa názvu návrhu okrem samostatného `model.spec.js`, ktorý overí AK-37.
  - Názov každého testu začína číslom AK. Offline sa vynúti cez `context.setOffline(true)` a zlyhaním pri akejkoľvek požiadavke mimo `file:`, `blob:`, `data:`.
  - AK-1 až AK-35, AK-37.

### Vlna E

- [x] **U-10 Kontrolná stránka**
  - Súbory: `tests/kontrolna/{index.html,style.css,app.js,i18n.js}`; build ju s `--kontrolna` zloží do `build/kontrolna.html` (ignorované gitom; `test-results/` Playwright pri štarte maže) (vstupný bod pripraví U-1), projekt `kontrolna` v Playwright configu pripraví tiež U-1.
  - Neštylizovaná stránka so všetkými kotvami. Overí API, session a e2e testy skôr, než ich použije päť ľudí naraz. Nie je súčasťou odovzdania a návrhy z nej nekopírujú rozloženie.
  - Hotovo, keď na nej prejdú všetky spoločné e2e testy okrem AK-36 a AK-37. Medzery v API sa opravia tu a zapíšu do SPEC.
  - Doplnené oproti plánu:
    - Nové súbory jadra `view.js` a `bind.js` (preto sa zmenil aj `files.json`): obsah a väzby, ktoré by inak každý návrh písal znova. API je v SPEC, časť 6, postup v [NAVRH-NAVOD.md](NAVRH-NAVOD.md).
    - Projekty `kontrolna-mobil` a `kontrolna-linearna` (`?linearna`, všetko pod sebou naraz); všetky tri spustí `--project="kontrolna*"`.
    - Bunky z XLSX sú v `preview` a `rows` typu `number` a vypisuje ich `BF.fmt.cell`; nová metóda `s.addNotice`; `BF.fill` zachová fokus.
    - Nové e2e testy: fokus po akcii, súbor pustený mimo `drop-zone`, čísla z XLSX podľa jazyka, šírka správy aj s písmom s pevnou šírkou. `openRows` čaká na načítané riadky.
    - `src/core` je týmto pre vlnu F uzavreté; platia pravidlá paralelnej práce vyššie.

### Vlna F: päť návrhov paralelne

Každá úloha mení iba `src/navrhy/<id>/**` a `navrhy/<id>.html`. Fonty: woff2 `latin` a `latin-ext` z balíkov `@fontsource/*` (npm), rezy 400 a 700, spolu s licenciou v `fonts/`; copyright sa vloží aj ako komentár do HTML. Hotovo je, keď prejde celá e2e sada v oboch šírkach, vývojár si pozrel snímky v 375 px a 1280 px a tlač do PDF.

- [x] **U-11 Rukopis** `1-rukopis`: Source Serif 4. Generovaný článok, poznámky na okraji.
- [x] **U-12 Laboratórium** `2-laboratorium`: IBM Plex Sans a Mono. Prepojené panely, šípky na číslice.
- [x] **U-13 Výprava** `3-vyprava`: Baloo 2 a Nunito. Sprievodca, kreslenie odhadu aj klávesnicou.
- [x] **U-14 Spis** `4-spis`: Oswald a Courier Prime. Záložky, stopy zoradené podľa odchýlky.
- [x] **U-15 Porovnávač** `5-porovnavac`: systémové písmo. Triedená tabuľka, bočný panel, pustenie súboru kamkoľvek.
  - Všetky: AK-1 až AK-35 v rozhraní, AK-37.
  - Odchýlky vo fontoch od pravidla „latin a latin-ext, rezy 400 a 700“:
    - Rukopis má navyše kurzívu 400 (latin aj latin-ext) a v reze 400 podmnožiny `greek` a `extra` pre vzorce.
    - Výprava má Baloo 2 len v reze 700, používa sa iba v nadpisoch.
    - Laboratórium, Výprava a Spis nemajú vo vložených písmach niektoré znaky vzorcov (napr. χ, Σ, √, ᵢ), kreslí ich náhradné písmo. Na snímkach sú čitateľné, preto sa podmnožiny nepridali.

### Vlna G

- [x] **U-16 Rozcestník a záverečné overenie**
  - Súbory: `index.html`, `README.md`, `tests/e2e/index.spec.js`, `tests/e2e/zhoda.spec.js`.
  - `zhoda.spec.js` nahrá tie isté súbory do všetkých piatich a porovná `data-value` a `data-code`.
  - Celý build, `npm run check`, všetky testy. Ručne: súbor z Excelu alebo LibreOffice, otvorenie exportovaného CSV, vytlačené PDF.
  - Skúšobne vymeniť jednu ukážku za `.xlsx` podľa `docs/UKAZKY.md` a vrátiť ju späť.
  - AK-19, AK-32, AK-36.
  - Doplnené oproti plánu:
    - `README.md` nie je súčasťou tejto úlohy, píše ho release.
    - Nový `tools/nahlady.cjs` vloží do `index.html` skutočné snímky návrhov a hash skriptu do CSP. Nie je v builde, lebo snímka závisí od písem počítača. Po zmene vzhľadu alebo ukážok ho treba spustiť ručne (UKAZKY.md, krok 5). Snímky sú slovenské aj v anglickej verzii.
    - Opravy jadra z vývoja návrhov: nadpisy „Kedy zákon zvyčajne sedí“ a „Kedy zvyčajne nesedí“ vkladá `BF.bind.explain`; medzi číslom a jednotkou je nedeliteľná medzera; vyradená prázdna bunka je „riadok 5“ bez dvojbodky (`BF.view.example`, spoločné so správou); nadpis riadkov a popis tlačidla číslice povedia, či ide o prvú číslicu, druhú alebo dvojicu; stĺpce s rovnakým názvom majú v importe písmeno.
    - Výmena ukážky za `.xlsx` je vyskúšaná na kópii mimo repozitára, súbor zapísal openpyxl. Import, CSV a PDF sú ručne overené so súborom z LibreOffice; súbor uložený skutočným Excelom ešte nikto nevyskúšal.
  - Opravy jadra po záverečnej previerke (podrobne v SPEC, časti 2 až 7): strop 1000 hárkov; ukážka importu najviac s 31 stĺpcami; dvojklik na odstránenie, vloženie, potvrdenie a zrušenie importu platí raz; fokus na nadpise importu; otázka pri odchode s vlastnými dátami; správa aj cez Ctrl+P; pásmo MAD s výhradou pri málo číslach (`BF.madText`); licencie písiem v hotovom HTML; zmazané nepoužité texty.
    - Legenda porovnania: texty grafu preberali `tabular-nums` návrhu, boli širšie, než sa nameralo, a prekrývali sa. Graf tieto vlastnosti ruší.
    - Opravy z previerky majú trvalé testy v `model.spec.js`, `porovnanie.spec.js`, `pristupnost.spec.js` (šírka 320 px) a `pouzitelnost.spec.js`. Testy pre návrhy a legendu sú overené na verzii pred opravou, kde padajú. Pri 320 px bola chyba v návrhoch 2 až 5, v Rukopise nie.
    - Odchýlka od zadania opráv: pri samotných ukážkach sa prehliadač pri odchode nepýta, dajú sa otvoriť znova.

### Vlna H: zjednodušenie

Nové AK-38 až AK-42, zmenené AK-2, 5, 16 až 18, 21, 24, 27, 29 až 31, nové modely v SPEC, časť 8. Výpočty, správa a CSV sa nemenia.

- [x] **U-17 Spoločný základ**
  - Súbory: `src/core/{i18n,view,bind,chart,samples}.js`, `data/ukazky/ukazky.json`, `tests/kontrolna/`, `tests/e2e/`, `index.html`, `docs/`.
  - Odchýlky od zadania:
    - Krátky riadok ukážky je pole `short` v `ukazky.json`, nie prekladový kľúč. Kľúč by porušil AK-32: výmena ukážky by si pýtala zmenu kódu.
    - Rukopis stráca vlastnú tlač (`ownPrint`). So zatvorenými podrobnosťami by Ctrl+P vytlačilo len abstrakt, preto tlačí spoločnú správu.
    - PNG so zatvorenými podrobnosťami ukladá prvú číslicu, aj keď bol predtým zvolený iný test.
    - Na mobile sa celá úvodná karta do prvej obrazovky nezmestí. Meria sa jej nadpis a veta o 30 číslach zo 100.
- [ ] **U-18 až U-22 Úprava návrhov 1 až 5** (paralelne), podľa SPEC, časti 7 a 8.
- [ ] **U-23 Záver:** zmazať nepoužité texty z `i18n.js` (`app.intro`, `explain.law`, `explain.why`, `explain.when`, `explain.whenNot`, ak ich už nič nepoužíva), nové náhľady cez `tools/nahlady.cjs`, celý build a všetky testy.

Po U-7 a znova po U-16 matematik nezávisle prepočíta výsledky (režim B).

## Riziká

| Riziko | Ošetrenie |
|---|---|
| Návrhy sa zlejú do piatich farieb jedného rozloženia | AK-37 a `model.spec.js` overujú správanie z časti 8 |
| Chyba API sa objaví až pri piatich návrhoch | U-10 pred vlnou F |
| Neobvyklý XLSX | samostatná sada fixtures a kontrola na skutočnom súbore; autorov Excel je ďalší test |
| Firefox a Safari sa v prostredí netestujú | používajú sa len bežne dostupné API; v README uviesť ako neoverené, kým ich niekto neskúsi |
