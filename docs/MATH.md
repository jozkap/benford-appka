# Matematická špecifikácia

Presné zadanie výpočtov pre vývojára a podklad pre autora práce. Názvy kódov sú podľa [SPEC.md](SPEC.md); kde treba SPEC doplniť, hovorí o tom časť 12.

Každé tvrdenie má jeden z troch pôvodov a v práci sa nesmú zamieňať:
- **[D]** dokázané alebo priamo z definície,
- **[E]** empirické odporúčanie z literatúry alebo softvéru,
- **[V]** naša voľba pre túto appku.

Čísla vypočítali skripty v `tests/reference/`. Strojovo čitateľné hodnoty sú v `tests/reference/reference.json`, výsledky simulácií v `simulation.json`.

## 1. Benfordov zákon

Každé kladné číslo sa dá zapísať ako x = S · 10^k, kde 1 ≤ S < 10 a k je celé. S je **signifikand**; pre 0,00123 je S = 1,23. Zákon hovorí P(S ≤ t) = log10(t) pre 1 ≤ t < 10. Z toho vyplýva [D]:

| Test (`id`) | Pravdepodobnosť | Hodnoty | Počet tried k |
|---|---|---|---|
| Prvá číslica (`first`) | P(d) = log10(1 + 1/d) | d = 1…9 | 9 |
| Druhá číslica (`second`) | P(d) = Σ_{j=1..9} log10(1 + 1/(10j + d)) | d = 0…9 | 10 |
| Prvé dve číslice (`first2`) | P(m) = log10(1 + 1/m) | m = 10…99 | 90 |

| Číslica | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|---|
| Prvá | – | 0,301030 | 0,176091 | 0,124939 | 0,096910 | 0,079181 | 0,066947 | 0,057992 | 0,051153 | 0,045757 |
| Druhá | 0,119679 | 0,113890 | 0,108821 | 0,104330 | 0,100308 | 0,096677 | 0,093375 | 0,090352 | 0,087570 | 0,084997 |

V JavaScripte: `Math.log1p(1 / d) / Math.LN10`. Súčet podielov každého testu musí byť 1 s chybou najviac 1e-12.

**Kedy zákon platí.** Presne ho v limite spĺňajú napríklad mocniny 2 a Fibonacciho čísla [D]. Pri skutočných dátach je to model: dobre sedí na veličiny cez viac rádov, ktoré vznikli násobením, rastom alebo spojením rôznych zdrojov. Nesedí na pridelené čísla (telefóny, PSČ, ID), dáta s umelým minimom či maximom a úzke rozsahy. Široký rozsah zhodu nezaručuje a úzky ju sám osebe nevylučuje.

## 2. Určenie číslic

Číslice sa berú **z desiatkového zápisu**, nie cez `floor(log10(x))`, ktoré v okolí mocnín 10 zlyháva na zaokrúhľovaní.

### 2.1 Algoritmus
Vstup je očistený zápis s desatinnou bodkou (časť 3), prípadne s exponentom.

1. Číslo z Excelu sa najprv prevedie: `Math.abs(x).toExponential(14)`, teda na 15 platných číslic. Presná polovica sa zaokrúhli nahor, ako predpisuje ECMAScript a ako to robí aj bod 5. Iný smer (k párnej, napríklad v Pythone) by prvé dve číslice nezmenil: prenos až k nim potrebuje na konci samé deviatky a tie idú nahor v oboch prípadoch [D].
2. Zápis sa rozdelí na mantisu a exponent `e` (ak chýba, 0). Mantisa sa rozdelí na celú časť `i` a desatinnú `f`.
3. `s = i + f`; `z` je počet úvodných núl v `s`. Ak sú v `s` samé nuly, hodnota sa vyradí ako `zero`.
4. `sig` = `s` bez úvodných núl; rád prvej číslice `exp10 = dĺžka(i) − 1 − z + e`. Ak |`exp10`| presiahne 2^53 − 1 (`1e99999999999999999999`), rád sa nedá presne držať a hodnota sa vyradí ako `text`.
5. Len pre text s desatinnou časťou alebo so záporným exponentom: ak má `sig` viac než 15 číslic, zaokrúhli sa aritmeticky na 15 (pri prenose do vyššieho rádu `exp10 + 1`).
6. Koncové nuly sa z `sig` odstránia.
7. Prvá číslica = `sig[0]`. Druhá = `sig[1]`, a ak chýba, 0.
8. Počet desatinných miest hodnoty: `decimals = max(0, dĺžka(sig) − 1 − exp10)`.

Znamienko sa ignoruje, analyzuje sa |x|.

### 2.2 Prečo 15 číslic
Excel ukladá čísla ako IEEE 754 double a zobrazuje najviac 15 platných číslic. Bez zaokrúhlenia by 1 − 0,9 = 0,09999999999999998 malo prvú číslicu 9 namiesto 1. Bod 5 rieši ten istý šum v CSV z iných programov. Celé čísla v texte sa nezaokrúhľujú, preto 2^1000 (302 číslic) prejde presne, kým sa nikdy neprevedie na `Number`.

| Vstup | `sig` začína | Prvá | Druhá | `exp10` |
|---|---|---|---|---|
| 0.00123 | 123 | 1 | 2 | −3 |
| 1e-7 | 1 | 1 | 0 | −7 |
| 999.99 | 99999 | 9 | 9 | 2 |
| 0.1 + 0.2 (double) | 3 | 3 | 0 | −1 |
| 1 − 0.9 (double) | 1 | 1 | 0 | −1 |
| 4.35 · 100 (double 434.99999999999994) | 435 | 4 | 3 | 2 |
| 1000 | 1 | 1 | 0 | 3 |

### 2.3 Druhá číslica pri krátkych číslach [V]
**1.20 a 1.2 sú tá istá hodnota**, druhá číslica je 2 v oboch prípadoch. Excel koncové nuly ani neukladá, takže iné pravidlo by dalo pre CSV a XLSX rozdielne výsledky.

