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
1. Krátke vysvetlenie zákona na začiatku. Vstup: CSV, TXT, XLSX/XLSM, vloženie textu, ukážkové dáta; výber hárka a stĺpca.
2. Prvá číslica, druhá číslica, prvé dve číslice; chí-kvadrát, MAD, z-skóre číslic.
3. Krátky záver bežnou rečou a graf prvej číslice. Všetko ostatné (ďalšie testy, hodnoty, vzorce, upozornenia, vyradené hodnoty) pod jedným tlačidlom.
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
| Fonty OFL vložené ako `data:` woff2 | rovnaký vzhľad na každom počítači; za behu sa nič nesťahuje. Celé znenie licencií z `fonts/` vkladá build do HTML ako komentár (OFL 1.1, bod 2), písmo bez licencie build zastaví |
| `node:test`, Playwright | jadro bez závislostí; Playwright je globálne v prostredí |

Overené spikom v Chromiu na `file://`: Worker z Blobu, `deflate-raw`, dekódovanie windows-1250, SVG do PNG a CSP z časti 9. Podľa MDN a web.dev treba približne Chrome/Edge 103, Firefox 113, Safari 16.4. V prostredí je len Chromium, Firefox a Safari sa automaticky netestujú.

### Štruktúra

```
index.html                    rozcestník (ručne písaný, samostatný; náhľady a hash doplní tools/nahlady.cjs)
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
- **AK-2** Bez dát vidí, čo je Benfordov zákon (AK-38), možnosť vybrať súbor a skúsiť ukážku; vkladanie čísel otvorí tlačidlo „Vložiť čísla ručne“. Nevidí prázdne grafy, nuly ani `NaN`.
- **AK-3** Prvé otvorenie je po slovensky. Klik na SK/EN hore prepne všetky texty, popisy grafov a formát čísel bez straty dát, výberu a rozpracovaného importu. Zmení sa aj `<html lang>`.
- **AK-4** Voľba jazyka sa po obnovení zachová, ak prehliadač dovolí `localStorage`. Ak nie, appka funguje ďalej po slovensky.

### Vstup
- **AK-5** Po výbere alebo pretiahnutí súboru CSV, TXT či XLSX sa zobrazí import: názov, stĺpec, veta s počtom a prvými číslami, Vyhodnotiť a Zrušiť. Hárok (ak ich je viac), oddeľovač, desatinný znak, prepínač hlavičky a ukážka prvých riadkov sú pod `import-more`; tá časť sa otvorí sama pri varovaní, chybe alebo viacerých hárkoch, inak je zatvorená. Varovanie a chyba sú vidno vždy. Predvybraný je prvý viditeľný hárok a stĺpec s najviac číslami, ktorý nevyzerá ako poradové čísla alebo letopočty (časť 6). Po potvrdení sa bez ďalšieho kliknutia zobrazí záver.
- **AK-6** Pri viacerých súboroch naraz sa importy ponúknu postupne s poradím („1 z 3“). Zrušenie jedného neovplyvní ostatné. Chybný súbor sa ohlási podľa názvu a ostatné pokračujú.
- **AK-7** Text vložený zo schránky, aj stĺpce skopírované z Excelu oddelené tabulátorom, prejde tým istým importom. Prázdne pole ukáže výzvu, nie chybu výpočtu. Dvojklik pridá text raz.
- **AK-8** CSV s oddeľovačom `;`, `,`, tabulátorom alebo `|`, s úvodzovkami aj zalomením v bunke sa správne rozdelí. Oddeľovač sa dá v importe zmeniť a ukážka sa obnoví.
- **AK-9** Názvy stĺpcov s diakritikou sú správne z UTF-8 s BOM aj bez neho, UTF-16 s BOM a windows-1250.
- **AK-10** `1 234,56`, `1.234,56` a `1,234.56` sa prečítajú podľa rozpoznaného formátu. Pri nejednoznačnom stĺpci (napr. samé `1,234`) appka upozorní, výpočet však neblokuje. Používateľ môže prepnúť desatinnú čiarku/bodku a ukážka sa zmení.
- **AK-11** Z XLSX sa správne načítajú zdieľané aj vložené texty, formátované čísla (mena, percentá), uložené výsledky vzorcov a viac hárkov. Dátumy, logické hodnoty a chyby sa vyradia s dôvodom. Vzorec bez uloženého výsledku sa vyradí a appka poradí súbor otvoriť a uložiť v Exceli.
- **AK-12** Prázdny súbor, `.xls`, súbor s heslom, nepodporovaný typ, poškodený XLSX a súbor nad limit (50 MB) dajú každý vlastnú zrozumiteľnú hlášku s radou. Predtým načítané dáta zostanú.
- **AK-13** Stĺpec bez použiteľných čísel sa nedá potvrdiť a appka povie prečo; používateľ môže zvoliť iný.
- **AK-14** Z už načítaného súboru sa dá pridať ďalší stĺpec alebo hárok bez nového výberu súboru.
- **AK-15** CSV so 100 000 riadkami sa od potvrdenia vyhodnotí do 5 s v testovacom prostredí. Počas práce je viditeľný stav a hlavné vlákno nestojí naraz viac než 200 ms.

### Výsledok
- **AK-16** Hore je krátky záver a jedna obyčajná veta, pri nich veta o jednotke, počet použitých čísel a stála veta, že odchýlka nie je dôkaz podvodu a zhoda nie je dôkaz pravosti. Úplný záver podľa MATH.md, časť 7, je v podrobnostiach; pri pravdepodobne nevhodných dátach v ňom stojí upozornenie pred záverom.
- **AK-17** V podrobnostiach používateľ prepne prvú číslicu, druhú číslicu a prvé dve číslice. Pri každej vidí graf pozorovaných a očakávaných podielov (graf prvej číslice je v základnom pohľade) a tabuľku: číslica, počet, pozorované %, očakávané %, rozdiel.
- **AK-18** Podrobnosti sú zatvorené po načítaní aj po každom novom vyhodnotení, vo všetkých návrhoch a šírkach. Po otvorení ukážu vzorce, chí-kvadrát, stupne voľnosti, kritickú hodnotu, p-hodnotu, MAD s pásmom a zdrojom hraníc, MAD čakané len náhodou, záver testu, počet preskočených krátkych čísel a obmedzenia.
- **AK-19** Hodnoty sa zhodujú s referenciami v MATH.md v ich toleranciách a pre tie isté dáta sú vo všetkých piatich návrhoch totožné.
- **AK-20** Vidí počet všetkých, použitých a vyradených hodnôt a vyradené rozdelené podľa dôvodu s príkladmi a číslami riadkov. Použité + vyradené = všetky.
- **AK-21** Pri málo hodnotách, úzkom rozsahu a ďalších situáciách z MATH.md sa pri závere zobrazí najviac jedno, najdôležitejšie upozornenie v bežnej reči (`BF.view.mainWarning`). Všetky s dôvodom sú v podrobnostiach. Výpočet neblokujú.
- **AK-22** Nápadné číslice (pravidlo v MATH.md) sú označené textom alebo tvarom, nielen farbou, a je pri nich smer (viac/menej, než sa čaká). Ak žiadne nie sú alebo je na ne málo dát, appka to povie. V rozhraní sa volajú „nápadné číslice“, nikdy „podozrivé“.
- **AK-23** Klik na číslicu v grafe alebo tabuľke ukáže riadky z dát, ktoré ju majú: číslo riadka v súbore, pôvodnú hodnotu a ostatné bunky riadka (najviac 8 stĺpcov, napr. názov krajiny), po 50. Celkový počet sa rovná počtu v tabuľke. Číslica s nulou výskytov ukáže prázdny stav.

### Porovnanie
- **AK-24** Pri dvoch a viac súboroch vidí tabuľku súbor, počet čísel, záver a spoločný graf prvej číslice. Pod „Podrobné porovnanie“ sú voľba testu, tabuľka so všetkými hodnotami (n, MAD, MAD čakané náhodou, pásmo, chí-kvadrát, p, záver), upozornenie na veľmi rozdielne n podľa MATH.md, časť 9, a CSV. Vyberá, ktoré súbory porovná; graf zobrazí najviac 4 naraz a pri ďalšom to povie. Rady sa líšia aj čiarou alebo značkou.
- **AK-25** Pri menej než dvoch súboroch porovnanie vysvetlí, čo treba pridať.
- **AK-26** Súbor sa dá odstrániť. Po odstránení posledného sa vráti prázdny stav. Rovnaké názvy sa rozlíšia poradím. Dvojklik odstráni jeden súbor. Pred zatvorením alebo obnovením stránky sa prehliadač spýta, ak by sa stratili vlastné dáta alebo rozpracovaný import; pri samotných ukážkach nie.

### Export
- **AK-27** PNG obsahuje graf, ktorý je na obrazovke: so zatvorenými podrobnosťami prvú číslicu, s otvorenými zvolený test. Má názov dát, typ testu, legendu a n, šírka aspoň 1600 px.
- **AK-28** CSV sa otvorí v Exceli so správnou diakritikou a stĺpcami: v SK `;` a desatinná čiarka, v EN `,` a bodka. Text začínajúci `=`, `+`, `-`, `@`, tabulátorom alebo CR sa nespustí ako vzorec.
- **AK-29** Tlač správy obsahuje názov dát, dátum, záver, upozornenia, všetky tri testy s grafmi a tabuľkami, vyradené hodnoty a metodiku. Neobsahuje ovládacie prvky a grafy ani riadky tabuliek sa na A4 nerozrežú. Ak je zvolený dataset, vytlačí tú istú správu aj tlač z ponuky prehliadača (Ctrl+P), aj so zatvorenými podrobnosťami.

### Vysvetlenie, ukážky, bezpečnosť, prístupnosť
- **AK-30** Vysvetlenie je dostupné aj bez dát. Používateľ mení posuvníkom tempo rastu a hneď vidí, ako sa menia podiely prvých číslic voči zákonu. Jedna veta povie výsledok, dva krátke zoznamy príkladov, kedy zákon zvyčajne sedí a kedy nie. Prečo je jednotka najčastejšia, hovorí úvodná karta.
- **AK-31** Klik na ukážku ju hneď vyhodnotí. Pri každej je názov, označenie „skutočné dáta“ alebo „vygenerované dáta“ a riadok s najviac 8 slovami. Celý opis, zdroj a licencia všetkých sú pod jedným tlačidlom „O ukážkach“.
- **AK-32** Po výmene súboru v `data/ukazky/` a záznamu v `ukazky.json` podľa `docs/UKAZKY.md` a po jednom builde sú nové ukážky vo všetkých návrhoch bez zmeny kódu.
- **AK-33** Názov súboru, hlavička či bunka s textom `<img src=x onerror=...>` sa zobrazí ako text a nič sa nespustí, a to ani v správe a grafe.
- **AK-34** Všetko sa dá ovládať klávesnicou s viditeľným fokusom; stav a chyby oznámi čítačka; graf má textovú náhradu v tabuľke; bežný text má kontrast aspoň 4,5 : 1. `prefers-reduced-motion` vypne animácie.
- **AK-35** Pri 375 px a 1280 px nie je vodorovný posun stránky (široké tabuľky sa posúvajú vo vlastnom ráme) a všetky funkcie sú dostupné.
- **AK-36** `index.html` jednou vetou povie, čo je Benfordov zákon, predstaví päť návrhov, každý jednou vetou a náhľadom, a po kliknutí ich otvorí. Má prepínač SK/EN.
- **AK-37** Každý návrh má model interakcie opísaný v časti 8, nielen iné farby.

### Jednoduchosť
Merané pri 1280 × 800 a 375 px, po slovensky aj anglicky. Slovo je časť viditeľného textu s aspoň jedným písmenom.

- **AK-38** Úvodná karta je viditeľná bez kliknutia a vysvetlí zákon na príklade, s obrázkom deviatich stĺpcov. Na počítači je celá v prvej obrazovke, na mobile aspoň jej nadpis a veta o 30 číslach zo 100. `view-data` bez dát má najviac 230 viditeľných slov.
- **AK-39** Výsledok pred otvorením podrobností má najviac 110 viditeľných slov, bez vzorcov, druhej číslice a odborných výrazov (χ², MAD, p-hodnota, pozorované, hypotéza, signifikantný; v nadpisoch ani rozdelenie). Záver je v zábere, na 1280 × 800 aj celý graf prvej číslice.
- **AK-43** Len Výprava: odborné pojmy v podrobnostiach a v podrobnom porovnaní sú tlačidlá `.term` s `data-term`. Vysvetlivku `term-tip` ukáže myš, fokus z klávesnice aj ťuknutie, zavrie ju Escape alebo odchod. To isté znenie má pojem v `aria-describedby`.
- **AK-40** Jeden klik na `details-toggle` ukáže všetko z podrobností; druhý a tretí test smú čakať na jeden ďalší klik.
- **AK-41** Od prázdnej stránky k výsledku vlastného súboru vedú dva kliky: výber súboru a Vyhodnotiť.
- **AK-42** Ani základ porovnania a vysvetlenie nemajú odborné výrazy.

## 5. Dátový model

`TestId = 'first' | 'second' | 'first2'`. Podiely sú v intervale 0–1, nezaokrúhlené. `Msg = {code: string, params: object}`; text k nemu dá `BF.msg(group, msg)`.

```js
Source = {
  id, name, kind,            // 'csv'|'txt'|'xlsx'|'paste'; určuje ho obsah súboru, nie prípona
  encoding,                  // 'utf-8'|'utf-16le'|'utf-16be'|'windows-1250'|null (xlsx, paste)
  delimiter,                 // ';'|','|'\t'|'|'|'space'|'none'|null (xlsx)
  sheets: [{name, hidden}],  // CSV/TXT/paste: jeden hárok s name ''
  selection: {sheet, column, header, delimiter, numberFormat},   // indexy od 0; column null = hárok je prázdny
  columns: [{index, letter, label, numericCount, nonEmptyCount}],
                             // len neprázdne stĺpce hárka, preto index nie je poradie v poli; bez hlavičky je label ''
  preview: [{row, cells: [Cell], value, reason}],
                             // prvých najviac 8 neprázdnych riadkov vrátane hlavičky; cells[i] patrí k columns[i]
                             // value: číslo prečítané z vybraného stĺpca (Number) alebo null; reason: dôvod vyradenia alebo null
  numberFormat: {used, ambiguous},       // used: 'comma'|'dot'; ambiguous zostáva true aj po voľbe používateľa
  counts: {total, used, excluded},       // pre vybraný stĺpec
  transposed,                            // jeden riadok čísel zmenený na stĺpec
  warnings: [Msg],
  error: Msg | null                      // napr. no_numbers; blokuje potvrdenie
}

