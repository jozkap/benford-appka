# Špecifikácia: päť návrhov appky na Benfordov zákon

## 1. Cieľ a používatelia

Appka vyhodnotí vlastné súbory čísel podľa Benfordovho zákona. Slúži ako praktická časť SOČ. Vzniká päť plnohodnotných návrhov s rovnakými výpočtami a funkciami, ale s iným vzhľadom a spôsobom ovládania; autor si z nich vyberie.

Používatelia:
- **autor práce** nahráva a porovnáva dáta a výsledky vkladá do práce,
- **porota** chce vidieť vzorce, testové hodnoty a ošetrenie dát,
- **laik** chce jednu zrozumiteľnú vetu.

**Rozdelenie zodpovednosti dokumentov.** Tento dokument určuje správanie, API a názvy kódov. `docs/MATH.md` určuje vzorce, pravidlá uznania hodnoty za číslo, prahy, rozhodovacie pravidlá záveru, povolené formulácie a referenčné hodnoty. Pri rozpore platí v matematike MATH.md, v názvoch a tvare API SPEC.md. Rozpor sa nahlási, nerieši sa potichu v kóde.

## 2. Rozsah

### V prvej verzii
1. Vstup: CSV, TXT, XLSX/XLSM, vloženie textu, ukážkové dáta; výber hárka a stĺpca.
2. Prvá číslica, druhá číslica, prvé dve číslice; chí-kvadrát, MAD, z-skóre číslic.
3. Záver ľudskou rečou, rozbaliteľné podrobnosti, upozornenia na nevhodné dáta, prehľad vyradených hodnôt.
4. Klik na číslicu ukáže riadky z dát; označenie nápadných číslic.
5. Porovnanie viacerých súborov.
6. Export PNG, CSV a správa na tlač/PDF.
7. Interaktívne vysvetlenie zákona.
8. Prepínač SK/EN.

### Nebude v nej
- server, účty, ukladanie alebo zdieľanie dát; po obnovení stránky sú dáta preč,
- starý `.xls`, `.xlsb`, `.ods` a súbory chránené heslom (dostanú zrozumiteľnú hlášku),
- úprava dát v appke, prepočet vzorcov z Excelu, filtrovanie riadkov,
- prvé tri číslice, Kolmogorovov-Smirnovov test a iné testy,
- verdikt „podvod“ alebo „pravé dáta“,
- vlastné generovanie PDF: použije sa tlač prehliadača do PDF.

## 3. Technológie

| Voľba | Dôvod |
|---|---|
| HTML, CSS, vanilla JS; jeden `.html` na návrh | otvorí sa dvojklikom, bez inštalácie a internetu |
| Zdieľané jadro v `src/core`, vkladá ho `tools/build.mjs` (Node 22, bez závislostí) | výpočty sú v zdrojoch raz, hotové HTML sú samostatné |
| Klasické skripty s globálnym `BF`, nie ES moduly | `import` zo súboru na `file://` nefunguje; ten istý súbor sa dá načítať v prehliadači, Workeri aj v Node testoch |
| Web Worker z Blob URL | 100 000 riadkov nezamrazí stránku; bez Workera beží ten istý engine v hlavnom vlákne |
| Vlastný čítač XLSX cez `DecompressionStream('deflate-raw')` | potrebujeme len čítať hodnoty; odpadá veľká knižnica a jej zraniteľnosti |
| SVG grafy generované jadrom | ostrá tlač, prevod na PNG cez canvas |
| Fonty OFL vložené ako `data:` woff2 | rovnaký vzhľad na každom počítači; za behu sa nič nesťahuje |
| `node:test`, Playwright | jadro bez závislostí; Playwright je globálne v prostredí |

Overené spikom v Chromiu na `file://`: Worker z Blobu, `deflate-raw`, dekódovanie windows-1250, SVG do PNG a CSP z časti 9. Podľa MDN a web.dev treba približne Chrome/Edge 103, Firefox 113, Safari 16.4. V prostredí je len Chromium, Firefox a Safari sa automaticky netestujú.

### Štruktúra

```
index.html                    rozcestník (ručne písaný, samostatný)
navrhy/<id>.html              hotové návrhy, commitujú sa (dist/ a build/ sú v .gitignore)
src/core/*.js                 spoločné jadro
src/navrhy/<id>/              index.html, style.css, app.js, i18n.js, fonts/
data/ukazky/                  ukážky + ukazky.json
tools/build.mjs
tests/unit/  tests/e2e/  tests/fixtures/
docs/
```

`<id>`: `1-rukopis`, `2-laboratorium`, `3-vyprava`, `4-spis`, `5-porovnavac`.

## 4. Akceptačné kritériá

Ak nie je uvedené inak, platia pre každý z piatich návrhov.

### Spustenie a jazyk
- **AK-1** Používateľ otvorí `navrhy/<id>.html` cez `file://` bez internetu. Appka je použiteľná, v konzole nie je chyba a stránka nevyšle žiadnu sieťovú požiadavku.
- **AK-2** Bez dát vidí, čo appka robí, možnosť vybrať súbor, vložiť čísla a skúsiť ukážku. Nevidí prázdne grafy, nuly ani `NaN`.
- **AK-3** Prvé otvorenie je po slovensky. Klik na SK/EN hore prepne všetky texty, popisy grafov a formát čísel bez straty dát, výberu a rozpracovaného importu. Zmení sa aj `<html lang>`.
- **AK-4** Voľba jazyka sa po obnovení zachová, ak prehliadač dovolí `localStorage`. Ak nie, appka funguje ďalej po slovensky.