**Jednociferné čísla.** Matematicky 5 = 5,0, druhá číslica je teda 0. Pri počtoch kusov je to však nula, ktorú nikto nenameral: hodnoty 1–9 by umelo nafúkli číslicu 0 a dvojice 10, 20, …, 90. Pri sumách v centoch je naopak 5 € = 5,00 € a nula je skutočná. Rozhoduje preto **rozlíšenie stĺpca** r:

- r = najväčší počet desatinných miest, ktorý má aspoň `max(1, ceil(0,05 · n))` platných hodnôt; t. j. po zostupnom zoradení `decimals` prvok s týmto poradím. Jeden preklep tak nezmení celý stĺpec.
- Hodnota vstupuje do testov `second` a `first2`, ak `dĺžka(sig) ≥ 2` alebo `exp10 + r ≥ 1`. Inak sa pre tieto dva testy preskočí (`skipped`), v teste prvej číslice zostáva.

| Stĺpec | r | Preskočené |
|---|---|---|
| 5; 7; 12; 100 | 0 | 5 a 7 |
| 5.00; 5; 0.05; 12.34 | 2 | len 0.05 (5 najmenších jednotiek) |
| 99× 5 a 1× 3.5 | 0 | všetkých 99 pätiek |
| samotné 5.0 | 0 | 5.0 |

Obmedzenie: ak sú v stĺpci len celé sumy, nedá sa spoznať, že ide o centy, a jednociferné sa preskočia. Implementačne stačí, aby `analyze` pri spôsobilej hodnote doplnila `sig` nulou na dve číslice; `digitOf` potom vracia `null` pri jedinej číslici.

## 3. Čítanie vstupu

### 3.1 Poradie krokov pre textovú bunku
1. Zjednotiť: U+00A0, U+2000 až U+200A, U+202F, U+205F a tabulátor na medzeru; odstrániť U+FEFF a U+200B; U+2212, U+2013 a U+2014 na `-`; U+2019 na `'`; orezať okraje.
2. Prázdne → `empty`.
3. Dátum alebo čas → `date`: `d.m.`, `d.m.rr`, `d.m.rrrr` (aj s medzerami), `rrrr-m-d`, `d/m/rr(rr)`, `rrrr/m/d`, a `h:mm(:ss)`. Za dátumom smie byť čas aj so zlomkom sekundy, AM/PM a časovým pásmom. Iný text za dátumom (`2024-02-01 poznámka`) znamená `text`: bunka už nie je len dátum. Na výsledok to vplyv nemá, mení sa iba dôvod vyradenia. Kontroluje sa pred číslom.
4. `(…)` znamená záporné číslo (účtovný zápis).
5. Odstrániť znamienko, menu na začiatku, znamienko za ňou, menu alebo `%` či `‰` na konci (medzi číslom a menou smie byť ľubovoľne veľa medzier, dopĺňa ich účtovný formát), slovenské `,-` alebo `.-` na konci (`35,-`) a koncové mínus (`250-`). Viac než jedno znamienko → `text`.
6. Zvyšok musí celý zodpovedať číslu v zvolenom formáte, inak `text`, alebo `format_conflict`, ak by sedel v opačnom formáte.
7. Samé nuly → `zero`.

Meny: € $ £ ¥ ₹ zł Kč Ft EUR USD GBP CHF CZK SKK PLN HUF Sk, bez ohľadu na veľkosť písmen. Iné jednotky (`12 kg`) sa vyradia. Percento netreba deliť stovkou: násobenie mocninou 10 číslice nemení [D].

**Formát čísla** (`comma` = desatinná čiarka, `dot` = desatinná bodka):
- bez skupín: `číslice[D číslice][e±číslice]` alebo `D číslice`, kde D je desatinný znak,
- so skupinami: `[1-9]` a najviac dve ďalšie číslice, potom skupiny po presne troch, vždy s tým istým oddeľovačom, voliteľne desatinná časť. Oddeľovač je medzera, `'` a pri `comma` bodka, pri `dot` čiarka.
- `5.` (radová číslovka), `12 34`, `0x1F`, `NaN`, `Infinity` a `#DIV/0!` nie sú čísla.

### 3.2 Rozhodnutie o formáte pre celý stĺpec
Každá bunka je: iba `comma` (`12,5`; `1.234,5`), iba `dot` (`12.5`; `0.123`), neutrálna (`12`; `1 234`) alebo nejednoznačná (`1.234`; `1,234`).

| Situácia v stĺpci | Formát | Upozorniť a ponúknuť prepínač |
|---|---|---|
| Rozhodné bunky len jedného druhu | ten druh | nie |
| Oba druhy, menšina ≤ 5 % rozhodných | väčšina, menšina sa vyradí ako `format_conflict` | nie, vidno ju medzi vyradenými |
| Oba druhy, menšina > 5 % | väčšina, pri rovnosti `comma` | áno |
| Len nejednoznačné, súbor má oddeľovač `;` | `comma` | áno |
| Len nejednoznačné, súbor má oddeľovač `,` | `dot` | áno |
| Len nejednoznačné, inak | znak je oddeľovač tisícov: samé čiarky → `dot`, inak `comma` | áno |
| Žiadny oddeľovač | `comma` | nie |

**Otázka nikdy neblokuje výpočet.** Prvá aj druhá číslica čísla `1.234` sú 1 a 2 bez ohľadu na to, či je to 1234 alebo 1,234. Voľba mení len rozsah hodnôt, upozornenia a výnimočne spôsobilosť podľa 2.3 (`1.000`).

### 3.3 Bunky z XLSX
Číslo ide cez krok 1 v 2.1. Dátum, logická hodnota, chyba a vzorec bez hodnoty sa vyradia ako `date`, `boolean`, `error`, `formula_no_value`. Textová bunka ide cez 3.1. Excel vie číslo typu `1.2` potichu zmeniť na dátum, preto pri vyradených dátumoch treba ukázať príklady.

### 3.4 Prehľad vyradených hodnôt
Musí platiť `použité + súčet vyradených = všetky`. Hlavička sa do súčtu neráta. `skipped` pri druhej číslici nie je vyradenie a uvádza sa zvlášť.

