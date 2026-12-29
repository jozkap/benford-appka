# Benfordov zákon: appka na kontrolu číslic

V mnohých skupinách čísel začína jednotkou asi 30 % hodnôt, ale deviatkou menej než 5 %. Hovorí o tom Benfordov zákon. Táto appka prečíta tvoj súbor s číslami, spočíta v ňom číslice a ukáže, či sa zákonu podobajú. Vznikla ako praktická časť práce SOČ.

Je v piatich návrhoch. Všetky počítajú rovnako, líšia sa vzhľadom a ovládaním. Texty sa dajú prepnúť do angličtiny.

## Ako ju spustiť

**Online:** otvor <https://jozkap.github.io/benford-appka/> a vyber si návrh. Nahrané súbory aj tu zostávajú v tvojom počítači.

**Bez internetu:** nič sa neinštaluje, stačí si appku stiahnuť.

1. Hore na stránke repozitára na GitHube klikni na **Code** a potom **Download ZIP**.
2. ZIP rozbaľ. Nestačí ho iba otvoriť, odkazy medzi stránkami by nefungovali.
3. V rozbalenom priečinku dvakrát klikni na `index.html`. Otvorí sa v prehliadači a vyberieš si návrh.

Môžeš otvoriť aj priamo niektorý súbor z priečinka `navrhy/`. **Každý návrh je jeden samostatný súbor**, takže ho môžeš poslať aj sám, napríklad porote. Má menej než 1 MB.

Najrýchlejšie appku spoznáš cez ukážkové dáta: stačí na niektoré kliknúť a výsledok sa hneď zobrazí.

## Päť návrhov

| Návrh | Ako funguje | Pre koho |
|---|---|---|
| **1 Rukopis**<br>`navrhy/1-rukopis.html` | Článok, ktorý sa napíše z tvojich dát. Najprv krátky záver a graf, zvyšok po kliknutí. | pre autora, ktorý výsledky vkladá do práce, a pre porotu |
| **2 Laboratórium**<br>`navrhy/2-laboratorium.html` | Tmavý panel s veľkým grafom. Po kliknutí sa zapnú všetky prístroje naraz. | pre toho, kto s dátami pracuje opakovane |
| **3 Výprava**<br>`navrhy/3-vyprava.html` | Sprievodca so štyrmi zastávkami. Dá sa v ňom nakresliť aj vlastný odhad. | pre toho, kto o zákone počuje prvý raz, a na živú ukážku |
| **4 Spis**<br>`navrhy/4-spis.html` | Spis s pečiatkou záveru. V podrobnostiach sú číslice zoradené od najväčšej odchýlky. | pre toho, kto chce vidieť konkrétne záznamy, napríklad vo faktúrach |
| **5 Porovnávač**<br>`navrhy/5-porovnavac.html` | Tabuľka, v ktorej je každý súbor jeden riadok. | pre toho, kto má veľa súborov |

| | |
|---|---|
| ![Rukopis: článok s grafom prvých číslic a riadkami na okraji](docs/obrazky/1-rukopis.webp) | ![Laboratórium: tmavý panel s grafom, tabuľkou a maticou číslic](docs/obrazky/2-laboratorium.webp) |
| ![Výprava: zastávka Čo vyšlo so záverom a grafom](docs/obrazky/3-vyprava.webp) | ![Spis: kartičky číslic zoradené podľa odchýlky](docs/obrazky/4-spis.webp) |
| ![Porovnávač: graf a tabuľka viacerých súborov](docs/obrazky/5-porovnavac.webp) | |

## Ako nahrať vlastný súbor

1. V časti s dátami vyber súbor alebo ho pretiahni do vyznačeného poľa. Funguje Excel (`.xlsx`, `.xlsm`), `.csv` a `.txt` do 50 MB. Čísla môžeš aj skopírovať z Excelu a vložiť. Starý `.xls` a súbory s heslom najprv ulož ako `.xlsx` bez hesla.
2. Appka ukáže, koľko čísel našla. **Skontroluj, či vybrala správny stĺpec.** Ak niečo nesedí, ukážku riadkov a ďalšie nastavenia nájdeš pod „Nesedí to? Upraviť“.
3. Klikni na **Vyhodnotiť**.

Súčtový riadok (napríklad „Spolu“) pred nahraním zmaž, inak sa započíta ako ďalšie číslo.

Hneď uvidíš krátky záver a graf prvých číslic. Vzorce, tabuľky, druhá číslica a všetky výpočty sú pod tlačidlom **Podrobné výsledky a výpočty**. Kliknutím na stĺpec grafu uvidíš riadky, z ktorých číslica pochádza. Výsledok sa dá uložiť ako obrázok PNG, tabuľka CSV alebo cez tlač ako PDF. Viac súborov sa dá porovnať.

## Čo znamená výsledok