### Vstup
- **AK-5** Po výbere alebo pretiahnutí súboru CSV, TXT či XLSX sa zobrazí import: názov, hárok (ak ich je viac), stĺpec, prepínač hlavičky, ukážka prvých riadkov a počet čísel. Predvybraný je prvý viditeľný hárok a stĺpec s najviac číslami. Po potvrdení sa bez ďalšieho kliknutia zobrazí záver.
- **AK-6** Pri viacerých súboroch naraz sa importy ponúknu postupne s poradím („1 z 3“). Zrušenie jedného neovplyvní ostatné. Chybný súbor sa ohlási podľa názvu a ostatné pokračujú.
- **AK-7** Text vložený zo schránky, aj stĺpce skopírované z Excelu oddelené tabulátorom, prejde tým istým importom. Prázdne pole ukáže výzvu, nie chybu výpočtu.
- **AK-8** CSV s oddeľovačom `;`, `,`, tabulátorom alebo `|`, s úvodzovkami aj zalomením v bunke sa správne rozdelí. Oddeľovač sa dá v importe zmeniť a ukážka sa obnoví.
- **AK-9** Názvy stĺpcov s diakritikou sú správne z UTF-8 s BOM aj bez neho, UTF-16 s BOM a windows-1250.
- **AK-10** `1 234,56`, `1.234,56` a `1,234.56` sa prečítajú podľa rozpoznaného formátu. Pri nejednoznačnom stĺpci (napr. samé `1,234`) appka upozorní, výpočet však neblokuje. Používateľ môže prepnúť desatinnú čiarku/bodku a ukážka sa zmení.
- **AK-11** Z XLSX sa správne načítajú zdieľané aj vložené texty, formátované čísla (mena, percentá), uložené výsledky vzorcov a viac hárkov. Dátumy, logické hodnoty a chyby sa vyradia s dôvodom. Vzorec bez uloženého výsledku sa vyradí a appka poradí súbor otvoriť a uložiť v Exceli.
- **AK-12** Prázdny súbor, `.xls`, súbor s heslom, nepodporovaný typ, poškodený XLSX a súbor nad limit (50 MB) dajú každý vlastnú zrozumiteľnú hlášku s radou. Predtým načítané dáta zostanú.
- **AK-13** Stĺpec bez použiteľných čísel sa nedá potvrdiť a appka povie prečo; používateľ môže zvoliť iný.
- **AK-14** Z už načítaného súboru sa dá pridať ďalší stĺpec alebo hárok bez nového výberu súboru.
- **AK-15** CSV so 100 000 riadkami sa od potvrdenia vyhodnotí do 5 s v testovacom prostredí. Počas práce je viditeľný stav a hlavné vlákno nestojí naraz viac než 200 ms.

### Výsledok
- **AK-16** Hore je jednovetový záver v bežnom jazyku, vedľa neho počet použitých čísel. Text zodpovedá MATH.md, časť 7, vrátane stálej vety, že odchýlka nie je dôkaz podvodu a zhoda nie je dôkaz pravosti. Pri pravdepodobne nevhodných dátach stojí upozornenie pred záverom.
- **AK-17** Používateľ prepne prvú číslicu, druhú číslicu a prvé dve číslice. Pri každej vidí graf pozorovaných a očakávaných podielov a tabuľku: číslica, počet, pozorované %, očakávané %, rozdiel.
- **AK-18** Podrobnosti sú na začiatku zbalené a po rozbalení ukážu vzorce, chí-kvadrát, stupne voľnosti, kritickú hodnotu, p-hodnotu, MAD s pásmom a zdrojom hraníc, MAD čakané len náhodou, záver testu, počet preskočených krátkych čísel a obmedzenia. V návrhoch, kde sú dáta stále viditeľné (2 a 5), môžu byť na šírke od 1024 px rozbalené.
- **AK-19** Hodnoty sa zhodujú s referenciami v MATH.md v ich toleranciách a pre tie isté dáta sú vo všetkých piatich návrhoch totožné.
- **AK-20** Vidí počet všetkých, použitých a vyradených hodnôt a vyradené rozdelené podľa dôvodu s príkladmi a číslami riadkov. Použité + vyradené = všetky.
- **AK-21** Pri málo hodnotách, úzkom rozsahu a ďalších situáciách z MATH.md sa pri závere zobrazí upozornenie s dôvodom. Výpočet neblokuje.
- **AK-22** Nápadné číslice (pravidlo v MATH.md) sú označené textom alebo tvarom, nielen farbou, a je pri nich smer (viac/menej, než sa čaká). Ak žiadne nie sú alebo je na ne málo dát, appka to povie. V rozhraní sa volajú „nápadné číslice“, nikdy „podozrivé“.
- **AK-23** Klik na číslicu v grafe alebo tabuľke ukáže riadky z dát, ktoré ju majú: číslo riadka v súbore, pôvodnú hodnotu a ostatné bunky riadka (najviac 8 stĺpcov, napr. názov krajiny), po 50. Celkový počet sa rovná počtu v tabuľke. Číslica s nulou výskytov ukáže prázdny stav.

