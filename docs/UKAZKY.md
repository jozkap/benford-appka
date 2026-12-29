# Ako vymeniť ukážkové dáta

Ukážky sú súbory, ktoré si používateľ v appke vyskúša jedným klikom. Všetky sú v `data/ukazky/` a ich zoznam je v `data/ukazky/ukazky.json`. Kód appky sa pri výmene nemení.

Príkazy sa spúšťajú v termináli v hlavnom priečinku projektu. Treba Node 22 alebo novší, na krok 4 aj Python 3.

**Návrh Výprava má vlastné ukážky** v `src/navrhy/3-vyprava/ukazky/`: desať stĺpcov z Excelu autora v súbore `priklady.xlsx`. Build ich použije namiesto spoločných, ostatné štyri návrhy sa ich zmenou nemenia. Postup nižšie platí aj pre ne, len s týmto priečinkom.

- `priklady.xlsx` je vyčistená kópia: názov a hodnota ako čísla, bez vzorcov, grafov a údajov o autorovi súboru.
- Hárky s faktúrami majú len sumy. V opisoch faktúr boli mená a evidenčné čísla vozidiel.
- Rozlohy 18 krajín boli v Exceli uložené ako text, v kópii sú to čísla.
- Pôvodný zdroj a licencia dát zatiaľ nie sú známe a appka to pri ukážkach priznáva. Doplnia sa do poľa `source`.

## Čo je tam teraz

Spoločné ukážky ostatných štyroch návrhov:

| `id` | Druh dát | Zdroj |
|---|---|---|
| `obyvatelstvo` | **skutočné** | World Bank, World Development Indicators, SP.POP.TOTL, rok 2023; cez DataHub `datasets/population`; licencia CC BY 4.0. Vynechané sú súhrnné skupiny. |
| `mocniny` | **matematické**, 2^1 až 2^1000 | presný výpočet |
| `platby` | **simulované** | `tests/reference/datasets.py` |
| `faktury` | **simulované**, 150 súm pridaných zámerne pod 500 | `tests/reference/datasets.py` |
| `nahodne` | **simulované** | `tests/reference/datasets.py` |
| `vysky` | **simulované** | `tests/reference/datasets.py` |

Licencia CC BY 4.0 vyžaduje uviesť zdroj, licenciu a úpravy v appke aj v práci. Je prevzatá z popisu balíka DataHub, priamo na stránke Svetovej banky ju ešte treba overiť. Presnú revíziu a výsledky všetkých ukážok opisuje [MATH.md](MATH.md), časť 10.

## Výmena za vlastný Excel

### 1. Priprav súbor

**Celý súbor, ktorý sem dáš, bude v appke a v repozitári.** Uvidí ho každý, kto ich dostane, vrátane ostatných stĺpcov, skrytých hárkov a mena autora v údajoch o súbore.

1. Vytvor nový zošit a skopíruj doň iba stĺpce, ktoré majú byť ukážkou. Ak sú v nich vzorce, vlož ich ako hodnoty.
2. V prvom riadku nech je názov stĺpca, pod ním čísla. Každý stĺpec má mať v hárku iný názov.
3. Skontroluj, že v súbore nie sú mená ľudí, adresy ani iné osobné či dôverné údaje. V Exceli pomôže Súbor > Informácie > Skontrolovať dokument.
4. Ulož ho ako `.xlsx` s krátkym názvom bez diakritiky a medzier, napríklad `moje-data.xlsx`. Fungujú aj `.xlsm`, `.csv` a `.txt`, nie `.xls`. Súbor sa vkladá do každého z piatich HTML, preto je lepšie zostať pod 1 MB.

### 2. Vlož súbor a odstráň staré

Súbor skopíruj do `data/ukazky/`. Ukážku, ktorú už nechceš, odstráň tak, že zmažeš jej záznam v `ukazky.json` aj jej súbor. V priečinku smú zostať len používané súbory, inak test zlyhá.

Zmazaný súbor zostáva v histórii gitu. Dôverné dáta preto do repozitára nedávaj ani na chvíľu.