Hlavný záver vychádza z prvých číslic. Druhá číslica a prvé dve číslice ho dopĺňajú.

| Záver | Čo to znamená |
|---|---|
| v súlade so zákonom | Rozdiely sú malé a dajú sa vysvetliť náhodou. |
| mierna odchýlka | Rozdiel je malý, ale náhodou sa dá vysvetliť len ťažko. |
| nejednoznačný výsledok | Rozdiely vyzerajú väčšie, ale pri tomto počte čísel môžu byť náhodné. |
| výrazná odchýlka | Rozdiel je veľký a náhodou sa dá vysvetliť len ťažko. Oplatí sa pozrieť, prečo. |
| málo čísel | Na spoľahlivý záver treba aspoň 110 čísel. |

**Odchýlka nie je dôkaz podvodu a zhoda nie je dôkaz pravosti údajov.** Častým dôvodom odchýlky je, že sa zákon na dané dáta vôbec nehodí.

V podrobnostiach sú dve hodnoty, z ktorých záver vzniká:

- **MAD** hovorí, aká veľká je priemerná odchýlka.
- **Chí-kvadrát a p-hodnota** hovoria, či by taká odchýlka bola pri náhodnom výbere nezvyčajná. Vyššia p-hodnota neznamená lepšie dáta.

Vzorce, hranice a zdroje sú v [docs/MATH.md](docs/MATH.md).

## Aké dáta sú vhodné

| Zvyčajne vhodné | Zvyčajne nevhodné |
|---|---|
| čísla od malých po veľmi veľké, napríklad počty obyvateľov alebo sumy platieb | čísla podobnej veľkosti, napríklad výšky ľudí |
| veličiny, ktoré vznikli rastom, násobením alebo spojením rôznych zdrojov | pridelené čísla: telefóny, PSČ, poradové čísla, letopočty |
| aspoň 1000 čísel | čísla s umelou hranicou, napríklad iba faktúry nad 100 € |

Od 110 do 999 čísel appka výsledok ukáže, ale upozorní, že náhoda má naň väčší vplyv. Na niektoré nevhodné dáta upozorní tiež. Je to len orientačná kontrola a umelú hranicu spoľahlivo nespozná.

## Súkromie

Súbory zostávajú v tvojom počítači. Appka tvoje súbory nikam neposiela a stránka má pripojenie na sieť zakázané. Dáta sa neukladajú, **po zatvorení alebo obnovení stránky ich treba nahrať znova**. Prehliadač si pamätá len zvolený jazyk.

## Ukážkové dáta

**Výprava** má desať ukážok z Excelu autora práce, všetky sú skutočné dáta: obyvatelia a nadmorská výška slovenských obcí, dĺžky vodných tokov, rozlohy, HDP a dĺžka života v krajinách, tržby firiem S&P 500, voľby v USA a dva súbory faktúr. Výsledky sú v [docs/MATH.md](docs/MATH.md), časť 10. **Pôvodný zdroj a licenciu treba ešte doplniť.** Odborné pojmy v podrobných výsledkoch majú vo Výprave vysvetlivku.

Ostatné štyri návrhy majú pôvodné ukážky. Skutočná je z nich iba prvá. Ostatné sú vypočítané alebo vymyslené počítačom a appka to pri nich uvádza.

| Ukážka | Pôvod | Čo ukazuje |
|---|---|---|
| Obyvateľstvo krajín (2023) | **skutočné dáta**, 217 krajín a území | nejednoznačný výsledok, čísel je málo |
| Mocniny čísla 2 | **vypočítané**, 2¹ až 2¹⁰⁰⁰ | takmer presná zhoda |
| Simulované platby | **vymyslené**, 3000 súm | súlad so zákonom |
| Simulované faktúry s hranicou 500 | **vymyslené**, 3000 súm a 150 zámerne pridaných tesne pod 500 | nápadné dvojice 47, 48 a 49 |
| Náhodné čísla 1 až 9999 | **vymyslené**, 2000 čísel | výrazná odchýlka |
| Simulované výšky ľudí v cm | **vymyslené**, 1000 výšok | nevhodné dáta |

Zdroj skutočných dát: World Bank, World Development Indicators, počet obyvateľov (SP.POP.TOTL), cez balík DataHub `datasets/population`, licencia CC BY 4.0. Vybraný je rok 2023 a vynechané sú súhrnné skupiny, napríklad svet a regióny. Ak tieto dáta použiješ v práci, uveď zdroj, licenciu aj túto úpravu.

Postup výmeny ukážok je v [docs/UKAZKY.md](docs/UKAZKY.md).

## Obmedzenia

**Čo ešte nikto nevyskúšal**