### Porovnanie
- **AK-24** Pri dvoch a viac súboroch vidí tabuľku (n, MAD, MAD čakané náhodou, pásmo, chí-kvadrát, p, záver) a spoločný graf podielov s očakávaným rozdelením. Pri veľmi rozdielnych n dostane upozornenie podľa MATH.md, časť 9. Vyberá, ktoré súbory porovná; graf zobrazí najviac 4 naraz a pri ďalšom to povie. Rady sa líšia aj čiarou alebo značkou.
- **AK-25** Pri menej než dvoch súboroch porovnanie vysvetlí, čo treba pridať.
- **AK-26** Súbor sa dá odstrániť. Po odstránení posledného sa vráti prázdny stav. Rovnaké názvy sa rozlíšia poradím.

### Export
- **AK-27** PNG obsahuje práve zobrazený graf s názvom dát, typom testu, legendou a n, šírka aspoň 1600 px.
- **AK-28** CSV sa otvorí v Exceli so správnou diakritikou a stĺpcami: v SK `;` a desatinná čiarka, v EN `,` a bodka. Text začínajúci `=`, `+`, `-`, `@`, tabulátorom alebo CR sa nespustí ako vzorec.
- **AK-29** Tlač správy obsahuje názov dát, dátum, záver, upozornenia, všetky tri testy s grafmi a tabuľkami, vyradené hodnoty a metodiku. Neobsahuje ovládacie prvky a grafy ani riadky tabuliek sa na A4 nerozrežú.

### Vysvetlenie, ukážky, bezpečnosť, prístupnosť
- **AK-30** Vysvetlenie je dostupné aj bez dát. Používateľ mení posuvníkom tempo rastu a hneď vidí, ako sa menia podiely prvých číslic voči zákonu; text povie, prečo je jednotka najčastejšia a kedy zákon neplatí.
- **AK-31** Klik na ukážku ju hneď vyhodnotí. Pri každej je pôvod a pri umelo vytvorenej jasné označenie „vygenerované dáta“.
- **AK-32** Po výmene súboru v `data/ukazky/` a záznamu v `ukazky.json` podľa `docs/UKAZKY.md` a po jednom builde sú nové ukážky vo všetkých návrhoch bez zmeny kódu.
- **AK-33** Názov súboru, hlavička či bunka s textom `<img src=x onerror=...>` sa zobrazí ako text a nič sa nespustí, a to ani v správe a grafe.
- **AK-34** Všetko sa dá ovládať klávesnicou s viditeľným fokusom; stav a chyby oznámi čítačka; graf má textovú náhradu v tabuľke; bežný text má kontrast aspoň 4,5 : 1. `prefers-reduced-motion` vypne animácie.
- **AK-35** Pri 375 px a 1280 px nie je vodorovný posun stránky (široké tabuľky sa posúvajú vo vlastnom ráme) a všetky funkcie sú dostupné.
- **AK-36** `index.html` predstaví päť návrhov, ich model ovládania a pre koho sú, a po kliknutí ich otvorí. Má prepínač SK/EN.
- **AK-37** Každý návrh má model interakcie opísaný v časti 8, nielen iné farby.

## 5. Dátový model

`TestId = 'first' | 'second' | 'first2'`. Podiely sú v intervale 0–1, nezaokrúhlené. `Msg = {code: string, params: object}`; text k nemu dá `BF.msg(group, msg)`.

```js
Source = {
  id, name, kind,            // 'csv'|'txt'|'xlsx'|'paste'|'sample'
  encoding,                  // 'utf-8'|'utf-16le'|'utf-16be'|'windows-1250'|null
  delimiter,                 // ';'|','|'\t'|'|'|'space'|'none'|null (xlsx)
  sheets: [{name, hidden}],  // CSV/TXT/paste: jeden hárok s name ''
  selection: {sheet, column, header, delimiter, numberFormat},   // indexy od 0
  columns: [{index, letter, label, numericCount, nonEmptyCount}],// aktuálneho hárka
  preview: [{row, cells: [string]}],     // najviac 8 riadkov
  numberFormat: {used, ambiguous},       // used: 'comma'|'dot'
  counts: {total, used, excluded},       // pre vybraný stĺpec
  transposed,                            // jeden riadok čísel zmenený na stĺpec
  warnings: [Msg],
  error: Msg | null                      // napr. no_numbers; blokuje potvrdenie
}

Dataset = {
  id, sourceId, name, sheetName, columnLabel, sampleId,  // sampleId alebo null
  counts: {total, used, excluded},
  excluded: [{reason, count, examples: [{row, raw}]}],   // najviac 5 príkladov
  columns: [string],               // názvy stĺpcov pre výpis riadkov, najviac 8
  summary: {min, max, orders, spread90},  // z |x|; orders = log10(max/min); min/max mimo rozsahu double je null
  warnings: [Msg],
  tests: {first: TestResult, second: TestResult, first2: TestResult},
  verdict: {code, conflict, params: {n, min, unsuitable, alsoIn: [TestId]}}
}

TestResult = {
  id, n, skipped, verdict,   // verdict: kód záveru tohto testu; skipped: použité čísla, ktoré pre test nemajú dosť číslic
  digits: [{digit, count, expectedCount, observed, expected, diff, z, p, flag}],
                             // p po Bonferroniho oprave; flag: 'high'|'low'|null
  chi2: {value, df, critical, alpha, p, significant, minExpected, reliable},
  mad: {value, level, thresholds, expectedByChance}   // thresholds: [t1, t2, t3]
}
```