| Dôvod | Slovensky | English |
|---|---|---|
| `empty` | prázdna bunka | empty cell |
| `text` | nie je to číslo | not a number |
| `zero` | nula nemá prvú platnú číslicu | zero has no leading digit |
| `date` | dátum alebo čas | date or time |
| `format_conflict` | iný zápis čísla než zvyšok stĺpca | number format differs from the rest of the column |
| `boolean` | logická hodnota | true/false value |
| `error` | chyba z Excelu | spreadsheet error |
| `formula_no_value` | vzorec bez uloženého výsledku | formula without a stored result |

## 4. Štatistiky

n = počet hodnôt v teste, O_i = pozorovaná početnosť, P_i = očakávaný podiel, E_i = n·P_i, p̂_i = O_i/n, k = počet tried. Nič sa nezaokrúhľuje pred zobrazením.

### 4.1 Chí-kvadrát test dobrej zhody
χ² = Σ (O_i − E_i)² / E_i, z **početností**, nie z percent; df = k − 1, lebo z dát sa neodhaduje žiadny parameter.

| Test | df | Kritická hodnota pre α = 0,05 |
|---|---|---|
| `first` | 8 | 15,507313 |
| `second` | 9 | 16,918978 |
| `first2` | 89 | 112,021986 |

p = Q(df/2, χ²/2), kde Q je regularizovaná horná neúplná gama funkcia. Výsledok je významný, ak p < 0,05. Test predpokladá nezávislé pozorovania. Pri matematických postupnostiach a pri úplných zoznamoch (všetky krajiny sveta) to neplatí doslova a p-hodnota je len orientačná. Mocniny 2 preto dávajú p takmer 1: sedia lepšie než náhodný výber. **Vyššia p-hodnota neznamená lepšie dáta.**

### 4.2 MAD
MAD = (1/k) · Σ |p̂_i − P_i|.

| Test | Blízka zhoda `close` | Prijateľná `acceptable` | Hraničná `marginal` | Nezhoda `nonconforming` |
|---|---|---|---|---|
| `first` | ≤ 0,006 | ≤ 0,012 | ≤ 0,015 | > 0,015 |
| `second` | ≤ 0,008 | ≤ 0,010 | ≤ 0,012 (sporné) | > 0,012 |
| `first2` | ≤ 0,0012 | ≤ 0,0018 | ≤ 0,0022 | > 0,0022 |

Hranica patrí do lepšej kategórie [V]. Hranice sú empirické [E], pripisované Nigrinimu (2012, tabuľka 7.1), nie matematicky odvodené.

**Sporná hranica 0,012 pri druhej číslici.** Appka používa 0,012, uložené ako jedna konštanta.
- 0,012 uvádzajú balíky `benford_py` (`constants.py`) a `pybenford` (README). Podľa výsledku vyhľadávania ju má aj tabuľka v článku arXiv:2309.06965; samotný článok sa otvoriť nedal.
- 0,011 má R balík `benford.analysis` (`internal.functions-new-code-2.R`), overené v kóde na GitHube aj v zrkadle CRAN.
- **Kniha samotná overená nebola.** Zhoda dvoch balíkov nie je nezávislý dôkaz, môžu preberať jeden od druhého. Autor práce by mal tabuľku 7.1 pozrieť v knihe a citovať ju priamo.
- Rozdiel zasiahne len MAD v intervale (0,011; 0,012] a len druhú číslicu, nie hlavný záver.

**MAD závisí od veľkosti vzorky nepriamo.** Aj dáta, ktoré zákon presne spĺňajú, majú náhodou MAD približne

MAD₀(n) = (1/k) · Σ √(2·P_i·(1 − P_i) / (π·n)) = c/√n, kde c je 0,2348 (`first`), 0,2389 (`second`), 0,0793 (`first2`).

Appka ju ukazuje v podrobnostiach ako „MAD čakané len náhodou pri tomto n“. Je to normálna aproximácia; simulácia pre n = 1000 dala 0,00743, vzorec 0,00743.

**Druhá číslica je slabý test.** Aj úplne rovnomerné druhé číslice (každá 10 %) majú MAD len 0,0094, čo je kategória „prijateľná zhoda“. Kategória MAD tu preto rovnomerné číslice neodhalí; pri n = 1000 ich neodhalí ani chí-kvadrát (11,85; p = 0,222).

### 4.3 Odchýlka jednotlivých číslic
- Rozdiel v percentuálnych bodoch: 100 · (p̂_i − P_i). Pomer: O_i / E_i.
- z_i = (|p̂_i − P_i| − c) / √(P_i(1 − P_i)/n), kde c = 1/(2n), ak je menšie než |p̂_i − P_i|, inak 0. Znamienko z je znamienko rozdielu.
- Testuje sa k číslic naraz, preto **Bonferroniho oprava**: p_i = min(1, k · Q(1/2, z_i²/2)). Druhý člen je dvojstranná p-hodnota normálneho rozdelenia.
- Číslica je **nápadná** (`flag` `high` alebo `low`), ak p_i < 0,05 a n dosiahlo minimum z časti 6.

| Test | Nápadná, ak \|z\| > |
|---|---|
| `first` | 2,772921 |
| `second` | 2,807034 |
| `first2` | 3,452433 |

Bonferroni je prísnejší než nutné, no má jednu pevnú hranicu, ktorá sa dá nakresliť aj vysvetliť. Vplyvom aproximácie je pri `first2` a najmenšom n podiel falošných označení o málo vyšší: 6,7 % namiesto 5 %. Zoznam sa zoraďuje podľa |z|. V rozhraní sa volá „nápadné číslice“, nie „podozrivé“.

### 4.4 Kolmogorovov-Smirnovov test
Nepoužíva sa. Bežné kritické hodnoty sú pre spojité rozdelenie a na číslice sú konzervatívne; chí-kvadrát je pre triedy priamočiary.

## 5. Výpočet p-hodnoty v JavaScripte

Q(a, x), a = df/2, x = χ²/2:
- x ≤ 0 → 1,
- x < a + 1 → 1 − P(a, x), kde P sa počíta radom,
- inak reťazový zlomok Lentzovou metódou,
- ln Γ Lanczosovou aproximáciou (g = 7, 9 koeficientov). Faktor `exp(a·ln x − x − lnΓ(a))` sa počíta v logaritmoch.