- Appka je overená len v prehliadači Chromium. Vo Firefoxe a Safari overená nebola.
- Úzka obrazovka je overená len ako zmenšené okno, nie na skutočnom telefóne.
- Nebola vyskúšaná s čítačkou obrazovky. Zo skutočného Excelu bol vyskúšaný jeden súbor s desiatimi hárkami.

**Na čo si dať pozor pri nahrávaní**

- Riadok „Spolu“ sa započíta ako číslo.
- Tabuľka bez názvov stĺpcov, ktorej prvý riadok obsahuje text a číslo od 1800 do 2100 (napríklad `Nitra; 1950`), sa môže prečítať tak, že prvý riadok sú názvy. Potom v ňom jedno číslo chýba. Opraví to vypnutie voľby „Prvý riadok obsahuje názvy stĺpcov“.

**Čo treba overiť pred citovaním v práci**

- Hranice MAD sa pripisujú knihe M. J. Nigriniho *Benford's Law* (2012). Priamo v knihe overené neboli.
- Pri druhej číslici sa zdroje v poslednej hranici líšia: 0,012 alebo 0,011. Appka používa 0,012. Hlavný záver to neovplyvní.
- Licencia dát World Bank je prevzatá z popisu balíka DataHub, priamo u Svetovej banky overená nebola.

**Čo výsledok nehovorí**

- Neodhalí podvod a nepotvrdí pravosť. Ukáže len, kde sa oplatí pozrieť bližšie.
- Aj z dát, ktoré zákon spĺňajú, vyjde približne každý dvadsiaty súbor náhodou s p < 0,05.

---

## Pre toho, kto upravuje kód

Na používanie appky nič z tejto časti netreba.

Treba Node.js 22 alebo novší. Projekt nemá žiadne závislosti, `npm install` sa nespúšťa. Nepoužíva premenné prostredia ani server. Appka sú obyčajné HTML súbory, GitHub Pages ich zverejňuje priamo z vetvy `main` po každom pushi.

Súbory v `navrhy/` sa neupravujú ručne, skladá ich build zo `src/`. Príkazy sa spúšťajú v hlavnom priečinku projektu:

| Príkaz | Čo urobí |
|---|---|
| `npm run build` | zloží všetkých päť návrhov |
| `node tools/build.mjs --only=4-spis` | zloží jeden návrh |
| `npm run check` | overí, že hotové súbory zodpovedajú zdrojom |
| `npm test` | spustí testy výpočtov a čítania súborov |
| `node tests/reference/crosscheck.mjs` | nezávisle prepočíta referenčné výsledky |

Testy v prehliadači potrebujú globálne nainštalovaný Playwright s Chromiom (vyskúšané s verziou 1.63). Príkazy sú pre terminál bash:

```
NODE_PATH="$(npm root -g)" npm run test:e2e -- spustenie.spec.js index.spec.js
NODE_PATH="$(npm root -g)" node tools/nahlady.cjs
```

Prvý spustí testy spustenia a rozcestníka, bez názvov súborov by spustil všetky. Druhý obnoví snímky návrhov v `index.html`, treba ho po zmene vzhľadu alebo ukážok. Obrázky v `docs/obrazky/` sú kópie týchto snímok a menia sa ručne.

### Štruktúra

| Cesta | Obsah |
|---|---|
| `index.html` | rozcestník, píše sa ručne |
| `navrhy/` | hotové návrhy |
| `src/core/` | spoločné výpočty, čítanie súborov, grafy a texty |
| `src/navrhy/` | vzhľad a ovládanie jednotlivých návrhov |
| `data/ukazky/` | ukážkové dáta štyroch návrhov; Výprava ich má v `src/navrhy/3-vyprava/ukazky/` |
| `tests/` | testy, testovacie súbory a referenčné hodnoty |
| `tools/` | build a snímky návrhov |
| `docs/` | dokumentácia |
| `.claude/` | nastavenie pomocných agentov, s ktorými appka vznikala; na spustenie netreba |

Dokumentácia: [SPEC.md](docs/SPEC.md) opisuje správanie, [MATH.md](docs/MATH.md) výpočty, [PLAN.md](docs/PLAN.md) priebeh stavby, [UKAZKY.md](docs/UKAZKY.md) výmenu ukážok a [NAVRH-NAVOD.md](docs/NAVRH-NAVOD.md) tvorbu návrhu.

### Licencie

- Písma majú licenciu SIL Open Font License 1.1: Source Serif 4 (Rukopis), IBM Plex Sans a Mono (Laboratórium), Baloo 2 a Nunito (Výprava), Oswald a Courier Prime (Spis). Texty licencií sú v `src/navrhy/<návrh>/fonts/` aj v hotových súboroch. Porovnávač používa písmo počítača.
- Dáta World Bank majú licenciu CC BY 4.0, pozri [Ukážkové dáta](#ukážkové-dáta).
- Samotný kód zatiaľ licenciu nemá.