Dataset = {
  id, sourceId, sampleId,    // sampleId alebo null
  name,                      // jedinečný: „a.csv“, „a.csv (2)“; pri ukážke a vložených číslach sa mení s jazykom
  sheetName,                 // '' mimo XLSX
  columnLabel, columnLetter, // columnLabel je '' bez hlavičky; potom BF.t('import.columnUntitled', {letter: columnLetter})
  counts: {total, used, excluded},
  excluded: [{reason, count, examples: [{row, raw}]}],   // najviac 5 príkladov
  columns: [string],               // prvých najviac 8 ostatných neprázdnych stĺpcov (bez vybraného): názov, inak písmeno
  summary: {min, max, orders, spread90},  // z |x|; orders = log10(max/min); min/max mimo rozsahu double je null
  warnings: [Msg],                 // v poradí zoznamu nižšie; low_expected má params {tests: [TestId]}, ostatné {}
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

`counts.used` datasetu je vždy aspoň 1, takže test `first` má v appke vždy `n > 0`; `second` a `first2` môžu mať `n = 0`.

**Bunky na zobrazenie** (`preview[].cells`, `rows.items[].raw` a `.cells`) sú `string | number`. `number` je len číselná bunka XLSX: v súbore nemá žiadny zápis, preto sa ukáže podľa jazyka appky (`36,3` alebo `36.3`). Text z CSV, TXT a schránky je `string` a ukáže sa presne tak, ako je v súbore. Oboje vypíše `BF.fmt.cell(bunka)`; návrh nesmie bunku vložiť do stránky priamo ani ju sám prevádzať. `examples[].raw` je vždy `string`.

Texty dlhšie než 1000 znakov sú skrátené a končia „…“. Číslice sa vždy počítajú z celého textu. Dátum je v ISO tvare.

**Kódy** (uzavreté zoznamy; ak MATH.md potrebuje ďalší, doplní sa sem aj do prekladov):

- `verdict.code` aj `TestResult.verdict`: `too_few`, `consistent`, `small_deviation`, `inconclusive`, `deviation`. Záver datasetu je záver testu `first`. `conflict: true` znamená, že MAD a chí-kvadrát ukazujú opačným smerom; z kódu záveru sa odvodiť nedá. `unsuitable` a `alsoIn` (testy s lokálnou odchýlkou) pridávajú vety, kód nemenia. Pravidlá: MATH.md, časť 7.
- `mad.level`: `close`, `acceptable`, `marginal`, `nonconforming`.
- `excluded.reason`: `empty`, `text`, `zero`, `date`, `format_conflict`, `boolean`, `error`, `formula_no_value`.
- `warnings` datasetu: `narrow_range`, `sequential`, `same_length`, `years`, `leading_zeros`, `duplicates`, `price_endings`, `mixed_signs`, `small_sample`, `low_expected`, `many_excluded`. Podmienky: MATH.md, časť 8.
- `warnings` zdroja: `ambiguous_number_format`, `formulas_without_values`.
- `error`: `empty_file`, `empty_paste`, `xls_unsupported`, `password_protected`, `type_unsupported`, `xlsx_corrupt`, `file_too_large`, `sheet_too_large`, `no_numbers`, `no_numbers_sheet`, `no_numbers_file` (bez čísel je stĺpec, hárok, celý súbor), `read_failed`, `browser_unsupported` (chýba `DecompressionStream`, týka sa len XLSX), `internal`.

**Počítanie riadkov.** `total` sú bunky zvoleného stĺpca od prvého riadka po hlavičke (alebo od prvého riadka) po posledný neprázdny riadok hárka. `row` je poradie v pôvodnom súbore od 1 vrátane hlavičky; pri bunke s viacerými riadkami textu ide o poradie záznamu. Pri `transposed` je to poradie hodnoty vrátane prípadného názvu na začiatku.

## 6. Verejné API jadra

Súbory v `src/core` rozširujú `globalThis.BF`. V Node sa načítajú cez `require`. Návrhy používajú **len** API z tejto časti; čo je v kóde navyše, je vnútorné alebo pre testy. Poradie súborov drží `src/core/files.json`: `worker` (čisté výpočty, bez DOM) a `ui`.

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
| | `BF.stats.verdict(testId, n, mad, p)` | `{code, conflict}` podľa MATH.md, časť 7 |
| | `BF.stats.TESTS[testId]` | zmrazené konštanty: `labels` (číslice v poradí), `expected`, `minN`, `recommendedN`, `critical`, `madLimits` |
| `table.js` | `BF.table.decode(Uint8Array)` | `{text, encoding}` |
| | `BF.table.parse(text, delimiter='auto')` | `{rows: Cell[][], delimiter, transposed}`; prijme aj oddeľovač, ktorý predtým vrátil. Prázdny text dá `rows: []` |
| | `BF.table.detectHeader(rows)` | boolean |
| | `BF.table.headerRow(rows)` | index riadka hlavičky (alebo riadka, ktorý ňou bude po ručnom zapnutí), `-1` pri prázdnej tabuľke |
| `xlsx.js` | `await BF.xlsx.open(Uint8Array)` | `{sheets:[{name, hidden}], readSheet(index): Promise<Cell[][]>}`; chyba je `BF.Err` |
| `analyze.js` | `BF.analyze(cells, {firstRow, numberFormat, delimiter})` | `counts`, `excluded`, `summary`, `warnings`, `tests`, `verdict` z `Dataset` a vnútorný `index` pre výpis riadkov |
| `engine.js` | `BF.createEngine()` | `open`, `select`, `commit`, `rows`, `release`; ten istý objekt vo Workeri aj mimo neho |
| `worker.js` | – | spojí engine so správami Workera; mimo Workera nerobí nič |

Návrh z worker časti priamo potrebuje nanajvýš `BF.stats.TESTS` a `BF.stats.expected`. So súbormi pracuje len cez reláciu; engine je opísaný v hlavičke `engine.js`.

```js
Cell = {t: 's'|'n'|'d'|'b'|'e'|'f'|'', v: string}
// text | číslo | dátum | logická | chyba | vzorec bez hodnoty | prázdna
// row = index riadka v rows + 1; prázdny riadok je v rows ako []
BF.Err = class extends Error { code; params }
```

`Cell.v` je vždy reťazec:

| `t` | `v` |
|---|---|
| `s` | text bunky; v CSV, TXT a vloženom texte je každá neprázdna bunka `s`, aj číslo |
| `n` | číslo s desatinnou bodkou na 15 platných číslic, napr. `36.3`; číta sa cez `BF.numbers.fromDouble(Number(v))` |
| `d` | dátum v ISO tvare: `2024-01-01`, `2024-01-01 12:00:00` alebo len čas `06:00:00` |
| `b` | `TRUE` alebo `FALSE` |
| `e` | kód chyby, napr. `#DIV/0!` |
| `f` | `=` a text vzorca; pri zdieľanom vzorci môže byť len `=` |
| prázdne | `''`; všetky prázdne bunky sú jeden zmrazený objekt, preto sa bunky nesmú meniť |

Riadky majú rôznu dĺžku; chýbajúca bunka na konci riadka je prázdna.

**Ktorý čítač sa použije.** Súbor so začiatkom `50 4B 03 04`, `50 4B 05 06` (ZIP) alebo `D0 CF 11 E0` ide do čítača XLSX, všetko ostatné je text; CSV tak môže začínať aj písmenami `PK`. Text so znakom NUL na začiatku, PDF, RTF, HTML a XML je `type_unsupported`. Súbor s príponou `.csv` je `csv`, iný textový `txt`. Súbor bez obsahu alebo len s medzerami je `empty_file`, vložený text `empty_paste`.

**Pravidlá textových tabuliek**
- Kódovanie: BOM, potom striktné UTF-8, inak windows-1250.
- Oddeľovač: tabulátor, `;`, `|`, `,` v tomto poradí, ak dá stabilný počet stĺpcov aspoň 2 v ≥ 90 % z prvých 50 neprázdnych riadkov; znaky v úvodzovkách sa nerátajú.
- Pod 90 % stačí tabuľka s nadpisom, poznámkami alebo odlišným riadkom: rovnaký počet stĺpcov majú aspoň dva riadky a aspoň polovica vzorky, aspoň polovica z nich obsahuje číselnú bunku a medzi prvým a posledným z nich je najviac jeden odlišný riadok alebo 10 %. Čiarka medzi číslicami v texte (`cena 12,5 EUR`) tabuľku netvorí.
- Čiarka nie je oddeľovač, ak je každý riadok, ktorý ju obsahuje, jedno číslo s desatinnou čiarkou (`12,5`) alebo bodkou (`1,234.56`), prípadne čísla oddelené medzerami (`12,5 13,7`). Riadky bez čiarky (hlavička `Suma`, `n/a`) a pri takých číslach ani text s medzerou za čiarkou (`Výdavky, EUR`) sa neposudzujú; `100,200,300` sú tri stĺpce.
- Ak sa v riadku strieda čiarka s medzerou a čiarka medzi číslicami (`1,5, 2,5, 3,5`), oddeľuje čiarka s medzerou a čiarka medzi číslicami je desatinná. Platí, len ak je každý kus s čiarkou vnútri jedno číslo; `1, 2, 3`, `1,2,3` a `Košice, SR,5,12` sa delia každou čiarkou. `delimiter` je v oboch prípadoch `,`.
- Bez oddeľovača je riadok jedna bunka (`none`). Delenie medzerami (`space`) sa určuje pre celý súbor z prvých 50 neprázdnych riadkov: riadky od prvého číselného po posledný tvoria aspoň polovicu vzorky, nečíselný je medzi nimi najviac jeden alebo 10 % a riadkov, ktoré sa dajú čítať iba ako viac čísel (`12 34`), je aspoň jeden a nie menej než tých, čo môžu byť jedno číslo s medzerou ako oddeľovačom tisícov (`1 234`). Potom sa delia všetky riadky vrátane hlavičky. Pevná medzera nedelí.
- Úvodzovka bez páru alebo taká, za ktorej párom nenasleduje koniec bunky, je obyčajný znak.
- Strop je 5 000 000 buniek kontrolovaný počas čítania, prázdny riadok sa ráta ako jedna: `sheet_too_large`.
- Jediný neprázdny riadok s aspoň 3 číselnými bunkami sa zmení na stĺpec (`transposed`). Jediný riadok čísel oddelených medzerou sa delí vždy.
- Riadok hlavičky (`headerRow`) je prvý neprázdny riadok; ak má tabuľka viac stĺpcov, preskočia sa pred ním riadky bez čísel (okrem rokov), ktoré sú užšie než najčastejšia šírka riadka, a širší riadok, ak je hneď pod ním hlavička s touto šírkou. Ak by potom hlavička nevyšla, použije sa posledný preskočený riadok, ak ňou môže byť. Platí aj pre XLSX. Riadky nad hlavičkou sa nerátajú do `total`.
- Hlavička: tento riadok má aspoň jednu textovú bunku, z čísel najviac celé roky 1800 až 2100 a pod ním sú čísla. Ak v ňom roky sú, v každom stĺpci pod nimi musí byť rokov menej než polovica neprázdnych buniek: `Krajina;2022;2023` je hlavička, `Slovensko;2022;5400` nad ďalšími riadkami s rokmi nie.

**Predvolený stĺpec.** Stĺpec s najviac číslami, pri zhode prvý. Stĺpce, ktoré spĺňajú podmienku `sequential` alebo `years` (MATH.md, časť 8, tu už od 3 čísel), sa preskočia, ak má iný stĺpec aspoň polovicu čísel najplnšieho a aspoň 3 čísla. Ak sú také všetky, zostáva najplnší.

**Pravidlá XLSX**
- Formát sa určuje podľa obsahu, nie prípony. ZIP musí mať `xl/workbook.xml` (alebo `workbook2.xml` a podobne); bez neho ide o `.docx`, `.ods`, `.xlsb` či iný archív: `type_unsupported`. Podpis `D0 CF 11 E0` je šifrovaný súbor (`password_protected`, má prúd `EncryptedPackage`) alebo `.xls` (`xls_unsupported`).
- ZIP sa číta cez centrálny adresár, metódy 0 a 8. Zip64, iné metódy, nesediaca veľkosť alebo kontrolný súčet a neplatné XML sú `xlsx_corrupt`, položka šifrovaná v ZIP je `password_protected`.
- `sheet_too_large`: rozbalená položka nad 300 MB, hárok nad 5 000 000 buniek (aj prázdne miesta pred poslednou vyplnenou bunkou riadka) alebo nad 5 000 000 zdieľaných textov, zošit nad 1000 hárkov. Kontroluje sa počas čítania.
- Hárky s grafom sa v zozname vynechajú; zošit len s nimi je `no_numbers_file`.
- Vo Workeri ani v Node nie je `DOMParser`, preto vlastný jednoduchý prechod XML: entity, CDATA, predpona menného priestoru, formátovaný text z viacerých `<r>`, vynechané `<rPh>`, `inlineStr`, `t="str"`, chýbajúce atribúty `r`. Cesty hárkov cez `workbook.xml.rels`.
- Dátum je bunka typu `d` alebo číselná bunka, ktorej štýl má dátumový `numFmt`: vstavaný (14–22, 27–36, 45–47, 50–58, 71–81) alebo vlastný so značkou `y`, `m`, `d`, `h` či `s`. Text v úvodzovkách, znak po `\`, `_`, `*` a obsah hranatých zátvoriek sa nerátajú, okrem uplynutého času `[h]`, `[mm]`, `[ss]`. Zohľadňuje sa aj systém dátumov 1904.
- Číslo sa pred prevzatím číslic zaokrúhli na 15 platných číslic, čo je presnosť Excelu; `2.9999999999999996` je teda 3. Formát zobrazenia hodnotu nemení.
- Hárky sa čítajú až pri výbere.

### UI časť

```js
const s = BF.createSession({onChange(state) {}});   // DOM sa nedotýka
s.state = {
  lang, busy: null | {phase: 'reading'|'parsing'|'analyzing', name},
  pending: [Source],        // import sa robí pre pending[0]
  pendingTotal, pendingIndex,           // pre text „1 z 3“; bez importu 0 a 0
  datasets: [Dataset], activeId, testId,
  selectedDigit: null | {testId, digit},
  rows: null | {datasetId, testId, digit, total, offset, items: [{row, raw, cells}]},
  compareIds,               // najviac 4; nové datasety sa pridávajú, kým je miesto
  notices: [{id, code, params}],        // chyby na zobrazenie: BF.msg('error', notice)
  removed: {id, name} | null            // naposledy odstránený dataset, ktorý sa ešte dá vrátiť
}
```

- **Stav** je len na čítanie. Pri každej zmene vznikne nový zmrazený objekt a zavolá sa `onChange`; časti, ktoré sa nezmenili, zostávajú tým istým objektom, takže `===` stačí na zistenie, čo treba prekresliť. Pri vytvorení relácie sa `onChange` nevolá, prvé vykreslenie urobí návrh sám.
- **Metódy** vracajú Promise splnený po ustálení stavu. Očakávané chyby ho neodmietajú, ale pridajú `notices`; tá istá chyba toho istého súboru sa v zozname neopakuje. Odmietnu ho iba nezmyselné argumenty (`TypeError`), napríklad neznámy test. Nečakaná chyba je `internal` a jej stopa ide do konzoly.
- **Poradie.** Operácie sa vykonávajú v poradí volania. Výnimkou sú `setTest`, `toggleCompare`, `setLang` a `dismissNotice`: zmenia stav hneď, ešte pred návratom, aj keď sa práve číta súbor.
- **Import.** `updatePending`, `confirmPending` a `cancelPending` sa vzťahujú na zdroj, ktorý bol na rade pri volaní. Ak ho medzitým vystriedal iný (dvojklik), neurobia nič. `confirmPending` neurobí nič ani vtedy, keď má zdroj `error`. Zmenu desatinného znaku používateľ uvidí v `preview[].value` (text `import.value`), `cells` sú vždy pôvodný zápis.
- **Kým sa načítavajú riadky**, je `selectedDigit` nastavené a `rows` je `null`; `busy` sa pri tom nemení.
- `pendingTotal` je počet súborov dávky vrátane tých, ktoré sa ešte len prečítajú; chybný súbor sa z neho odráta.
- Výpočty bežia vo Workeri. Ak sa nedá spustiť, bežia v hlavnom vlákne a výsledok je rovnaký. Po páde Workera zostanú hotové výsledky, rozpracované importy sa zahodia a riadky ani ďalší stĺpec starších súborov už nie sú dostupné (`internal`).

| Metóda | Účinok |
|---|---|
| `s.addFiles(FileList|File[])`, `s.addText(text)` | pridá do `pending`; zoznam sa skopíruje hneď, `input.value` sa teda smie vynulovať |
| `s.addSample(id)` | rovno vytvorí a aktivuje dataset; opakovaný klik iba aktivuje existujúci |
| `s.updatePending({sheet?, column?, header?, delimiter?, numberFormat?})` | prepočíta `pending[0]`; `column` je `columns[i].index`. Zmena hárka alebo oddeľovača nanovo určí hlavičku, stĺpec aj formát, zmena stĺpca formát |
| `s.confirmPending()`, `s.cancelPending()` | vytvorí a aktivuje dataset / zahodí |
| `s.reopen(datasetId)` | zdroj vráti na začiatok importu s výberom tohto datasetu; ak už v importe je, nič |
| `s.setActive(id)`, `s.remove(id)` | zmena výberu; keď sa zmení aktívny dataset, zruší sa `selectedDigit` aj `rows`. Po odstránení aktívneho sa aktivuje susedný |
| `s.setTest(testId)` | `selectedDigit` ponechá |
| `s.selectDigit(testId, digit|null)` | `digit` je číslo, nie reťazec; načíta prvých 50 riadkov, `null` výber zruší |
| `s.loadRows(offset)` | stránka riadkov po 50 pre `selectedDigit`; za koncom vráti poslednú |
| `s.toggleCompare(id)` | Promise s hodnotou `false`, ak by bol piaty, inak `true` |
| `s.setLang('sk'|'en')` | zavolá `BF.setLang`, preloží názvy ukážok a vložených čísel; texty stránky prekreslí návrh v `onChange` cez `BF.applyI18n` |
| `s.addNotice(code, params?)` | pridá správu o chybe mimo relácie, napr. nevydarený PNG; `code` je zo zoznamu `error` |
| `s.dismissNotice(id)` | odstráni správu; `addFiles`, `addText`, `addSample`, `reopen` a `remove` staré správy odstránia samy |
| `s.restore()`, `s.dismissRemoved()` | vráti naposledy odstránený dataset na jeho miesto; zahodí ponuku. Ponuka zanikne aj ďalším pridaním |

| Funkcia | Účel |
|---|---|
| `BF.t(key, params)`, `BF.msg(group, msg)` | preklad; skupiny `verdict`, `verdictNote`, `mad`, `reason`, `warning`, `error`. Chýbajúci kľúč vyhodí chybu v testoch, v appke ju ohlási do konzoly a vráti kľúč |
| `BF.msg('verdict', {code: t.verdict, params: {testId: t.id, n: t.n}})` | záver jedného testu `t`; minimum si doplní sám |
| `BF.getLang()`, `BF.setLang(lang)` | jazyk a jeho uloženie; návrh ho mení len cez `s.setLang` |
| `BF.addMessages({sk, en})` | vlastné texty návrhu s predponou `ui.` |
| `BF.applyI18n(root)` | nastaví `<html lang>`, vyplní `data-i18n` (nahradí celý obsah prvku) a `data-i18n-attr="aria-label:kluc"`, viac dvojíc oddeľuje `;` |
| `BF.fmt.num(x, decimals)`, `.int(x)` | číslo podľa jazyka; bez `decimals` celé číslo celé, iné na 6 platných číslic |
| `BF.fmt.pct(x, decimals=1)`, `.pp(x, decimals=1)` | podiel 0–1 ako percentá; rozdiel podielov v percentuálnych bodoch so znamienkom |
| `BF.fmt.p(x)`, `.pText(x)` | p-hodnota `0,0312` alebo `< 0,0001`; celá `p = 0,0312` alebo `p < 0,0001` |
| `BF.fmt.date(date)`, `.raw(x)` | dátum z `Date`; číslo v plnej presnosti do CSV |
| `BF.fmt.cell(bunka)` | bunka z dát: číslo podľa jazyka v plnej presnosti a bez medzier medzi tisícmi, text bez zmeny |
| | `null`, `undefined`, `NaN` a nekonečno sú pomlčka, pri `raw` prázdny text |
| `BF.el(tag, attrs, ...children)` | bezpečné vytvorenie DOM, text iba ako textový uzol. Udalosť je `onclick: funkcia`, `style` je objekt, `null` atribút alebo dieťa sa vynechá, deti smú byť aj v poliach. Prvok SVG: `BF.el('svg:rect', …)` |
| `BF.fill(node, ...children)` | nahradí obsah uzla; ak v ňom mal fokus prvok s kotvou, dostane ho nový prvok s tou istou kotvou |
| `BF.chart.mount(container, {kind:'digits', dataset, testId, selectedDigit}, opts)` | graf jedného testu; `selectedDigit` je `s.state.selectedDigit` (`{testId, digit}` alebo `null`) |
| `BF.chart.mount(container, {kind:'compare', datasets, testId}, opts)` | porovnávací graf, najviac 4 datasety, viac je `RangeError` |
| `BF.chart.mount(container, {kind:'explain', shares, observedLabel}, opts)` | graf vysvetlenia; `observedLabel` je popis stĺpcov v legende, vo vysvetlení `BF.t('chart.sequence')` („v rastúcej postupnosti“). Bez neho by legenda tvrdila „pozorované v dátach“, hoci o dáta používateľa nejde |
| `BF.chart.mount(container, {kind:'law'}, opts)` | obrázok zákona do úvodnej karty: deväť stĺpcov farbou `expected`, hodnoty pri 1 a 9, bez osí, legendy a ovládania. Vkladá ho `BF.bind.intro` |
| `BF.chart.seriesSlots(datasets)` | pre každý dataset index 0–3 farby `--bf-chart-series-<index + 1>` a značky (kruh, štvorec, trojuholník, kosoštvorec); farba zostáva súboru aj po odškrtnutí iného |
| `BF.verdictPlain(dataset)` | `{code, short, text}`: krátky záver a jedna obyčajná veta do `verdict` |
| `BF.verdictText(dataset)` | `{before: [string], main: string, after: [string]}`: úplný záver v poradí podľa MATH.md, časť 7, do `verdict-text`; návrh vety neskladá sám |
| `BF.madText(testResult)` | pásmo MAD; pri závere `too_few` s výhradou `mad.approx` („nezhoda (orientačne, málo dát)“), pri `n = 0` pomlčka. Pásmo sa vypisuje vždy cez ňu, nie cez `BF.msg('mad', …)` |
| `BF.exports.png(model, opts)` | stiahne graf; `model` ako pri `mount`. `opts`: `background` (`'#ffffff'`, iná farba alebo `'theme'` = pozadie návrhu), `width` 720, `height`, `scale` 3, `theme`, `element` (odkiaľ sa berú CSS premenné, predvolene `body`). Vráti Promise `{name, width, height}`, pri zlyhaní ho odmietne s `BF.Err('internal')` |
| `BF.exports.csv(dataset)`, `.compareCsv(datasets, testId)` | stiahne súbor |
| `BF.exports.print(datasets)` | naplní `#bf-report` (chýbajúci vytvorí) a zavolá `window.print()`; volať priamo z kliknutia |
| `BF.exports.prepare(datasets)` | len naplní `#bf-report`, ak v ňom už správa nie je; volá ju `BF.bind.exports` pri `beforeprint` |
| `BF.explain.growth({ratePct, steps})` | `{counts, shares, mad, orders, note}` prvých číslic postupnosti od 1; predvolene 500 členov. `note` je `null`, `'slow'` alebo `'repeating'` a k výsledku patrí text `explain.<note>`: MAD > 0,012 a rozsah pod 5 rádov je `slow`, od 5 rádov `repeating` |
| `BF.samples` | `[{id, name:{sk,en}, short:{sk,en}, about:{sk,en}, source, generated, start}]` |
| `BF.sampleFile(id)`, `BF.loadSamples(block)` | len pre reláciu a testy: `{file, bytes, sheet, column}` ukážky; načítanie bloku, v stránke prebehne samo |

**Graf.** `opts`: `{width, height, theme, title, legend, linked, simple, onDigit(digit), selectOnArrow}`.

- Bez `width` sa graf prispôsobí šírke prvku a pri jej zmene sa prekreslí. `mount` na ten istý prvok graf prekreslí a zachová fokus, takže ho návrh volá pri každej zmene stavu; obsah prvku patrí grafu. Vráti `{destroy()}`.
- `title` (predvolene `false`, v PNG `true`) pridá názov dát a test s n, `legend: false` vynechá legendu. `linked: true` zvýrazní aj súvisiace číslice iného testu: pri prvej číslici 4 dvojice 40–49.
- `simple: true` má každý graf mimo podrobností: v legende, bubline a popisoch je „v dátach“ a „podľa zákona“, označí sa len číslica z `BF.view.notable` a počet v porovnaní je „(300 čísel)“. PNG a správa ho nepoužívajú.
- Kde by na dvojicu zostalo menej než 6,5 px, rozdelí sa 90 dvojíc do troch riadkov (10–39, 40–69, 70–99) s rovnakou mierkou.
- Stĺpce majú kotvy `bar-<test>-<d>`. S `onDigit` sú to tlačidlá: klik, Enter a medzera ho zavolajú s číslom číslice, aj pri už vybranej; zrušenie výberu rieši návrh. Graf je jedna zastávka tabulátora, chodí sa šípkami, Home a End, pri dvojiciach hore a dole o desať. `selectOnArrow: true` číslicu šípkou aj vyberie. Hodnoty ukáže bublina pri myši, dotyku a fokuse.
- V porovnaní je očakávané rozdelenie vždy plocha so schodovitým obrysom. Dlhý názov súboru sa v legende skráti v strede, „(n = …)“ ostane vždy celé a celý názov je v `<title>`.
- Texty grafu ignorujú `font-variant`, `font-feature-settings`, medzery medzi písmenami a slovami a `text-transform` návrhu: šírka sa meria na plátne, ktoré ich nepozná, a export PNG ich tiež nemá.
- Návrh môže namiesto `mount` kresliť vlastný graf, ak má tie isté kotvy; export vždy používa `BF.chart`.

Vzhľad sa číta z CSS premenných prvku, do ktorého sa graf vkladá, `opts.theme` ich prepíše (kľúče sú v zátvorke). Definujú sa na `:root` alebo `body`, aby platili aj v exporte a v správe. Po ich zmene treba zavolať `mount` znova. Neplatná hodnota sa ohlási do konzoly a použije sa predvolená.

| Premenná | Význam | Predvolené |
|---|---|---|
| `--bf-chart-bg` (`bg`) | pozadie grafu; iné než priehľadné pridá aj vnútorný okraj | `transparent` |
| `--bf-chart-ink`, `-muted`, `-grid` | texty a os; popisy osí; mriežka | `#1b1f24`, `#59616b`, `#dfe3e8` |
| `--bf-chart-observed`, `-expected`, `-flag` | stĺpce; očakávané; nápadné | `#1a56b0`, `#b8500b`, `#b42318` |
| `--bf-chart-focus` (`focus`) | rám fokusu | ako `ink` |
| `--bf-chart-series-1` až `-4` (`series: [4]`) | farby súborov v porovnaní | `#1a56b0`, `#2a9d5c`, `#b8327c`, `#7a6a00` |
| `--bf-chart-font` (`font`) | písmo | písmo prvku |
| `--bf-chart-font-size` (`fontSize`) | veľkosť textu, 8–32 px | `12px` |
| `--bf-chart-bar` (`bar`) | výplň `solid`, `hatch` alebo `dots`; úzke stĺpce sú vždy plné | `solid` |
| `--bf-chart-bar-width` (`barWidth`) | podiel miesta na číslicu, 0,2–1 | `0.72` |
| `--bf-chart-bar-radius` (`barRadius`) | zaoblenie hore | `2px` |
| `--bf-chart-pattern-size` (`patternSize`) | rozostup šráf a bodiek | `6px` |
| `--bf-chart-expected-mark` (`expectedMark`) | `tick`, `line` alebo `step` | `tick` |
| `--bf-chart-expected-width` (`expectedWidth`) | hrúbka očakávania | `2.5px` |
| `--bf-chart-line-width`, `-grid-width`, `-axis-width` | hrúbka čiar súborov, mriežky a osi | `2px`, `1px`, `1px` |

Rozmery sú číslo, `px`, `rem` alebo `%`. Triedy v SVG (`bf-bar`, `bf-expected`…) slúžia testom; vzhľad sa mení premennými, inak sa neprenesie do PNG.

**Export.** PNG má predvolene biele pozadie a písmo návrhu, ak je vložené ako `data:` v `@font-face`; inak systémové. Farby, ktoré na zvolenom pozadí nemajú kontrast (tmavý návrh na bielom), sa upravia. Šírka je najmenej 1600 px, predvolene 2160 px. Rovnako sa upravia farby správy na tlač. Správa ruší štýly návrhu a berie z neho len premenné grafu; zostane v stránke po ďalší klik alebo kláves, potom sa vyprázdni. Mená súborov sú bez diakritiky.

**Spoločný obsah a väzby.** `BF.view` hovorí, čo sa má ukázať a pod akou kotvou, `BF.bind` spojí vlastné HTML návrhu s reláciou. Ani jedno neurčuje rozloženie, poradie, vzhľad ani spôsob ovládania; navigáciu, posúvanie stránky, záložky a mapy si robí návrh. Použitie je odporúčané, nie povinné: čo návrh potrebuje inak, urobí si sám pri rovnakých kotvách.

`Item = {key, anchor, label, text, value?, code?}`; `text` je hotový na zobrazenie, `value` a `code` patria do `data-value` a `data-code`.

| `BF.view` | Výsledok |
|---|---|
| `.columnName(dataset)` | názov stĺpca, bez hlavičky „Stĺpec B“ |
| `.notable(dataset)` | pri odchýlke a nejednoznačnom výsledku nápadná prvá číslica s najväčším rozdielom, inak `null` |
| `.summary(dataset)` | základ výsledku: `verdict` (`BF.verdictPlain`), `one`, `used`, `warning`, `note`, posledné štyri sú `Item` pre `result-one`, `count-used`, `main-warning` (alebo `null`) a `result-note` |
| `.mainWarning(dataset)` | jediné upozornenie základu ako `Item`, alebo `null`: `years`, `sequential`, `leading_zeros`, `narrow_range`, `same_length`, `many_excluded`, potom málo čísel, ak to už nepovedal záver |
| `.sample(sample)` | `{id, name, short, about, source, kind, generated}` v jazyku appky |
| `.counts(dataset)`, `.warnings(dataset)` | `Item[]` pre `count-*` a `warning-*` |
| `.excluded(dataset)` | `Item[]` pre `excluded-*`, navyše `examples: [string]` |
| `.flags(dataset, testId)` | `{message, items: [{digit, flag, text, direction}]}` pre `flags` |
| `.stats(dataset, testId)` | `Item[]`: všetky hodnoty podrobností testu; bez kotvy (`null`) sú n, kritická hodnota a hranice |
| `.method()` | `{method, meaning, formulas: [{label, text}], symbols, limits}`: texty, ktoré majú podrobnosti obsahovať |
| `.value(item, tag='span')` | prvok s kotvou, `data-value` a `data-code` |
| `.digitsTable(dataset, testId, {selectedDigit, linked, onDigit})` | celá tabuľka `digits-<test>`. Riadok má `data-flag` a `data-state` (`exact`, `linked`); s `linked: true` má tlačidlo súvisiacej číslice `data-linked="true"` |
| `.compareTable(datasets, name)` | tabuľka `compare-table`: súbor, počet čísel, záver; `name(dataset, i)` vráti vlastný obsah bunky s názvom |
| `.compareDetails(datasets, testId)` | tabuľka `compare-detail-table` so všetkými hodnotami testu |
| `.sizesDiffer(datasets, testId)` | či treba `compare-size-warning` (MATH.md, časť 9) |
| `.datasetControls(dataset, s, {onSelect})` | `{select, reopen, remove}`: tlačidlá do `dataset-<n>`; `onSelect` sa zavolá aj pri už aktívnom. Druhý klik dvojkliku na odstránenie sa ignoruje |
| `.isRepeat(event)` | či je klik druhým klikom dvojkliku (`detail > 1`, pri dotyku do 400 ms); klávesnica nikdy |
| `.next(prev, state)` | kam používateľa priviesť po zmene stavu: `'import'`, `'result'`, `'rows'`, `'empty'` alebo `null` = zostať. Volá sa pri **každom** `onChange` s predošlým stavom |
| `.focus(...kotvy)`, `.keepFocus(...kotvy)` | fokus na prvú viditeľnú kotvu; `keepFocus` len vtedy, keď prvok s fokusom zmizol |

Funkcie `BF.bind` sa volajú raz, nájdu si kotvy v `root` a vrátia `{update(state)}`, ktorý návrh volá pri každej zmene. Chýbajúca kotva je chyba hneď pri spustení. Skrývajú atribútom `hidden`, takže v štýle musí byť `[hidden] { display: none !important; }`.

| `BF.bind` | Čo obslúži |
|---|---|
| `.disclosure(button, panel, {reveals, show, hide, open, keepOpen, onToggle})` | rozbaľovacia časť: `aria-expanded`, `hidden`, text tlačidla (kľúče `show` a `hide`; do `[data-part="label"]`, ak v tlačidle je) a `data-reveals`, kým je zatvorená. `keepOpen: true` klikom len otvára. Vráti `{update, set(open), open}`; `update` volať pri zmene jazyka |
| `.intro(root, s, {chart})` | obrázok zákona do `[data-part="intro-chart"]` v `intro-card`; texty sú v HTML cez `data-i18n="intro.*"` |
| `.samples(root, s)` | `samples-toggle` a `about-<id>` v `[data-part="samples-about"]`; tlačidlá `sample-<id>` kreslí návrh |
| `.lang(root, s)` | `lang-*`, `aria-pressed`, `BF.applyI18n(document)` |
| `.input(root, s, {dropTarget})` | `file-input`, `drop-zone`, `paste-*`. `dropTarget` je predvolene `drop-zone`, môže byť `document.body`; počas ťahania má `data-dragging`. Súbor pustený mimo neho stránku nenahradí. Obslúži aj otázku pri odchode zo stránky. `paste-open` otvára `[data-part="paste-box"]`. Každé tlačidlo `[data-part="file-open"]` v `root` otvorí výber súboru |
| `.import(root, s)` | všetky `import-*` vrátane fokusu po potvrdení a zrušení. Obal poľa s popisom má `data-field` a skrýva sa celý. Keď príde nový import, fokus prejde na jeho nadpis (`[data-part="import-heading"]`, inak prvok s `data-i18n="import.title"`; jeden z nich v `import-panel` musí byť). Ukážka má vybraný stĺpec a najviac 30 ďalších, nad tabuľkou je potom odsek s počtom nezobrazených. Hárok, oddeľovač, formát, hlavička a ukážka patria do `[data-part="import-options"]` pod `import-more`; `[data-part="import-total"]` je nepovinný |
| `.status(root, s)` | `status`: práca, vyhodnotené, odstránené |
| `.notices(root, s)` | `notice` a `notice-dismiss` do `[data-part="notices"]`, ktorý má v HTML `role="alert"`; navyše `removed` (`data-kind="info"`) s `removed-undo` a `removed-dismiss` |
| `.details(root, s, opts)` | `details-toggle` a `details-panel`; po zmene aktívneho datasetu zatvorí. `opts` a vrátené `set`, `open` ako pri `.disclosure`; obsah panela plní návrh. Na koniec panela pridá `details-close` s triedou `closeClass`, `null` ho nepridá |
| `.rows(root, s, {render})` | `rows-*`. Riadky idú do `[data-part="rows-list"]`, nepovinné sú `rows-title` (text `rows.title.<test>` povie, či ide o prvú číslicu, druhú alebo dvojicu) a `rows-range` (tiež `data-part`). `render(dataset, rows)` nahradí tabuľku vlastnou podobou |
| `.exports(root, s)` | `export-png`, `export-csv`, `export-report` a správa pri Ctrl+P |
| `.compare(root, s, {table, chart})` | `compare-*`; tabuľka ide do `[data-part="compare-table"]`, s `table: false` ju kreslí návrh. Podrobná tabuľka ide vždy do `[data-part="compare-detail-table"]` v `compare-details`. So zatvoreným `compare-more` je v grafe prvá číslica. `[data-part="compare-content"]` sa pri menej než dvoch súboroch skryje. Vráti aj `toggle(dataset, n)`: zaškrtávacie pole `compare-toggle-<n>` |
| `.explain(root, s, {chart})` | `explain-*`; rozsah a začiatok posuvníka určí HTML, `[data-part="explain-rate-value"]` je nepovinný |

`chart` sú `opts` pre `BF.chart.mount`.

Vzorce sa v podrobnostiach zobrazujú ako HTML text zo spoločných prekladov, nie z knižnice.

## 7. Spoločné kotvy `data-testid`

Každý návrh musí mať všetky. Klik na `nav-*` vždy zviditeľní príslušný `view-*`; v lineárnom návrhu k nemu posunie stránku. Kým nie sú dáta, `nav-result` smie byť neaktívny.

| Oblasť | Kotvy |
|---|---|
| Kostra | `app`, `lang-sk`, `lang-en`, `nav-data`, `nav-result`, `nav-compare`, `nav-explain`, `view-data`, `view-result`, `view-compare`, `view-explain`, `status` (aria-live), `notice`, `notice-dismiss` |
| Úvod | `intro-card` |
| Vstup | `file-input` (`multiple`), `drop-zone`, `paste-open`, `paste-input`, `paste-submit`, `sample-<id>`, `samples-toggle`, `about-<id>` |
| Import | `import-panel`, `import-name`, `import-progress`, `import-more`, `import-sheet`, `import-column`, `import-header`, `import-delimiter`, `import-format`, `import-preview`, `import-count`, `import-warning`, `import-error`, `import-confirm`, `import-cancel` |
| Datasety | `dataset-<n>` (poradie od 1), v ňom `dataset-select`, `dataset-reopen`, `dataset-remove` |
| Výsledok, základ | `verdict`, `result-one`, `main-warning`, `count-used`, `chart-first`, `result-note`, `details-toggle`, `export-png`, `export-report`, `another-file` |
| Výsledok, podrobnosti | `verdict-text`, `count-total`, `count-excluded`, `excluded-<reason>`, `warning-<code>`, `flags`, `export-csv` |
| Testy | `test-first`, `test-second`, `test-first2`; `chart-<test>`, `digits-<test>`, `digit-<test>-<d>` (tlačidlo v tabuľke), `bar-<test>-<d>` (stĺpec grafu) |
| Podrobnosti | `details-toggle` (tlačidlo s `aria-expanded`), `details-panel`, `chi2-<test>`, `df-<test>`, `p-<test>`, `mad-<test>`, `mad-chance-<test>`, `level-<test>`, `verdict-<test>`, `skipped-<test>` |
| Riadky | `rows-panel`, `rows-total`, `rows-item`, `rows-next`, `rows-prev`, `rows-empty`, `rows-close` |
| Porovnanie, základ | `compare-empty`, `compare-toggle-<n>` (checkbox), `compare-limit`, `compare-table`, v nej `compare-row-<n>`, `compare-chart`, `compare-more` |
| Porovnanie, podrobnosti | `compare-details`, v ňom `compare-test` (select), `compare-size-warning`, `compare-detail-table` s `compare-detail-row-<n>`, `compare-export-csv` |
| Vysvetlenie | `explain-rate` (range), `explain-chart`, `explain-text` |

Pravidlá:
- `import-sheet`, `import-column`, `import-delimiter` a `import-format` sú `<select>`, `import-header` je checkbox. Hodnoty zodpovedajú API. Nepoužiteľné ovládače (hárok pri CSV, oddeľovač pri XLSX) sú skryté.
- `count-*`, `chi2-*`, `df-*`, `p-*`, `mad-*`, `skipped-*` a `rows-total` majú `data-value` s nezaokrúhlenou hodnotou, `verdict`, `verdict-*` a `level-*` majú `data-code`. `digit-*` má `data-count` a pri nápadnej `data-flag`.
- `details-toggle`, `import-more`, `compare-more`, `paste-open` a `samples-toggle` majú vždy `aria-expanded` a kým sú zatvorené, `data-reveals`. Robí to `BF.bind`.
- Klik na `test-<x>` zviditeľní `chart-<x>` a `digits-<x>`. Návrh, ktorý ukazuje viac testov naraz, k nim posunie alebo ich zvýrazní.
- Kotvy podmienených stavov (`notice`, `import-warning`, `rows-empty`…) sú v DOM len vtedy, keď stav nastal, alebo sú skryté.
- Kotva je v DOM najviac raz, okrem `notice`, `notice-dismiss`, `rows-item` a prvkov vnútri `dataset-<n>`.
- `file-input` môže byť vizuálne skrytý, ale musí byť ovládateľný klávesnicou. Skryť by sa mal: nápis „Choose Files“ dáva prehliadač vo vlastnom jazyku a prepínač SK/EN ho nezmení.

### Čo je vidno hneď
Základ je to, čo treba na pochopenie výsledku. Nič iné v ňom nemá byť, ani ako vlastný doplnok návrhu; doplnky patria do podrobností.

1. **Začiatok:** `intro-card` nad nahrávaním, výber súboru, jedna veta o súkromí (`app.privacy`), ukážky s jedným riadkom.
2. **Import:** názov, `import-column`, `import-count`, prípadné varovanie alebo chyba, Vyhodnotiť, Zrušiť, `import-more`.
3. **Výsledok:** `verdict`, `result-one`, najviac jedno `main-warning`, `count-used`, `chart-first` s nápovedou `rows.hintChart`, `result-note`, `details-toggle` ako jediné výrazné tlačidlo a menej výrazné `export-png`, `export-report`, `another-file`. Na mobile v tomto poradí. `rows-panel` po kliknutí na stĺpec.
4. **Podrobnosti:** začínajú vetou `details.lead` a majú pomenované časti s nadpismi. Grafy a tabuľky druhej číslice a prvých dvoch číslic, tabuľka prvej číslice a všetky hodnoty sú len tu. `chart-first` sa do nich nesťahuje, zostáva v základe aj pri zvolenom inom teste.
5. **Porovnanie:** súbor, počet čísel, záver, graf prvej číslice; ostatné v `compare-details`.
6. `another-file` prejde na Dáta a fokus dá na výber súboru. Dáta nezmaže.

### Ako sa ku kotve dostať
Návrhy nemusia ukazovať všetko naraz, testy však potrebujú jednu spoločnú cestu. Platí v každom stave stránky, v oboch šírkach a pre myš aj klávesnicu:

1. `nav-*` a `lang-*` sú vždy viditeľné a klikateľné, aj počas importu, pri otvorených riadkoch a detaile. Výnimkou je neaktívny `nav-result` bez dát. Import po odchode inam zostáva rozpracovaný a vráti sa k nemu `nav-data`.
2. Každá kotva patrí jednej navigácii: Vstup, Import a Datasety k `nav-data`; Záver, Testy, Podrobnosti, Riadky a Export k `nav-result`; Porovnanie k `nav-compare`; Vysvetlenie k `nav-explain`. Ak je `intro-card` inde než v `view-data` (Výprava), má ovládač, ktorý ju ukáže, v `data-reveals` aj `intro-card`.
3. Po kliku na navigáciu je kotva viditeľná, alebo je viditeľný práve taký ovládač (záložka, zastávka, rozbaľovacie tlačidlo), ktorý ju ukáže jediným klikom. Ovládač má atribút `data-reveals` so zoznamom kotiev oddelených medzerou; `rows-*` znamená všetky s touto predponou, napr. `data-reveals="export-* details-*"`. Klik naň nikdy neskryje kotvy, ktoré už vidno.
4. Podrobnosti čakajú na `details-toggle`. `chart-second`, `chart-first2`, `digits-`, `digit-` a `bar-<test>` a hodnoty podrobností `<test>` smú navyše čakať na klik na `test-<test>`; `chart-first` a `bar-first-*` nie. Iné kroky potrebné byť nesmú.
5. Bez ďalšieho kliknutia sa ukáže: `import-panel` po výbere, pustení alebo vložení; `verdict` (v zábere obrazovky) a zvyšok základu po potvrdení posledného importu alebo po ukážke; `rows-panel` (v zábere) po kliku na `digit-*` alebo `bar-*`. Tlačidlo `import-confirm` je najviac jednu obrazovku pod začiatkom importu aj pri dlhých textoch, bunky ukážky preto majú jeden riadok a skracujú sa.
6. Súbory sa čítajú aj vtedy, keď používateľ medzitým prejde inam. Pravidlo 5 platí pri zmene stavu, nie pri každom prekreslení: po prepnutí jazyka či stránkovaní sa pohľad nemení. Presné okamihy dá `BF.view.next`. Ukážka alebo dataset, ktorý už bol aktívny, stav nezmení, preto po kliknutí naň prejde na výsledok návrh sám.
7. Fokus sa po akcii nesmie stratiť na `<body>`: ani po potvrdení a zrušení importu, výbere číslice, stránkovaní, zavretí riadkov a oznamu či odstránení súboru. `verdict` má preto `tabindex="-1"`. Po výbere súboru je fokus na nadpise importu.
8. Skryté znamená `display: none`, `visibility: hidden`, `hidden` alebo mimo DOM. Posunutie mimo obrazovky alebo priehľadnosť nestačí, skrytý obsah by dostal fokus.

### Čo majú kotvy obsahovať
Texty a formát sú z `BF.t`, `BF.msg` a `BF.fmt`, aby sa dali overiť vo všetkých návrhoch rovnako.

- `status`: je v HTML od začiatku; počas práce viditeľný text `busy.*`, po vyhodnotení `status.done` s názvom datasetu a krátkym záverom. `notice`: `BF.msg('error', notice)`.
- `dataset-<n>` obsahuje názov datasetu. Možnosti v `import-column` majú text `import.columnOption`; stĺpce s rovnakým názvom sa rozlíšia písmenom (`import.columnRepeated`). Skrytý hárok má text `import.sheetHidden`.
- `import-progress`: `import.progress`. `import-count` má `data-value` s počtom použiteľných čísel. `import-preview` ukazuje pôvodné bunky a `value` cez `BF.fmt.num`. `import-warning` a `import-error` sú jeden prvok so všetkými správami; do `import-warning` patrí aj `import.transposed`.
- `verdict` obsahuje `short` a `text` z `BF.verdictPlain`, `verdict-text` všetky vety z `BF.verdictText` v ich poradí.
- `result-one` má `data-code` s číslicou, o ktorej hovorí (`BF.view.notable`, inak 1), a `data-value` s jej nezaokrúhleným podielom. Text zaokrúhľuje na celé percentá; keby tým rozdiel zmizol, na jedno desatinné miesto. `main-warning` má `data-code`, bez upozornenia je skryté.
- `excluded-<reason>` má `data-value` s počtom a obsahuje dôvod a príklady `excluded.example`, pri prázdnej bunke `excluded.exampleEmpty`.
- `digits-<test>` je `<table>` s `<thead>`, každá číslica má vlastný `<tr>` s tlačidlom `digit-*`, počtom (`fmt.int`), podielmi (`fmt.pct`) a rozdielom (`fmt.pp`), všetko s predvoleným zaokrúhlením. Riadok nápadnej číslice obsahuje text `flag.high` alebo `flag.low`, viditeľný alebo ako `aria-label` značky. Vybraná číslica má `aria-pressed="true"`.
- `flags` patrí testu, na ktorý sa naposledy kliklo: `flags.item` a smer pri každej nápadnej číslici, inak `flags.none` alebo `flags.too_few`.
- Podrobnosti: chí-kvadrát a kritická hodnota na 3 miesta, MAD na 5, p cez `BF.fmt.p`; hodnota, ktorá neexistuje (`null`), má prázdny `data-value` a pomlčku.
- `rows-item` má `data-row` s číslom riadka a obsahuje ho aj v texte, spolu s pôvodnou hodnotou a ostatnými bunkami. `rows-prev` a `rows-next` sú na kraji neaktívne alebo skryté. Kým sa riadky načítavajú, panel smie byť otvorený, `rows-total` však nemá `data-value`. Opätovný klik na vybranú číslicu riadky nezavrie, na to je `rows-close`.
- `compare-row-<n>` má rovnaké `n` ako `dataset-<n>` a obsahuje názov, počet čísel a `verdictShort.*` hlavného záveru. `compare-detail-row-<n>` obsahuje názov, n, MAD, MAD náhodou, pásmo, chí-kvadrát, p a `verdictShort.*` testu zvoleného v `compare-test`. `compare-chart` má pre každý vybraný súbor prvky s vlastným `data-slot` (robí to `BF.chart`) a názov v legende.
- `compare-table` aj `compare-detail-table` majú všetky súbory; `compare-chart`, `compare-size-warning` a `compare-export-csv` len zaškrtnuté. `compare-test` nezávisí od testu zvoleného vo výsledku.
- `export-png` ukladá graf prvej číslice, pri otvorených podrobnostiach graf testu, na ktorý sa naposledy kliklo; `export-csv` a `export-report` aktívny dataset; `compare-export-csv` porovnanie podľa `compare-test`.
- `sample-<id>` je tlačidlo. Názov, riadok `short` a označenie `sample.generated` alebo `sample.real` sú v ňom alebo vo viditeľnom prvku, na ktorý ukazuje jeho `aria-describedby`. `about-<id>` obsahuje názov, celý opis a zdroj.
- `explain-rate` má hodnotu v percentách na krok. `explain-text` obsahuje `explain.live` (500 krokov) a dva zoznamy, `explain.when1` až `when3` a `explain.whenNot1` až `whenNot3`, s nadpismi `explain.whenTitle` a `explain.whenNotTitle` (vkladá ich `BF.bind.explain`); po zmene posuvníka sa mení hneď.
- `document.title` sa prekladá tiež.

### Kotvy len pre jeden návrh
Používa ich iba `model.spec.js` (AK-37).

| Návrh | Kotvy a pravidlá |
|---|---|
| 1 Rukopis | žiadne navyše; po otvorení podrobností sú pod sebou všetky tri testy naraz, `rows-panel` je vpravo od obrázka 1, na mobile pod ním |
| 2 Laboratórium | `digit-first2-<m>` má `data-linked="true"`, keď je vybraná jeho prvá číslica; šípky vľavo a vpravo na `digit-*` presúvajú fokus aj výber; oboje v podrobnostiach |
| 3 Výprava | `step-1` až `step-4` (mapa; aktuálna má `aria-current="step"`), `step-prev`, `step-next`. V prvej zastávke je `intro-card`, tlačidlo `[data-part="file-open"]` a `view-explain`; `step-1` má `data-reveals` s `intro-card`. `guess-open` (`aria-expanded`, `data-reveals="guess-*"`) ukáže nepovinný odhad: `guess-bar-<d>` (`role="slider"`, šípka nahor pridáva), `guess-reveal`. `explain-*` na odhad nečakajú |
| 4 Spis | `tab-summary` a `details-toggle` (`role="tab"`, `aria-selected`). `details-toggle` má aj `aria-expanded` a klikom len otvára, zatvára ho `tab-summary`; ten má mimo Zhrnutia `data-reveals="verdict result-* chart-first bar-first-* main-warning"`. `count-used`, `export-png`, `export-report`, `another-file` a `rows-panel` sú mimo záložkových panelov, vidno ich pri oboch. `trace-<test>-<d>` v podrobnostiach, kartičky od najväčšej absolútnej odchýlky, klik ukáže riadky |
| 5 Porovnávač | `sort-n` hneď, `sort-mad` a `sort-chi2` pod `columns-toggle` (`aria-expanded`, `data-reveals="sort-mad sort-chi2"`), druhý klik otočí poradie; `dataset-<n>` je v riadku tabuľky a obsahuje názov, `n` zostáva poradím pridania aj po triedení; súbor sa dá pustiť aj na `body`; `view-result` je bočný panel, vedľa ktorého tabuľka zostáva viditeľná |

## 8. Päť návrhov

Základ (časť 7, „Čo je vidno hneď“) majú všetky rovnaký, líšia sa tým, ako ho usporiadajú a ako sa ide do podrobností.

Spoločné: rozmery dotykových prvkov aspoň 44 px na mobile, fokus viditeľný, očakávané rozdelenie odlíšené tvarom, nielen farbou. Uvedené farby textu majú na svojom pozadí vypočítaný kontrast aspoň 4,5 : 1.

### 1 Rukopis: vedecký článok, ktorý sa napíše z dát
- **Model:** jeden krátky dokument, číta sa zhora nadol: úvod so zákonom, Dáta, Abstrakt (záver) a Obrázok 1. Tlačidlo pod ním rozvinie zvyšok článku: Metódy, Výsledky s číslovanými obrázkami a tabuľkami pre všetky tri testy a Diskusiu. Klik na číslicu otvorí poznámku na okraji s riadkami. Navigácia je obsah článku.
- **Dôvod:** kopíruje stavbu práce SOČ, takže porota sa vyzná hneď a autor vidí, čo kam patrí.
- **Vzhľad:** biely papier `#FFFFFF`, atrament `#1B1F24`, tlmený `#59616B`, pozorované `#1F4E79`, očakávané `#B3341F`. Písmo Source Serif 4. Text v stĺpci okolo 68 znakov, vpravo okraj na poznámky, tabuľky len s vodorovnými linkami. Mobil: poznámka sa otvorí pod obrázkom.

### 2 Laboratórium: prístrojový panel s prepojenými pohľadmi
- **Model:** záver a jeden veľký graf. Tlačidlo pod ním zapne ostatné panely: tabuľka, testy, matica dvojíc, vyradené hodnoty sú potom vidno naraz. Výber číslice kdekoľvek ju zvýrazní všade; prvá číslica 4 zvýrazní aj 40–49 v teste prvých dvoch. Šípky presúvajú výber medzi číslicami.
- **Dôvod:** najrýchlejšie skúmanie súvislostí pre toho, kto s dátami pracuje opakovane.
- **Vzhľad:** panely `#161F25` na `#0E1418`, text `#E3ECEF`, tlmený `#93A6AE`, pozorované `#F2B441`, očakávané `#7FD1C0`, nápadné `#FF7A66`. IBM Plex Sans, čísla IBM Plex Mono. Mriežka 12 stĺpcov, bez žiary a skla. Mobil: panely pod sebou.

### 3 Výprava: sprievodca s vlastným odhadom
- **Model:** jedna zastávka na obrazovku, Späť/Ďalej a mapa štyroch zastávok: Ako to funguje, Dáta, Čo vyšlo, Porovnanie. Prvá vysvetlí zákon, dá sa z nej hneď vybrať súbor a kto chce, nakreslí pod tlačidlom vlastný odhad stĺpcov a potom odkryje zákon. Nápadné číslice a odnesenie výsledkov sú v podrobnostiach tretej zastávky.
- **Dôvod:** laik nemusí nič vedieť vopred a vlastný omyl si zapamätá; vhodné na živú ukážku pred porotou.
- **Vzhľad:** štvorčekový zošit: pozadie `#F7FBFF` s linkami `#DCEBFA`, text `#23305A`, tlmený `#55608A`, pozorované `#2F6FDE`, očakávané `#C2410C`. Nadpisy Baloo 2, text Nunito. Veľké grafy s výplňou ako pastelka, žiadne body ani odznaky. Mobil: jedna zastávka na obrazovku, navigácia dole.

### 4 Spis: od stopy ku konkrétnym záznamom
- **Model:** každý dataset je spis s dvoma záložkami, Zhrnutie a Podrobnosti. Zhrnutie má pečiatku so záverom a graf. Podrobnosti začínajú stopami: číslice zoradené od najväčšej odchýlky, každá ako kartička, ktorá otvorí svoje riadky; za nimi sú testy a metodika. Porovnanie položí spisy vedľa seba.
- **Dôvod:** vedie od otázky „čo je tu divné“ ku konkrétnym riadkom, čo je skutočné použitie zákona pri kontrole účtov.
- **Vzhľad:** obal `#E4CFA0`, papier `#FAF6EA`, atrament `#2A2620`, tlmený `#625B4E` (len na papieri), pozorované `#234057`, pečiatka a nápadné `#A3201A`. Nadpisy Oswald, údaje Courier Prime. Pečiatka obsahuje len záver z MATH.md, nikdy „vinný“, „podvod“ či „podozrivé“; pri nej stojí veta, že odchýlka nie je dôkaz. Mobil: záložky ako vodorovný pás.

### 5 Porovnávač: pracovná tabuľa mnohých súborov
- **Model:** domovom je tabuľka, riadok = súbor, stĺpce = súbor, počet čísel, záver, malý graf. MAD, chí-kvadrát a vyradené sú stĺpce, ktoré zapne tlačidlo. Triedi sa klikom na hlavičku. Súbory sa dajú pustiť kamkoľvek na stránku. Riadok otvorí bočný panel s výsledkom; zaškrtnuté riadky sa hneď porovnávajú nad tabuľkou.
- **Dôvod:** zodpovedá otázke práce „kde to vyjde a kde nie“; ostatné návrhy začínajú jedným súborom, tento súborom všetkých.
- **Vzhľad:** `#F6F7F8`, text `#15181C`, tlmený a očakávané `#5B636E`, pozorované a akcie `#0B6B4F`, nápadné `#B42318`. Systémové písmo, čísla s rovnakou šírkou, takmer bez dekorácie. Mobil: riadky ako karty, detail na celú obrazovku.

## 9. Bezpečnosť a súkromie

- CSP v každom hotovom HTML; hashe počíta build:
  `default-src 'none'; script-src <sha256…>; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; worker-src blob:; base-uri 'none'; form-action 'none'`. Sieť je tým zakázaná a vložený skript sa nespustí. Žiadne `onclick` v HTML.
- V `src/navrhy` sú zakázané `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` a `eval`; stráži to unit test. SVG jadro skladá cez DOM alebo s escapovaním.
- Mená sťahovaných súborov sa čistia od `\ / : * ? " < > |` a riadiacich znakov, najviac 60 znakov.
- `localStorage` drží iba jazyk (`benford.lang`) a každý prístup je v `try/catch`.

## 10. Ukážkové dáta

Spoločné ukážky sú v `data/ukazky/`. Návrh s priečinkom `ukazky/` (Výprava) má namiesto nich svoje, s rovnakými pravidlami. `ukazky.json` je pole v poradí zobrazenia:

```json
{"id": "obyvatelstvo", "file": "obyvatelstvo.csv", "sheet": null, "column": "population",
 "name": {"sk": "…", "en": "…"}, "short": {"sk": "…", "en": "…"}, "about": {"sk": "…", "en": "…"},
 "source": "…", "generated": false}
```

`sheet` a `column` sú názvy; `sheet: null` je prvý viditeľný hárok, `column: null` stĺpec, ktorý by predvybral import. `file` je CSV alebo XLSX, takže autorov Excel sa použije priamo. Build overí, že súbor existuje, a vloží ho ako base64; existenciu hárka a stĺpca overí `npm test`. Ukážka ide tým istým čítaním ako nahratý súbor.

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