Pri `n = 0` sú `observed`, `diff`, `z`, `p`, `expectedCount`, `chi2.value`, `chi2.p`, `chi2.minExpected`, `mad.value`, `mad.level` a `mad.expectedByChance` `null`; nikdy `NaN`.

**Kódy** (uzavreté zoznamy; ak MATH.md potrebuje ďalší, doplní sa sem aj do prekladov):

- `verdict.code` aj `TestResult.verdict`: `too_few`, `consistent`, `small_deviation`, `inconclusive`, `deviation`. Záver datasetu je záver testu `first`. `conflict: true` znamená, že MAD a chí-kvadrát ukazujú opačným smerom. `unsuitable` a `alsoIn` (testy s lokálnou odchýlkou) pridávajú vety, kód nemenia. Pravidlá: MATH.md, časť 7.
- `mad.level`: `close`, `acceptable`, `marginal`, `nonconforming`.
- `excluded.reason`: `empty`, `text`, `zero`, `date`, `format_conflict`, `boolean`, `error`, `formula_no_value`.
- `warnings` datasetu: `narrow_range`, `sequential`, `same_length`, `years`, `leading_zeros`, `duplicates`, `price_endings`, `mixed_signs`, `small_sample`, `low_expected`, `many_excluded`. Podmienky: MATH.md, časť 8.
- `warnings` zdroja: `ambiguous_number_format`, `formulas_without_values`.
- `error`: `empty_file`, `empty_paste`, `xls_unsupported`, `password_protected`, `type_unsupported`, `xlsx_corrupt`, `file_too_large`, `sheet_too_large`, `no_numbers`, `read_failed`, `internal`.

**Počítanie riadkov.** `total` sú bunky zvoleného stĺpca od prvého riadka po hlavičke (alebo od prvého riadka) po posledný neprázdny riadok hárka. `row` je poradie v pôvodnom súbore od 1 vrátane hlavičky; pri bunke s viacerými riadkami textu ide o poradie záznamu. Pri `transposed` je to poradie hodnoty.

## 6. Verejné API jadra

Súbory v `src/core` rozširujú `globalThis.BF`. V Node sa načítajú cez `require`. Návrhy používajú **len** API z tejto časti. Poradie súborov drží `src/core/files.json`: `worker` (čisté výpočty, bez DOM) a `ui`.

### Worker časť

| Súbor | Funkcia | Výsledok |
|---|---|---|
| `numbers.js` | `BF.numbers.detectFormat(strings, delimiter)` | `{used:'comma'|'dot', ambiguous}` |
| | `BF.numbers.parse(raw, format)` | `{ok:true, sig, exp10, decimals, sign, leadingZero}` alebo `{ok:false, reason}`; `sig` je text platných číslic, význam polí je v MATH.md, časť 2.1 |
| | `BF.numbers.fromDouble(x)` | to isté pre číselnú bunku XLSX, zaokrúhlené na 15 platných číslic |
| `stats.js` | `BF.stats.expected(testId)` | pole očakávaných podielov |
| | `BF.stats.digitOf(sig, testId)` | číslo alebo `null`, ak `sig` nemá dosť číslic; spôsobilé krátke hodnoty predtým doplní `analyze` nulou (MATH.md, časť 2.3) |
| | `BF.stats.evaluate(counts, testId, skipped)` | `TestResult` |
| | `BF.stats.chi2p(x, df)` | p-hodnota |
| `table.js` | `BF.table.decode(Uint8Array)` | `{text, encoding}` |
| | `BF.table.parse(text, delimiter='auto')` | `{rows: Cell[][], delimiter, transposed}` |
| | `BF.table.detectHeader(rows)` | boolean |
| `xlsx.js` | `await BF.xlsx.open(Uint8Array)` | `{sheets:[{name, hidden}], readSheet(index): Promise<Cell[][]>}`; chyba je `BF.Err` |
| `analyze.js` | `BF.analyze(cells, {firstRow, numberFormat, delimiter})` | dátová časť `Dataset` + interné pole riadkov |
| `engine.js` | `BF.createEngine()` | `open`, `select`, `commit`, `rows`, `release`; ten istý objekt vo Workeri aj mimo neho |

```js
Cell = {t: 's'|'n'|'d'|'b'|'e'|'f'|'', v: string}
// text | číslo | dátum | logická | chyba | vzorec bez hodnoty | prázdna
// row = index riadka v rows + 1; prázdne riadky sa v rows zachovávajú
BF.Err = class extends Error { code; params }
```