Vzorová implementácia je v `tests/reference/crosscheck.mjs`; najväčšia relatívna chyba na referenčnej tabuľke je 3,3e-14. **Požiadavka:** relatívna chyba ≤ 1e-8 pre p ≥ 1e-300, pod tým smie vyjsť 0. Horný chvost sa nesmie počítať ako 1 − P, keď x ≥ a + 1.

| df | χ² | p |
|---|---|---|
| 8 | 8 | 0,433470120 |
| 8 | 30 | 2,113785e-4 |
| 8 | 1300 | 2,350615e-275 |
| 9 | 30 | 4,387218e-4 |
| 89 | 30 | 0,9999999994 |
| 89 | 89 | 0,480062978 |
| 89 | 150 | 5,645606e-5 |
| 89 | 1300 | 3,152898e-214 |

**Zobrazenie:** p < 0,0001 ako „< 0,0001“, nikdy „0“; p > 0,9999 ako „> 0,9999“; inak 4 desatinné miesta. Hodnota tesne pod 0,05 dostane toľko miest, aby sa nezaokrúhlila na 0,05 (0,04996, nie 0,0500). χ² na 3 miesta, MAD na 5, z na 2, podiely na 1 percentuálne miesto. Kategória sa určuje z nezaokrúhlenej hodnoty.

## 6. Koľko dát treba

| Test | Minimum n | Odporúčané n | Pôvod minima |
|---|---|---|---|
| `first` | 110 | 1000 | E pre číslicu 9 ≥ 5 |
| `second` | 59 | 2000 | E pre číslicu 9 ≥ 5 |
| `first2` | 1146 | 3000 | E pre dvojicu 99 ≥ 5 |

Minimum je bežné pravidlo očakávanej početnosti aspoň 5 [E], n ≥ 5/min(P_i). Odporúčané n je zo simulácie [V]: 95 % vzoriek z presne benfordovských dát sa od neho zmestí do „prijateľnej zhody“ podľa MAD.

**Pod minimom** sa ukáže graf a tabuľka, záver testu je `too_few`, číslice sa neoznačujú, `chi2.reliable = false` a pri p je „orientačne, málo dát“. Rovnakú výhradu má všade, kde sa ukazuje, aj pásmo MAD: „{level} (orientačne, málo dát)“ / „{level} (approximate, too few data)“, napríklad „nezhoda (orientačne, málo dát)“. Bez nej by pásmo zavádzalo: v simulácii (20 000 vzoriek presne podľa zákona, `mad_small_n.py`) dostala prvá číslica pásmo „nezhoda“ v 98 % vzoriek pri n = 60, v 84 % pri n = 130 a v 0,1 % pri n = 1000. Pri n = 0 sa pásmo neukazuje. Medzi minimom a odporúčaným n sa hodnotí normálne s upozornením `small_sample` (podľa testu `first`).

## 7. Jeden celkový záver

Hlavný záver určuje **prvá číslica**. Rovnakým pravidlom sa so svojimi hranicami hodnotí každý test zvlášť. Podmienky sa skúšajú zhora, prvá splnená platí:

| Poradie | Podmienka | Kód |
|---|---|---|
| 1 | n < minimum testu | `too_few` |
| 2 | MAD `close` alebo `acceptable` a p ≥ 0,05 | `consistent` |
| 3 | MAD `close` alebo `acceptable` a p < 0,05 | `small_deviation` |
| 4 | MAD `marginal` alebo `nonconforming` a p ≥ 0,05 | `inconclusive` |
| 5 | MAD `marginal` a p < 0,05 | `small_deviation` |
| 6 | MAD `nonconforming` a p < 0,05 | `deviation` |

Úvaha: MAD hovorí, **aká veľká** odchýlka je, chí-kvadrát, **či by bola pri náhodnom výbere zo zákona nezvyčajná**. „Výrazná odchýlka“ potrebuje oboje.

`conflict = true` v riadkoch 3 a 4, teda keď testy ukazujú opačne. Text riadkov 3 a 4 spor vysvetľuje.

**Doplnkové vety.** Záver nemenia, iba sa pripoja:
- **Lokálna odchýlka:** ak hlavný záver nie je `deviation` ani `too_few` a test `second` alebo `first2` má dosť dát, p < 0,025 a zároveň buď záver `deviation`, alebo aspoň jednu nápadnú číslicu. Hranica 0,025 je 0,05 delené dvoma testami. Dôvod: priemer cez 90 dvojíc rozriedi odchýlku sústredenú v pár z nich (pozri ukážku `faktury`).
- **Vhodnosť:** ak platí niektoré upozornenie z časti 8 označené „pravdepodobne nevhodné“. Zobrazí sa **pred** záverom.

### 7.1 Ako sa pravidlo správa (simulácia, 20 000 opakovaní)

Podiel záverov pre prvú číslicu:

| Dáta | n | consistent | small_deviation | inconclusive | deviation |
|---|---|---|---|---|---|
| presne podľa zákona | 110 | 3 % | 0 % | 92 % | 5 % |
| presne podľa zákona | 300 | 36 % | 0 % | 59 % | 5 % |
| presne podľa zákona | 1000 | 95 % | 5 % | 0 % | 0 % |
| presne podľa zákona | 5000 | 95 % | 5 % | 0 % | 0 % |
| 20 % čísel má rovnomerné číslice | 300 | 10 % | 0 % | 57 % | 32 % |
| 20 % čísel má rovnomerné číslice | 1000 | 16 % | 50 % | 1 % | 34 % |
| 20 % čísel má rovnomerné číslice | 5000 | 0 % | 97 % | 0 % | 3 % |
| všetky číslice rovnomerné | 110 | 0 % | 0 % | 0 % | 100 % |

Pri malých vzorkách teda záver často nie je možný ani pre dokonalé dáta a približne 5 % z nich dostane falošnú odchýlku. To je vlastnosť hladiny 0,05, nie chyba appky.

### 7.2 Texty záverov