### 3. Uprav `ukazky.json`

Jeden záznam je jeden stĺpec. Ak má Excel tri zaujímavé stĺpce, pridaj tri záznamy s rovnakým `file` a rôznym `id`. Poradie záznamov je poradie v appke.

```json
{
  "id": "moje-rieky",
  "file": "moje-data.xlsx",
  "sheet": "Rieky",
  "column": "Dĺžka v km",
  "name": {
    "sk": "Dĺžky riek",
    "en": "River lengths"
  },
  "short": {
    "sk": "dĺžky riek v kilometroch",
    "en": "river lengths in kilometres"
  },
  "about": {
    "sk": "Skutočné dáta: dĺžky riek v kilometroch. Vynechali sme rieky kratšie než 10 km.",
    "en": "Real data: river lengths in kilometres. We left out rivers shorter than 10 km."
  },
  "source": "Názov zdroja, rok, adresa stránky, licencia: CC BY 4.0",
  "generated": false
}
```

| Pole | Čo doň patrí |
|---|---|
| `id` | jedinečný názov: malé písmená bez diakritiky, číslice a spojovník. Pre nové dáta použi nové `id`, nie `id` starej ukážky. |
| `file` | presný názov súboru vrátane prípony |
| `sheet` | presný názov hárka z Excelu; `null` pri `.csv` a `.txt` |
| `column` | presný názov stĺpca z hlavičky; `null`, ak súbor nemá hlavičku, a appka potom vyberie stĺpec s najviac číslami |
| `name` | krátky názov v oboch jazykoch |
| `short` | riadok pri tlačidle ukážky v oboch jazykoch, najviac 8 slov |
| `about` | jedna až tri vety v oboch jazykoch; začiatok je určený nižšie. V appke sú pod tlačidlom „O ukážkach“ aj so zdrojom. |
| `source` | odkiaľ dáta sú; pri skutočných aj licencia. Zobrazuje sa rovnako v oboch jazykoch. |
| `generated` | `false` pre skutočné dáta, `true` pre vypočítané alebo simulované; bez úvodzoviek |
| `start` | nepovinné; `true` má najviac jedna ukážka, appka pri nej napíše „Začnite tu:“. Hodí sa taká, ktorá má jasný záver |

Popis musí hneď na začiatku priznať, čo sú to za dáta:

| Dáta | `about.sk` začína | `about.en` začína | `generated` |
|---|---|---|---|
| namerané alebo zozbierané | `Skutočné dáta: ` | `Real data: ` | `false` |
| vypočítané podľa vzorca | `Matematická postupnosť: ` | `Mathematical sequence: ` | `true` |
| vymyslené počítačom | `Simulované dáta: ` | `Simulated data: ` | `true` |

- Ak nevieš, odkiaľ dáta sú alebo či sa smú zverejniť, nepoužívaj ich.
- Pri dátach, ktoré si nameral alebo zozbieral sám, napíš do `source` napríklad `vlastné meranie 2026, licencia: vlastné dáta autora`.
- V popise nepíš, že zákon niečo dokázal, ani slová ako podvod či podozrivé. Povolené formulácie sú v MATH.md, časť 7.3.
- V texte nepoužívaj rovné úvodzovky `"`, pokazili by JSON. Za posledným poľom a posledným záznamom nie je čiarka.

### 4. Pridaj referenčné hodnoty

Referencia je výsledok vypočítaný iným programom než appkou. Test ňou kontroluje, že appka počíta správne. **Hodnoty nikdy neopisuj z appky**, kontrola by tým stratila zmysel. S Claude Code tento krok patrí agentovi `matematik`.

1. Nainštaluj knižnice:

   ```
   pip install -r tests/reference/requirements.txt openpyxl
   ```