**Pravidlá textových tabuliek**
- Kódovanie: BOM, potom striktné UTF-8, inak windows-1250.
- Oddeľovač: tabulátor, `;`, `|`, `,` v tomto poradí, ak dá stabilný počet stĺpcov aspoň 2 v ≥ 90 % z prvých 50 neprázdnych riadkov; znaky v úvodzovkách sa nerátajú.
- Čiarka nie je oddeľovač, ak je každý riadok, ktorý ju obsahuje, jedno číslo s desatinnou čiarkou (`12,5`) alebo bodkou (`1,234.56`), prípadne čísla oddelené medzerami (`12,5 13,7`). Riadky bez čiarky (hlavička `Suma`, `n/a`) sa neposudzujú; `100,200,300` sú tri stĺpce.
- Bez oddeľovača je riadok jedna bunka (`none`). Delenie medzerami (`space`) sa určuje pre celý súbor z prvých 50 neprázdnych riadkov: aspoň 90 % riadkov (bez hlavičky) tvoria len čísla a riadkov, ktoré sa dajú čítať iba ako viac čísel (`12 34`), je aspoň jeden a nie menej než tých, čo môžu byť jedno číslo s medzerou ako oddeľovačom tisícov (`1 234`). Potom sa delia všetky riadky vrátane hlavičky. Pevná medzera nedelí.
- Úvodzovka bez páru alebo taká, za ktorej párom nenasleduje koniec bunky, je obyčajný znak.
- Strop je 5 000 000 buniek kontrolovaný počas čítania, prázdny riadok sa ráta ako jedna: `sheet_too_large`.
- Jediný neprázdny riadok s aspoň 3 číselnými bunkami sa zmení na stĺpec (`transposed`). Jediný riadok čísel oddelených medzerou sa delí vždy.
- Hlavička: prvý neprázdny riadok má aspoň jednu textovú bunku, z čísel najviac celé roky 1800 až 2100 a pod ním sú čísla. Ak v ňom roky sú, v každom stĺpci pod nimi musí byť rokov menej než polovica neprázdnych buniek: `Krajina;2022;2023` je hlavička, `Slovensko;2022;5400` nad ďalšími riadkami s rokmi nie.

**Pravidlá XLSX**
- Formát sa určuje podľa obsahu, nie prípony. Podpis `PK` je ZIP a musí mať `xl/workbook.xml`; podpis `D0 CF 11 E0` je `.xls` alebo šifrovaný súbor (rozlíši prúd `EncryptedPackage`).
- ZIP sa číta cez centrálny adresár, metódy 0 a 8. Zip64 a iné metódy sú `xlsx_corrupt`.
- Rozbalená položka má strop 300 MB kontrolovaný počas čítania, hárok 5 000 000 buniek: `sheet_too_large`.
- Vo Workeri ani v Node nie je `DOMParser`, preto vlastný jednoduchý prechod XML: entity, CDATA, predpona menného priestoru, formátovaný text z viacerých `<r>`, vynechané `<rPh>`, `inlineStr`, `t="str"`, chýbajúce atribúty `r`. Cesty hárkov cez `workbook.xml.rels`.
- Dátum je číselná bunka, ktorej štýl má dátumový `numFmt` (vstavaný alebo vlastný, mimo textu v úvodzovkách a hranatých zátvoriek).
- Číslo sa pred prevzatím číslic zaokrúhli na 15 platných číslic, čo je presnosť Excelu; `2.9999999999999996` je teda 3. Formát zobrazenia hodnotu nemení.
- Hárky sa čítajú až pri výbere.

### UI časť

```js
const s = BF.createSession({onChange(state) {}});   // DOM sa nedotýka
s.state = {
  lang, busy: null | {phase: 'reading'|'parsing'|'analyzing', name},
  pending: [Source],        // import sa robí pre pending[0]
  pendingTotal, pendingIndex,           // pre text „1 z 3“
  datasets: [Dataset], activeId, testId,
  selectedDigit: null | {testId, digit},
  rows: null | {datasetId, testId, digit, total, offset, items: [{row, raw, cells: [string]}]},
  compareIds,               // najviac 4; nové datasety sa pridávajú, kým je miesto
  notices: [{id, code, params}]         // chyby na zobrazenie
}
```

Stav je pre návrh len na čítanie. Metódy vracajú Promise splnený po ustálení stavu; očakávané chyby neodmietajú Promise, ale pridajú `notices`. Operácie sa vykonávajú v poradí volania.

| Metóda | Účinok |
|---|---|
| `s.addFiles(FileList|File[])`, `s.addText(text)` | pridá do `pending` |
| `s.addSample(id)` | rovno vytvorí dataset; opakovaný klik iba aktivuje existujúci |
| `s.updatePending({sheet?, column?, header?, delimiter?, numberFormat?})` | prepočíta `pending[0]` |
| `s.confirmPending()`, `s.cancelPending()` | vytvorí a aktivuje dataset / zahodí |
| `s.reopen(datasetId)` | zdroj vráti do importu pre ďalší stĺpec |
| `s.setActive(id)`, `s.remove(id)` | zmena výberu, pri zmene sa zruší `selectedDigit` |
| `s.setTest(testId)`, `s.selectDigit(testId, digit|null)` | `selectDigit` načíta prvých 50 riadkov |
| `s.loadRows(offset)` | stránka riadkov po 50 |
| `s.toggleCompare(id)` | vracia `false`, ak by bol piaty |
| `s.setLang('sk'|'en')`, `s.dismissNotice(id)` | |