| Kód | Slovensky | English |
|---|---|---|
| `too_few` | Na spoľahlivé vyhodnotenie je málo čísel. Použiteľné čísla: {n}, potrebné minimum: {min}. | There are too few numbers for a reliable result. Usable numbers: {n}; minimum needed: {min}. |
| `consistent` | Prvé číslice sú v súlade s Benfordovým zákonom. Rozdiely sú malé a dajú sa vysvetliť náhodou. | The first digits are consistent with Benford's law. The differences are small and can be explained by chance. |
| `small_deviation` | Prvé číslice sa od Benfordovho zákona mierne odchyľujú. Odchýlka je malá, ale náhodou sa dá vysvetliť len ťažko. | The first digits deviate slightly from Benford's law. The deviation is small but not easily explained by chance. |
| `inconclusive` | Výsledok nie je jednoznačný. Rozdiely vyzerajú väčšie, ale pri tomto počte čísel môžu byť náhodné. | The result is inconclusive. The differences look larger, but with this many numbers they may be due to chance. |
| `deviation` | Prvé číslice sa od Benfordovho zákona výrazne odchyľujú. Oplatí sa pozrieť, prečo. | The first digits deviate clearly from Benford's law. It is worth finding out why. |

| Veta | Slovensky | English |
|---|---|---|
| Stála, pri každom závere okrem `too_few` | Odchýlka nie je dôkaz podvodu a zhoda nie je dôkaz pravosti údajov. | A deviation is not proof of fraud, and agreement is not proof that the data are genuine. |
| Vhodnosť, pred záverom | Tento typ dát sa Benfordovým zákonom pravdepodobne riadiť nemá, preto záver berte s rezervou. | This kind of data probably should not be expected to follow Benford's law, so treat the result with caution. |
| Lokálna odchýlka | Doplnkové testy ukazujú odchýlku: {testy}. Pozrite si v nich číslice s najväčším rozdielom. | Additional tests show a deviation: {tests}. Look at their digits with the largest differences. |
| Spor, riadok 3 | Pri veľkom počte čísel test zachytí aj rozdiel, ktorý môže byť v praxi nepodstatný. | With many numbers, the test detects even differences that may not matter in practice. |
| Spor, riadok 4 | Pri malom počte čísel vychádza MAD vyššie aj čistou náhodou. Pomôže viac údajov. | With few numbers, MAD comes out higher by chance alone. More data would help. |

**Ktorá veta o spore platí.** „Pri veľkom počte“ len pri `small_deviation`, n ≥ 1000 a prázdnom zozname lokálnych odchýlok. „Pri malom počte“ len pri `inconclusive` a n < 1000. V zvyšných prípadoch: „Veľkosť odchýlky (MAD) a test náhody (chí-kvadrát) tu ukazujú rôznym smerom.“ / „The size of the deviation (MAD) and the test of chance (chi-square) point in different directions here.“ Pri lokálnej odchýlke by veta o nepodstatnom rozdiele zľahčovala práve to, na čo má ďalšia veta upozorniť (ukážka `faktury`).

**Poradie.** Vhodnosť, záver, spor, lokálna odchýlka, stála veta. Pri `too_few` sa po závere nepridáva nič.

**Prečo „doplnkové testy“ a nie „aj inde“.** Lokálna odchýlka sa hlási aj pri hlavnom závere `consistent`, keď inde žiadna odchýlka nie je. Doplnkový test tiež môže mať odchýlku bez jedinej nápadnej číslice: druhé číslice s početnosťami 40, 27, 22, 29, 45, 27, 31, 25, 19, 35 majú p = 0,0238 a MAD 0,0210, no po Bonferroniho oprave nie je nápadná žiadna.

**Záver jednotlivého testu.** Pri `consistent`, `small_deviation` a `deviation` sa podmet „Prvé číslice“ / „The first digits“ nahradí:

| Test | Slovensky | English |
|---|---|---|
| `second` | Druhé číslice | The second digits |
| `first2` | Prvé dve číslice | The first two digits |

Zvyšok vety sa nemení a texty `too_few` a `inconclusive` sú pre všetky testy rovnaké, `{min}` patrí danému testu.

### 7.3 Povolené a zakázané formulácie

| Zakázané | Namiesto toho |
|---|---|
| podvod, falšované, zmanipulované, podozrivé | odchyľuje sa, nápadné, oplatí sa preveriť |
| dáta sú pravé, v poriadku, prešli testom | sú v súlade so zákonom |
| dokázali sme zhodu; zákon platí | odchýlka sa nenašla |
| chí-kvadrát povie, či odchýlku spôsobila náhoda | chí-kvadrát povie, či by taká odchýlka bola pri náhodnom výbere nezvyčajná |
| p je pravdepodobnosť, že dáta zákonu zodpovedajú | p je pravdepodobnosť aspoň takej odchýlky, **ak by** dáta zákon spĺňali |
| p = 0 | p < 0,0001 |
| súbor A je pravdivejší než B, lebo má vyššie p | A má pri podobnom n menšiu odchýlku (MAD) než B |
| odchýlku spôsobilo… | možné vysvetlenia sú… |

Slová zo zakázaného stĺpca sa smú objaviť iba v stálej vete a vo vysvetlení, čo zákon nedokazuje.

## 8. Vhodnosť dát (heuristika)

**Všetky prahy sú naša voľba [V]**, nie štatistický test. V rozhraní pri nich má byť „orientačná kontrola“. Upozornenie nikdy nezastaví výpočet ani nezmení kód záveru. Okrem `small_sample`, `low_expected` a `many_excluded` sa hodnotia od 20 platných čísel.