2. Do `tests/reference/datasets.py` pridaj nad `def build():` čítanie Excelu (stačí raz):

   ```python
   def excel(file, sheet, column):
       from openpyxl import load_workbook
       path = os.path.join(HERE, "..", "..", "data", "ukazky", file)
       rows = load_workbook(path, data_only=True)[sheet].iter_rows(values_only=True)
       header = next(r for r in rows if any(c is not None for c in r))
       i = header.index(column)
       return [format(r[i], ".15g") for r in rows if type(r[i]) in (int, float) and r[i] != 0]
   ```

3. Do slovníka vo funkcii `build()` pridaj riadok pre každé nové `id`:

   ```python
   "moje-rieky": excel("moje-data.xlsx", "Rieky", "Dĺžka v km"),
   ```

4. Vypočítaj hodnoty a nechaj ich skontrolovať druhým programom:

   ```
   python3 tests/reference/generate.py
   node tests/reference/crosscheck.mjs
   ```

   Prvý príkaz vypíše `OK`, druhý musí skončiť textom `0 nezhod`. Vznikne aj súbor `tests/reference/datasets/moje-rieky.txt`; pozri, či sú v ňom správne čísla.

5. Doplň nové ukážky do tabuliek v MATH.md, časť 10.

Staré datasety v `tests/reference/` nechaj, kontrolujú sa na nich výpočty appky.

Funkcia `excel` berie len bunky, ktoré sú v Exceli číslami; prázdne bunky, texty, dátumy a nuly preskočí. Ak sú čísla uložené ako text (Excel ich zarovná vľavo so zeleným trojuholníkom), najprv ich v Exceli zmeň na čísla. Ak je v stĺpci aspoň desatina vyradených neprázdnych buniek, appka navyše upozorní `many_excluded`, ktoré `generate.py` nepočíta; taký stĺpec radšej vyčisti.

### 5. Zostav a skontroluj

```
npm run build
npm test
npm run test:e2e
```

Na rozcestníku sú snímky návrhov so starými ukážkami. Obnoví ich `NODE_PATH="$(npm root -g)" node tools/nahlady.cjs`; treba globálny Playwright.

Potom otvor niektorý súbor z `navrhy/`, klikni na novú ukážku a pozri názov, popis, zdroj a počet použitých čísel. Prepni aj angličtinu.

Do gitu patria spolu: `data/ukazky/`, `tests/reference/`, `docs/MATH.md`, tabuľka „Čo je tam teraz“ v tomto súbore, hotové HTML v `navrhy/` a `index.html`.

## Keď niečo zlyhá

Samotné ukážky rýchlo skontroluje `node --test tests/unit/samples.test.js`.

| Hlásenie | Čo s tým |
|---|---|
| `neplatný JSON` | v `ukazky.json` chýba alebo prebýva čiarka, zátvorka či úvodzovka |
| `Chýba súbor data/ukazky/…` | `file` sa nezhoduje s názvom súboru; záleží aj na veľkých a malých písmenách |
| zlyhá `v data/ukazky sú práve súbory…` | zmaž nepoužívaný súbor; ak sa volá `~$…`, zatvor Excel |
| zlyhá `záznamy v ukazky.json sú úplné…` | test pri každom `id` vypíše, čo opraviť |
| zlyhá `každá ukážka má referenčné hodnoty…` | chýba krok 4 |
| `KeyError: 'Worksheet … does not exist.'` alebo `tuple.index(x): x not in tuple` | názov hárka alebo stĺpca nie je presný, často je na konci medzera |
| výsledok sa líši od referencie | po zmene Excelu zopakuj krok 4; skontroluj čísla uložené ako text. Referenciu neprispôsobuj appke. |

## Pre Claude v neskoršej relácii

- Pravidlá sú v [SPEC.md](SPEC.md), časť 10. Uprav len súbory vymenované v kroku 5.
- Pôvod a licenciu dát zisti od používateľa. Nevymýšľaj ich a neznámy pôvod neoznačuj ako skutočné dáta.
- Pred vložením Excelu skontroluj skryté hárky, ostatné stĺpce a osobné údaje. Čo do ukážky nepatrí, s používateľom odstráň.
- Neoslabuj `samples.test.js` ani porovnanie s referenciou, aby výmena prešla.