| Funkcia | Účel |
|---|---|
| `BF.t(key, params)`, `BF.msg(group, msg)` | preklad; skupiny `verdict`, `verdictNote`, `mad`, `reason`, `warning`, `error`. Chýbajúci kľúč vyhodí chybu v testoch a v appke vráti kľúč |
| `BF.addMessages({sk, en})` | vlastné texty návrhu s predponou `ui.` |
| `BF.applyI18n(root)` | vyplní `data-i18n` a `data-i18n-attr="aria-label:kluc"` |
| `BF.fmt.num(x, decimals)`, `.pct(x, decimals)`, `.int(x)`, `.p(x)` | formát podľa jazyka; `null` je pomlčka |
| `BF.el(tag, attrs, ...children)` | bezpečné vytvorenie DOM, text iba ako textový uzol |
| `BF.chart.mount(container, {kind:'digits', dataset, testId, selectedDigit}, opts)` | vloží SVG |
| `BF.chart.mount(container, {kind:'compare', datasets, testId}, opts)` | porovnávací graf |
| `BF.chart.mount(container, {kind:'explain', shares}, opts)` | graf vysvetlenia |
| `BF.verdictText(dataset)` | `{before: [string], main: string, after: [string]}`: celý záver v poradí podľa MATH.md, časť 7; návrh vety neskladá sám |
| `BF.exports.png(model, opts)`, `.csv(dataset)`, `.compareCsv(datasets, testId)` | stiahne súbor |
| `BF.exports.print(datasets)` | naplní `#bf-report` a zavolá `window.print()` |
| `BF.explain.growth({ratePct, steps})` | `{counts, shares}` prvých číslic postupnosti od 1; predvolene 500 krokov |
| `BF.samples` | `[{id, name:{sk,en}, about:{sk,en}, source, generated}]` |

`opts` grafu: `{width, height, theme, onDigit(digit)}`. `theme = {bg, ink, muted, grid, observed, expected, flag, font, series: [4 farby], bar: 'solid'|'hatch'|'dots', expectedMark: 'line'|'tick'|'step'}`. Návrh môže namiesto `mount` kresliť vlastný graf, ak má tie isté kotvy; export vždy používa `BF.chart` s témou návrhu a systémovým písmom.

Vzorce sa v podrobnostiach zobrazujú ako HTML text zo spoločných prekladov, nie z knižnice.

## 7. Spoločné kotvy `data-testid`

Každý návrh musí mať všetky. Klik na `nav-*` vždy zviditeľní príslušný `view-*`; v lineárnom návrhu k nemu posunie stránku. Kým nie sú dáta, `nav-result` smie byť neaktívny.

| Oblasť | Kotvy |
|---|---|
| Kostra | `app`, `lang-sk`, `lang-en`, `nav-data`, `nav-result`, `nav-compare`, `nav-explain`, `view-data`, `view-result`, `view-compare`, `view-explain`, `status` (aria-live), `notice`, `notice-dismiss` |
| Vstup | `file-input` (`multiple`), `drop-zone`, `paste-input`, `paste-submit`, `sample-<id>` |
| Import | `import-panel`, `import-name`, `import-progress`, `import-sheet`, `import-column`, `import-header`, `import-delimiter`, `import-format`, `import-preview`, `import-count`, `import-warning`, `import-error`, `import-confirm`, `import-cancel` |
| Datasety | `dataset-<n>` (poradie od 1), v ňom `dataset-select`, `dataset-reopen`, `dataset-remove` |
| Záver | `verdict`, `count-total`, `count-used`, `count-excluded`, `excluded-<reason>`, `warning-<code>`, `flags` |
| Testy | `test-first`, `test-second`, `test-first2`; `chart-<test>`, `digits-<test>`, `digit-<test>-<d>` (tlačidlo v tabuľke), `bar-<test>-<d>` (stĺpec grafu) |
| Podrobnosti | `details-toggle` (tlačidlo s `aria-expanded`), `details-panel`, `chi2-<test>`, `df-<test>`, `p-<test>`, `mad-<test>`, `mad-chance-<test>`, `level-<test>`, `verdict-<test>`, `skipped-<test>` |
| Riadky | `rows-panel`, `rows-total`, `rows-item`, `rows-next`, `rows-prev`, `rows-empty`, `rows-close` |
| Porovnanie | `compare-empty`, `compare-test` (select), `compare-toggle-<n>`, `compare-limit`, `compare-size-warning`, `compare-table`, `compare-chart` |
| Export | `export-png`, `export-csv`, `export-report`, `compare-export-csv` |
| Vysvetlenie | `explain-rate` (range), `explain-chart`, `explain-text` |