| Kód | Podmienka | Pravdepodobne nevhodné |
|---|---|---|
| `narrow_range` | 90 % rozpätie < 1,5 rádu | áno |
| `sequential` | len celé čísla a (≥ 90 % susedných rozdielov je rovnakých a nenulových, alebo ≥ 95 % hodnôt je rôznych a max − min + 1 ≤ 1,1·n) | áno |
| `same_length` | len celé čísla a ≥ 95 % má rovnaký počet číslic, aspoň 5 | áno |
| `years` | len celé čísla a ≥ 95 % je v 1800–2100 | áno |
| `leading_zeros` | ≥ 5 % všetkých platných hodnôt je v texte zapísaných ako celé číslo začínajúce nulou (`01001`); číselná bunka XLSX úvodnú nulu mať nemôže | áno |
| `duplicates` | jedna hodnota tvorí ≥ 10 %, alebo rôznych hodnôt je < 25 % | nie |
| `price_endings` | ≥ 30 % hodnôt končí na ,99, ,95 alebo ,9 | nie |
| `mixed_signs` | kladných aj záporných je aspoň po 10 % | nie |
| `small_sample` | 0 < n < 1000 pre prvú číslicu | nie |
| `low_expected` | dáta majú aspoň jedno platné číslo a niektorý test má n < minimum, aj n = 0; parameter je zoznam testov | nie |
| `many_excluded` | vyradené neprázdne bunky tvoria ≥ 10 % neprázdnych | nie |

**90 % rozpätie** = 95. percentil − 5. percentil hodnôt log10|x|, s lineárnou interpoláciou medzi poradiami (n − 1)·q. log10|x| = `exp10` + log10(signifikand), takže veľké čísla nepretečú. Percentily sú lepšie než max/min, ktoré pokazí jediná odľahlá hodnota.

**Prečo 1,5.** Pre presne lognormálne dáta vyšlo najväčšie možné MAD prvej číslice: rozpätie 1,0 rádu 0,0228; 1,25 rádu 0,0082; **1,5 rádu 0,0023**; 2,0 rádu 0,0001 (`lognormal_spread.py`). Od 1,5 rádu je teda vplyv samotnej šírky malý. Iné tvary rozdelenia sa môžu správať inak.

Umelé minimum alebo maximum (faktúry nad 100 €) appka spoľahlivo nespozná; má sa naň opýtať vo vysvetlení.

| Kód | Slovensky | English |
|---|---|---|
| `narrow_range` | Čísla sú si veľkosťou podobné. Zákon zvyčajne potrebuje rozsah cez viac rádov. | The numbers are similar in size. The law usually needs a range over several orders of magnitude. |
| `sequential` | Vyzerá to na poradové čísla. Tie zákonu zvyčajne nezodpovedajú. | These look like sequential numbers, which usually do not follow the law. |
| `same_length` | Takmer všetky čísla majú rovnaký počet číslic. Môže ísť o kódy alebo identifikátory. | Almost all numbers have the same length. They may be codes or identifiers. |
| `years` | Vyzerá to na letopočty. | These look like calendar years. |
| `leading_zeros` | Niektoré hodnoty začínajú nulou. Môže ísť o PSČ alebo iné kódy. | Some values start with zero. They may be postal or other codes. |
| `duplicates` | Niektoré hodnoty sa veľa opakujú. | Some values repeat a lot. |
| `price_endings` | Veľa čísel končí ako ceny typu 9,99. Také ceny určuje obchodník, nie prirodzený rast. | Many numbers end like prices such as 9.99, which are chosen rather than arising naturally. |
| `mixed_signs` | Sú tu kladné aj záporné čísla. Zvážte ich vyhodnotenie osobitne. | There are both positive and negative numbers. Consider analysing them separately. |
| `small_sample` | Čísel je menej než 1000, náhoda má na výsledok väčší vplyv. | There are fewer than 1000 numbers, so chance has a larger effect. |
| `low_expected` | Pre niektoré testy je málo čísel: {testy}. | Too few numbers for some tests: {tests}. |
| `many_excluded` | Vyradená je aspoň desatina neprázdnych buniek. Skontrolujte výber stĺpca. | At least a tenth of the non-empty cells were excluded. Check the selected column. |

### 8.1 Postupnosť vo vysvetlení zákona
Vysvetlenie ukazuje postupnosť (1 + r)^i pre i = 0…499. Podiely sa od zákona líšia z **dvoch** rôznych príčin (`growth_rates.py`, MAD > 0,012):

| Tempo r | Rozsah v rádoch | MAD | Príčina |
|---|---|---|---|
| 0,1–0,4 %; 0,6–0,8 % | 0,2 až 1,7 | 0,024 až 0,155 | malý rozsah |
| 39 % | 71 | 0,0250 | po 7 krokoch narastie takmer presne o 1 rád |
| 52 % | 91 | 0,0319 | po 11 krokoch o 2 rády |
| 54 % | 94 | 0,0151 | po 16 krokoch o 3 rády |
| 78 % | 125 | 0,0160 | po 4 krokoch o 1 rád |
| 93 % | 143 | 0,0298 | po 7 krokoch o 2 rády |

Spomedzi celých percent 1–100 sú to všetky. Veta o pomalom raste sa preto smie zobraziť len pri MAD > 0,012 a rozsahu pod 5 rádov. Pri MAD > 0,012 a väčšom rozsahu patrí iná veta:
- SK: „Pri tomto tempe sa prvé číslice po niekoľkých krokoch takmer presne opakujú, preto sa podiely od zákona líšia, hoci čísla prešli mnohými rádmi.“
- EN: “At this rate the first digits repeat almost exactly after a few steps, so the shares differ from the law even though the numbers span many orders of magnitude.”

Pri tempe r = 10^(p/q) − 1 s celými p, q sa číslice opakujú presne a zákon neplatí ani v limite; pri ostatných tempách v limite platí [D].

## 9. Porovnanie súborov
- Pri každom súbore n, MAD, **MAD₀(n)**, chí-kvadrát, p a záver. Nezoraďovať predvolene podľa p.
- MAD je priamo porovnateľné len pri podobnom n. Ak je najväčšie n aspoň dvojnásobok najmenšieho, zobraziť: „Súbory majú rôzny počet čísel. Menší súbor máva vyššie MAD aj náhodou a χ² pri rovnakej odchýlke rastie s počtom čísel.“ / „The files differ in size. A smaller file tends to have a higher MAD by chance alone, and for the same deviation χ² grows with the number of values.“ Prah je naša voľba.
- Spoločný graf má na osi podiely, nie počty.
- Appka netestuje, či sa dva súbory líšia medzi sebou, a nesmie to tvrdiť.
- Pri mnohých súboroch približne jeden z 20 benfordovských vyjde s p < 0,05 náhodou.

## 10. Ukážkové datasety

Súbory sú v `tests/reference/datasets/`. Generátory používajú len sčítanie, násobenie a zaokrúhlenie nadol, preto Python aj JavaScript dávajú rovnaké súbory (kontroluje sa SHA-256). Semienko 20250101 bolo zvolené vopred a po výsledkoch sa nemenilo.

| Súbor | Obsah | Pôvod |
|---|---|---|
| `mocniny` | 2^1 až 2^1000 | matematická postupnosť |
| `fibonacci` | F1 až F1000 | matematická postupnosť |
| `obyvatelstvo` | počet obyvateľov 217 krajín a území, 2023 | **skutočné**, zdroj nižšie |
| `platby` | 3000 súm: 100 · súčin ôsmich náhodných činiteľov z ⟨0,3; 2) | **simulované** |
| `faktury` | 3000 súm ako `platby` a 150 súm medzi 475,00 a 499,99 | **simulované**, umelé nahromadenie pod 500 |
| `nahodne` | 2000 náhodných celých čísel 1–9999 | **simulované** |
| `vysky` | 1000 výšok v cm okolo 172, sm. odchýlka 9 | **simulované** |
| `poradie` | 100001 až 101500 | poradové čísla |

Prvá číslica a celkový záver:

| Súbor | n | χ² | p | MAD | Kategória | Záver |
|---|---|---|---|---|---|---|
| `mocniny` | 1000 | 0,159 | > 0,9999 | 0,00068 | `close` | `consistent` |
| `fibonacci` | 1000 | 0,169 | > 0,9999 | 0,00082 | `close` | `consistent` |
| `obyvatelstvo` | 217 | 7,608 | 0,4726 | 0,01521 | `nonconforming` | `inconclusive` |
| `platby` | 3000 | 3,298 | 0,9143 | 0,00236 | `close` | `consistent` |
| `faktury` | 3150 | 89,665 | < 0,0001 | 0,01140 | `acceptable` | `small_deviation` + lokálna odchýlka |
| `nahodne` | 2000 | 819,533 | < 0,0001 | 0,05879 | `nonconforming` | `deviation` + vhodnosť |
| `vysky` | 1000 | 2321,928 | < 0,0001 | 0,15533 | `nonconforming` | `deviation` + vhodnosť |
| `poradie` | 1500 | 3482,892 | < 0,0001 | 0,15533 | `nonconforming` | `deviation` + vhodnosť |

Druhá číslica a prvé dve číslice:

| Súbor | n | χ² druhá | MAD druhá | Záver | χ² prvé dve | MAD prvé dve | Záver |
|---|---|---|---|---|---|---|---|
| `mocniny` | 997 | 0,509 | 0,00186 | `consistent` | 5,528 | 0,00061 | `too_few` |
| `fibonacci` | 994 | 0,585 | 0,00197 | `consistent` | 6,645 | 0,00064 | `too_few` |
| `obyvatelstvo` | 217 | 18,097 | 0,02179 | `deviation` | 101,022 | 0,00599 | `too_few` |
| `platby` | 3000 | 14,139 | 0,00628 | `consistent` | 77,105 | 0,00130 | `consistent` |
| `faktury` | 3150 | 31,147 | 0,00902 | `small_deviation` | 349,238 | 0,00198 | `small_deviation` |
| `nahodne` | 1998 | 16,928 | 0,00828 | `small_deviation` | 929,266 | 0,00604 | `deviation` |
| `vysky` | 1000 | 2295,433 | 0,12434 | `deviation` | 10916,701 | 0,01930 | `too_few` |
| `poradie` | 1500 | 11033,499 | 0,17606 | `deviation` | 34738,287 | 0,02130 | `deviation` |

Čo sa dá na ukážkach vysvetliť:
- **`obyvatelstvo`:** MAD 0,0152 je tesne nad hranicou nezhody, no pri 217 číslach sa náhodou čaká 0,0159. Kategória MAD sama by tu zavádzala. Druhá číslica má p = 0,034; pri troch testoch na tých istých dátach je jeden taký výsledok bežný, preto sa lokálna odchýlka (p < 0,025) nehlási.
- **`faktury`:** nápadné sú presne dvojice 47, 48 a 49. MAD to spriemeruje, chí-kvadrát a z-skóre nie.
- **`nahodne`:** rozsah je takmer 4 rády podľa max/min, 90 % rozpätie však len 1,29.

**Zdroj `obyvatelstvo`:** World Bank, World Development Indicators, Population, total (SP.POP.TOTL), licencia CC BY 4.0; balík DataHub `datasets/population`, revízia `13c7dcdece37ddbdbe4272c92a9b16d237ce1c34`. Úprava: rok 2023, bez 48 súhrnných skupín (regióny, príjmové skupiny, svet). Zdroj a licenciu treba uviesť v appke aj v práci. Licencia je podľa README balíka, na stránke Svetovej banky overená nebola.

### Ukážky návrhu Výprava

Desať stĺpcov z Excelu autora práce, `src/navrhy/3-vyprava/ukazky/priklady.xlsx`. Pôvodný zdroj a licencia zatiaľ nie sú uvedené. Hodnoty χ² sa zhodujú s tými, ktoré autor vypočítal v Exceli.

| `id` | Obsah | n | χ² | p | MAD | Kategória | Záver |
|---|---|---|---|---|---|---|---|
| `obce-obyvatelia` | Obyvatelia obcí SR (2021) | 2926 | 15,186 | 0,0556 | 0,00585 | `close` | `consistent` |
| `obce-vyska` | Nadmorská výška obcí SR (2021) | 2938 | 423,250 | < 0,0001 | 0,03399 | `nonconforming` | `deviation` |
| `toky` | Dĺžky vodných tokov SR | 1428 | 1051,260 | < 0,0001 | 0,07241 | `nonconforming` | `deviation` |
| `krajiny-rozloha` | Rozlohy krajín (2023) | 197 | 3,581 | 0,8928 | 0,01330 | `marginal` | `inconclusive` |
| `krajiny-hdp` | HDP krajín (2025) | 189 | 9,044 | 0,3386 | 0,01624 | `nonconforming` | `inconclusive` |
| `krajiny-vek` | Priemerná dĺžka života | 201 | 989,558 | < 0,0001 | 0,17646 | `nonconforming` | `deviation` |
| `firmy-trzby` | Tržby firiem S&P 500 (2026) | 499 | 5,786 | 0,6712 | 0,00888 | `acceptable` | `consistent` |
| `volby-usa` | Voľby v USA (2020) | 3155 | 25,877 | 0,0011 | 0,00753 | `acceptable` | `small_deviation` |
| `faktury-mzp` | Faktúry ministerstva (2025) | 1557 | 26,166 | 0,0010 | 0,01128 | `acceptable` | `small_deviation` |
| `faktury-ruvz` | Faktúry RÚVZ Rožňava (2026) | 208 | 24,290 | 0,0020 | 0,02674 | `nonconforming` | `deviation` |