Pravidlá:
- `import-sheet`, `import-column`, `import-delimiter` a `import-format` sú `<select>`, `import-header` je checkbox. Hodnoty zodpovedajú API. Nepoužiteľné ovládače (hárok pri CSV, oddeľovač pri XLSX) sú skryté.
- `count-*`, `chi2-*`, `df-*`, `p-*`, `mad-*`, `skipped-*` a `rows-total` majú `data-value` s nezaokrúhlenou hodnotou, `verdict`, `verdict-*` a `level-*` majú `data-code`. `digit-*` má `data-count` a pri nápadnej `data-flag`.
- Klik na `test-<x>` zviditeľní `chart-<x>` a `digits-<x>`. Návrh, ktorý ukazuje viac testov naraz, k nim posunie alebo ich zvýrazní.
- Kotvy podmienených stavov (`notice`, `import-warning`, `rows-empty`…) sú v DOM len vtedy, keď stav nastal, alebo sú skryté.
- Kotva je v DOM najviac raz, okrem `notice`, `notice-dismiss`, `rows-item` a prvkov vnútri `dataset-<n>`.
- `file-input` môže byť vizuálne skrytý, ale musí byť ovládateľný klávesnicou.

## 8. Päť návrhov

Spoločné: rozmery dotykových prvkov aspoň 44 px na mobile, fokus viditeľný, očakávané rozdelenie odlíšené tvarom, nielen farbou. Uvedené farby textu majú na svojom pozadí vypočítaný kontrast aspoň 4,5 : 1.

### 1 Rukopis: vedecký článok, ktorý sa napíše z dát
- **Model:** jeden súvislý dokument, číta sa zhora nadol. Vloženie dát je v časti „Dáta“; potom appka doplní Abstrakt (záver), Metódy, Výsledky s číslovanými obrázkami a tabuľkami pre všetky tri testy a Diskusiu. Klik na číslicu otvorí poznámku na okraji s riadkami. Navigácia je obsah článku.
- **Dôvod:** kopíruje stavbu práce SOČ, takže porota sa vyzná hneď a autor vidí, čo kam patrí.
- **Vzhľad:** biely papier `#FFFFFF`, atrament `#1B1F24`, tlmený `#59616B`, pozorované `#1F4E79`, očakávané `#B3341F`. Písmo Source Serif 4. Text v stĺpci okolo 68 znakov, vpravo okraj na poznámky, tabuľky len s vodorovnými linkami. Mobil: poznámka sa otvorí pod obrázkom.

### 2 Laboratórium: prístrojový panel s prepojenými pohľadmi
- **Model:** dashboard bez krokov; graf, tabuľka, testy, vyradené hodnoty a riadky sú vidno naraz. Výber číslice kdekoľvek ju zvýrazní všade; prvá číslica 4 zvýrazní aj 40–49 v teste prvých dvoch. Šípky presúvajú výber medzi číslicami.
- **Dôvod:** najrýchlejšie skúmanie súvislostí pre toho, kto s dátami pracuje opakovane.
- **Vzhľad:** panely `#161F25` na `#0E1418`, text `#E3ECEF`, tlmený `#93A6AE`, pozorované `#F2B441`, očakávané `#7FD1C0`, nápadné `#FF7A66`. IBM Plex Sans, čísla IBM Plex Mono. Mriežka 12 stĺpcov, bez žiary a skla. Mobil: záver, graf, riadky, zvyšok pod sebou.

### 3 Výprava: sprievodca s vlastným odhadom
- **Model:** jedna otázka na obrazovku, Späť/Ďalej a mapa zastávok: Ako to funguje, Dáta, Čo vyšlo, Nápadné číslice, Porovnanie, Odniesť si. V prvej zastávke používateľ najprv nakreslí vlastný odhad stĺpcov a potom odkryje zákon; odhad sa dá preskočiť. Zastávky sa dajú otvoriť aj priamo z mapy.
- **Dôvod:** laik nemusí nič vedieť vopred a vlastný omyl si zapamätá; vhodné na živú ukážku pred porotou.
- **Vzhľad:** štvorčekový zošit: pozadie `#F7FBFF` s linkami `#DCEBFA`, text `#23305A`, tlmený `#55608A`, pozorované `#2F6FDE`, očakávané `#C2410C`. Nadpisy Baloo 2, text Nunito. Veľké grafy s výplňou ako pastelka, žiadne body ani odznaky. Mobil: jedna zastávka na obrazovku, navigácia dole.

### 4 Spis: od stopy ku konkrétnym záznamom
- **Model:** každý dataset je spis so záložkami Zhrnutie, Stopy, Záznamy, Protokol. Hlavnou cestou sú Stopy: číslice zoradené od najväčšej odchýlky, každá ako kartička. Kartičku používateľ otvorí a dostane konkrétne riadky v Záznamoch. Protokol má testy, metodiku a tlač. Porovnanie položí spisy vedľa seba.
- **Dôvod:** vedie od otázky „čo je tu divné“ ku konkrétnym riadkom, čo je skutočné použitie zákona pri kontrole účtov.
- **Vzhľad:** obal `#E4CFA0`, papier `#FAF6EA`, atrament `#2A2620`, tlmený `#625B4E` (len na papieri), pozorované `#234057`, pečiatka a nápadné `#A3201A`. Nadpisy Oswald, údaje Courier Prime. Pečiatka obsahuje len záver z MATH.md, nikdy „vinný“, „podvod“ či „podozrivé“; pri nej stojí veta, že odchýlka nie je dôkaz. Mobil: záložky ako vodorovný pás.