Autorov Excel rozhoduje len podľa chí-kvadrátu, appka aj podľa veľkosti rozdielu (MAD). Preto sú `volby-usa` a `faktury-mzp` v appke malá odchýlka a `krajiny-rozloha` a `krajiny-hdp` nejednoznačné.

## 11. Referenčné hodnoty

| Časť `reference.json` | Obsah |
|---|---|
| `probabilities`, `chi2Critical05`, `zCritical05Bonferroni`, `madLimits`, `minN` | konštanty |
| `chi2Sf` | 54 p-hodnôt pre df 8, 9, 89 |
| `parse`, `doubles`, `columns`, `resolution` | čítanie čísel, číslice, formát stĺpca, krátke čísla |
| `vectors` | početnosti a celý výsledok testu |
| `states` | kódy záverov na presných hraniciach |
| `heuristics`, `edgeInputs` | upozornenia a hraničné vstupy |
| `datasets` | početnosti a výsledky ukážok |

| Veličina | Tolerancia |
|---|---|
| podiely P_i, MAD | 1e-12 absolútne |
| χ² | 1e-9 relatívne |
| z, 90 % rozpätie | 1e-9 absolútne |
| p | 1e-8 relatívne pre p ≥ 1e-300 |
| početnosti, číslice, kódy | presná zhoda |

| Test | Početnosti | χ² | p | MAD | Záver |
|---|---|---|---|---|---|
| `first` | 301, 176, 125, 97, 79, 67, 58, 51, 46 | 0,0024 | > 0,9999 | 0,000101 | `consistent` |
| `first` | 9× 100 | 361,5285 | 3,13e-73 | 0,059717 | `deviation` |
| `first` | 303030, 175091, 124939, 96910, 79181, 66947, 57992, 51153, 44757 | 40,8454 | 2,228e-6 | 0,000445 | `small_deviation` |
| `second` | 10× 100 | 11,8526 | 0,2217 | 0,009406 | `consistent` |

Tretí riadok ukazuje vplyv veľkého n: rozdiel 0,2 percentuálneho bodu je pri milióne čísel štatisticky významný, no nepatrný.

| Hraničný vstup | Použité | Vyradené | Záver |
|---|---|---|---|
| prázdny súbor | 0 | 0 | `too_few`, hodnoty testov `null` |
| `42` | 1 | 0 | `too_few` |
| `0`, `0.0`, `0` | 0 | 3× `zero` | `too_few` |
| `0.00123`; `1e-7`; `999.99` (každé samostatne) | 1 | 0 | `too_few`, prvá číslica 1; 1; 9 |
| 10^−5 až 10^15 | 21 | 0 | `too_few`, 21× číslica 1 |

**Overenie jadra appky (režim B).** Na nových vstupoch mimo `reference.json` sa kód a referencia zhodli: 67 323 náhodných zápisov v oboch formátoch, 8 000 stĺpcov na rozpoznanie formátu, 44 993 čísel double, 620 náhodných rozdelení početností vo všetkých troch testoch a 15 celých ciest od súboru po záver.

**Spustenie:** `pip install -r requirements.txt`, potom `python3 generate.py`, `node crosscheck.mjs`, `python3 simulate.py`. `generate.py` skončí chybou, ak sa ručne napísané očakávania nezhodujú s výpočtom. `crosscheck.mjs` prepočíta štatistiky a datasety nezávisle v JavaScripte. Pravidlá čítania textu, heuristiky a záverov majú len jednu referenčnú implementáciu a kontrolujú ich ručné očakávania.

## 12. Názvy v SPEC.md a v referenciách

SPEC.md preberá kódy z tohto dokumentu. `reference.json` má v niektorých poliach vlastné názvy: `verdict.state` je `verdict.code`, `suitabilityWarning` je `params.unsuitable`, `extraDeviationIn` je `params.alsoIn`, `counts.tooShort` je `skipped`, `madExpectedByChance` je `mad.expectedByChance`.

## 13. Čo zostalo neoverené
- Tabuľka 7.1 v Nigrini (2012), vrátane hranice pre druhú číslicu. Ostatné hranice súhlasia v zdrojovom kóde `benford.analysis` aj `benford_py`.
- Pravidlo „očakávaná početnosť aspoň 5“ a tvar z-testu s opravou na spojitosť sú bežná prax; k pôvodným zdrojom sa v tomto prostredí nedalo dostať.
- Licencia dát Svetovej banky priamo u zdroja.
- Prahy označené [V] nie sú overené na väčšej zbierke skutočných dát.

**Literatúra** (bibliografické údaje pred citovaním skontrolovať):
- Newcomb, S. (1881). Note on the frequency of use of the different digits in natural numbers. *American Journal of Mathematics*, 4, 39–40.
- Benford, F. (1938). The law of anomalous numbers. *Proceedings of the American Philosophical Society*, 78, 551–572.
- Hill, T. P. (1995). A statistical derivation of the significant-digit law. *Statistical Science*, 10, 354–363.
- Nigrini, M. J. (2012). *Benford's Law: Applications for Forensic Accounting, Auditing, and Fraud Detection*. Wiley.
- Zdrojový kód: `carloscinelli/benford.analysis`, `milcent/benford_py`, `anirbanmukherjee2709/pybenford` (GitHub).