### 5 Porovnávač: pracovná tabuľa mnohých súborov
- **Model:** domovom je tabuľka, riadok = súbor, stĺpce = n, záver, MAD, chí-kvadrát, malý graf, vyradené. Triedi sa klikom na hlavičku. Súbory sa dajú pustiť kamkoľvek na stránku. Riadok otvorí bočný panel s detailom; zaškrtnuté riadky sa hneď porovnávajú nad tabuľkou.
- **Dôvod:** zodpovedá otázke práce „kde to vyjde a kde nie“; ostatné návrhy začínajú jedným súborom, tento súborom všetkých.
- **Vzhľad:** `#F6F7F8`, text `#15181C`, tlmený a očakávané `#5B636E`, pozorované a akcie `#0B6B4F`, nápadné `#B42318`. Systémové písmo, čísla s rovnakou šírkou, takmer bez dekorácie. Mobil: riadky ako karty, detail na celú obrazovku.

## 9. Bezpečnosť a súkromie

- CSP v každom hotovom HTML; hashe počíta build:
  `default-src 'none'; script-src <sha256…>; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; worker-src blob:; base-uri 'none'; form-action 'none'`. Sieť je tým zakázaná a vložený skript sa nespustí. Žiadne `onclick` v HTML.
- V `src/navrhy` sú zakázané `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` a `eval`; stráži to unit test. SVG jadro skladá cez DOM alebo s escapovaním.
- Mená sťahovaných súborov sa čistia od `\ / : * ? " < > |` a riadiacich znakov, najviac 60 znakov.
- `localStorage` drží iba jazyk (`benford.lang`) a každý prístup je v `try/catch`.

## 10. Ukážkové dáta

Jediné miesto je `data/ukazky/`. `ukazky.json` je pole v poradí zobrazenia:

```json
{"id": "obyvatelstvo", "file": "obyvatelstvo.csv", "sheet": null, "column": "population",
 "name": {"sk": "…", "en": "…"}, "about": {"sk": "…", "en": "…"},
 "source": "…", "generated": false}
```

`sheet` a `column` sú názvy; `file` je CSV alebo XLSX, takže autorov Excel sa použije priamo. Build overí, že súbor existuje, a vloží ho ako base64; existenciu hárka a stĺpca overí `npm test`. Ukážka ide tým istým čítaním ako nahratý súbor.

Prvá sada sa preberá z `tests/reference/datasets/`; obsah, zdroje a výsledky opisuje MATH.md, časť 10.

| `id` | Čo ukazuje | `generated` |
|---|---|---|
| `obyvatelstvo` | obyvateľstvo 217 krajín a území, 2023; skutočné dáta, zdroj World Bank, CC BY 4.0 sa uvádza v appke | `false` |
| `mocniny` | mocniny 2: takmer presná zhoda | `true` |
| `platby` | simulované sumy: zhoda | `true` |
| `faktury` | simulované sumy s nahromadením pod 500: nápadné dvojice 47, 48, 49 a ich riadky | `true` |
| `nahodne` | náhodné čísla 1–9999: výrazná odchýlka | `true` |
| `vysky` | simulované výšky v cm: nevhodné dáta | `true` |

### Výmena za autorov Excel
1. Súbor `.xlsx` uložiť do `data/ukazky/` a staré súbory, ktoré už netreba, zmazať.
2. V `ukazky.json` pre každý stĺpec, ktorý má byť ukážkou, pridať záznam s názvom hárka a stĺpca, popisom v SK a EN, zdrojom a pravdivým `generated`. Viac záznamov môže používať ten istý súbor, build ho vloží raz.
3. Pregenerovať referenčné hodnoty: matematik pridá nové stĺpce do `tests/reference/`, spustí `generate.py` a `crosscheck.mjs` a upraví MATH.md, časť 10. Hodnoty nesmú vzniknúť skopírovaním výstupu appky.
4. `npm run build`, `npm test`, `npm run test:e2e`.

Testy výpočtov čítajú `tests/reference/`, nie `data/ukazky/`. Ukážky sa s referenciou porovnávajú podľa `id`; ukážka bez referencie test zhodí, takže krok 3 sa nedá vynechať omylom. Dáta v repozitári a v HTML vidí každý, kto ich dostane, preto do ukážok nepatria osobné ani dôverné údaje.

## 11. Predpoklady

- P-1 Návrhy sa volajú a líšia podľa časti 8; používateľ dal námety, nie presné zadanie.
- P-2 Dáta sa po zatvorení stránky neukladajú.
- P-3 Jeden dataset je jeden stĺpec; viac stĺpcov naraz sa nespája.
- P-4 Skryté hárky sa ponúkajú s označením, skryté a odfiltrované riadky sa započítajú.
- P-5 Limit súboru 50 MB, riadky po 50, najviac 4 rady v grafe a čas 5 s sú naše voľby.
- P-6 Hlavný záver sa opiera o prvú číslicu; druhá a prvé dve ho dopĺňajú.
- P-7 PDF vznikne cez tlač prehliadača.
- P-8 Vložené fonty pridajú približne 80 kB na rodinu (dva rezy, latin a latin-ext, pred base64).
- P-9 Do dodania autorovho Excelu stačí jedna skutočná ukážka; ostatné sú otvorene označené ako vygenerované.
- P-10 Hranica MAD 0,012 pre druhú číslicu je podľa MATH.md, časť 4.2, sporná; je to jedna konštanta a hlavný záver neovplyvní.
