// Preklady (U-5). API: docs/SPEC.md, časť 6. Vety záverov, dôvodov a upozornení sú doslova z MATH.md, časti 3.4, 7.2, 8, 9.
//
//   BF.t('rows.total', { n: 5 })                         text podľa kľúča
//   BF.msg('warning', { code, params })                  text ku kódu; skupiny sú v GROUPS
//   BF.msg('verdict', { code: test.verdict, params: { testId: test.id, n: test.n } })
//                                                        záver jedného testu; minimum si doplní sám
//   BF.verdictText(dataset)                              celý záver { before, main, after }
//   BF.verdictPlain(dataset)                             krátky záver a obyčajná veta { code, short, text }
//   BF.addMessages({ sk: { 'ui.x': '…' }, en: { 'ui.x': '…' } })
//   BF.applyI18n(document)                               data-i18n, data-i18n-attr, <html lang>
//   BF.getLang(), BF.setLang('sk'|'en')                  jazyk; voľba sa ukladá do localStorage
//
// Zápis v texte: {meno} vloží parameter, {n|hodnota|hodnoty|hodnôt} tvar podľa čísla n.
// Slovenčina má tvary 1 | 2 až 4 | ostatné, angličtina 1 | ostatné. Celé čísla sa formátujú samé,
// ostatné treba odovzdať už cez BF.fmt. Parameter tests je pole TestId a vypíše sa menami testov.
// Medzi číslom a jednotkou (%, €, MB) je \u00a0, aby sa na konci riadka neroztrhli; stráži to unit test.
// Používateľa oslovujeme všade vykaním, ako MATH.md.
(function () {
  'use strict';
  const BF = globalThis.BF;

  const LANGS = ['sk', 'en'];
  const STORAGE_KEY = 'benford.lang';
  const GROUPS = ['verdict', 'verdictNote', 'mad', 'reason', 'warning', 'error'];
  const TEST_IDS = ['first', 'second', 'first2'];
  const MIN_N = { first: 110, second: 59, first2: 1146 }; // MATH.md, časť 6
  const LARGE_N = 1000; // MATH.md, 7.2: hranica viet o spore testov

  // kľúč: [slovensky, English]
  const TEXTS = {
    // Spoločné a navigácia
    'app.title': ['Benfordov zákon', "Benford's law"],
    'app.privacy': [
      'Súbory zostávajú vo vašom počítači, nikam sa neposielajú.',
      'Your files stay on your computer and are not sent anywhere.'],

    // Úvodná karta
    'intro.title': ['Čo je Benfordov zákon', "What is Benford's law"],
    'intro.look': [
      'Vezmite veľa čísel zo života, napríklad počty obyvateľov miest alebo sumy platieb. Pozrite sa iba na prvú číslicu každého z nich.',
      'Take many real-life numbers, such as city populations or payment amounts. Look only at the first digit of each.'],
    'intro.surprise': [
      'Jednotkou ich často začína asi 30 zo 100, deviatkou len asi 5.',
      'Often about 30 in 100 start with 1, but only about 5 start with 9.'],
    'intro.why': [
      'Predstavte si mesto s 1\u00a0000 obyvateľmi, ktoré každý rok narastie o rovnaké percento. Kým začne dvojkou, musí sa zdvojnásobiť. Z 9\u00a0000 na 10\u00a0000 mu stačí narásť o devätinu. Jednotkou preto začína najdlhšie.',
      'Imagine a town of 1,000 people that grows by the same percentage every year. To start with 2, it must double. From 9,000 to 10,000 it only needs to grow by a ninth. So it spends the longest time starting with 1.'],
    'lang.label': ['Jazyk', 'Language'],
    'lang.sk': ['Slovenčina', 'Slovak'],
    'lang.en': ['Angličtina', 'English'],
    'nav.label': ['Hlavná navigácia', 'Main navigation'],
    'nav.data': ['Dáta', 'Data'],
    'nav.result': ['Výsledok', 'Result'],
    'nav.compare': ['Porovnanie', 'Comparison'],
    'nav.explain': ['Ako to funguje', 'How it works'],
    'notice.dismiss': ['Zavrieť správu', 'Dismiss message'],
    'busy.reading': ['Čítam: {name}…', 'Reading: {name}…'],
    'busy.parsing': ['Hľadám čísla: {name}…', 'Looking for numbers: {name}…'],
    'busy.analyzing': ['Vyhodnocujem: {name}…', 'Analysing: {name}…'],
    'status.done': ['Vyhodnotené: {name}. {verdict}.', 'Analysis finished: {name}. {verdict}.'],
    'status.removed': ['Odstránené: {name}.', 'Removed: {name}.'],
    'undo.remove': ['Vrátiť späť', 'Undo'],

    // Testy
    'test.label': ['Čo sa porovnáva', 'What to compare'],
    'test.first': ['Prvá číslica', 'First digit'],
    'test.second': ['Druhá číslica', 'Second digit'],
    'test.first2': ['Prvé dve číslice', 'First two digits'],
    'testInline.first': ['prvá číslica', 'first digit'],
    'testInline.second': ['druhá číslica', 'second digit'],
    'testInline.first2': ['prvé dve číslice', 'first two digits'],

    // Vstup
    'input.title': ['Vložte čísla', 'Add your numbers'],
    'input.choose': ['Vybrať súbory', 'Choose files'],
    'input.drop': ['Súbory môžete pretiahnuť sem.', 'You can also drop files here.'],
    'input.formats': ['CSV, TXT alebo XLSX, najviac 50\u00a0MB', 'CSV, TXT or XLSX, up to 50\u00a0MB'],
    'input.pasteOpen': ['Vložiť čísla ručne', 'Paste numbers instead'],
    'input.pasteClose': ['Skryť vkladanie', 'Hide the paste box'],
    'input.pasteLabel': ['Vaše čísla', 'Your numbers'],
    'input.pasteHint': [
      'Každé číslo na nový riadok alebo celé stĺpce skopírované z Excelu.',
      'One number per line, or whole columns copied from Excel.'],
    'input.pasteSubmit': ['Použiť vložené čísla', 'Use pasted numbers'],
    'input.pastedName': ['Vložené čísla', 'Pasted numbers'],
    'sample.title': ['Vyskúšajte ukážku', 'Try a sample'],
    'sample.generated': ['vygenerované dáta', 'generated data'],
    'sample.real': ['skutočné dáta', 'real data'],
    'sample.source': ['Zdroj: {source}', 'Source: {source}'],
    'sample.info': ['O ukážkach', 'About the samples'],
    'sample.infoHide': ['Skryť opis ukážok', 'Hide sample descriptions'],
    'sample.first': ['Začnite tu:', 'Start here:'],

    // Import
    'import.title': ['Skontrolujte dáta', 'Check the data'],
    'import.progress': ['{index} z {total}', '{index} of {total}'],
    'import.sheet': ['Hárok', 'Sheet'],
    'import.sheetHidden': ['{name} (skrytý)', '{name} (hidden)'],
    'import.column': ['Stĺpec s číslami', 'Column with numbers'],
    'import.columnOption': [
      '{label} ({n} {n|číslo|čísla|čísel})', '{label} ({n} {n|number|numbers})'],
    'import.columnUntitled': ['Stĺpec {letter}', 'Column {letter}'],
    'import.columnRepeated': ['{name}, stĺpec {letter}', '{name}, column {letter}'],
    'import.header': ['Prvý riadok obsahuje názvy stĺpcov', 'The first row contains column names'],
    'import.delimiter': ['Oddeľovač stĺpcov', 'Column separator'],
    'import.format': ['Desatinný znak', 'Decimal mark'],
    'import.preview': ['Ukážka prvých riadkov', 'Preview of the first rows'],
    'import.columnsHidden': [
      'Ukážka má len časť stĺpcov. Nezobrazené stĺpce: {n}.', 'The preview shows only some columns. Columns not shown: {n}.'],
    'import.row': ['Riadok', 'Row'],
    'import.value': ['Prečítané číslo', 'Number as read'],
    'import.count': [
      'Použiteľné čísla: {used} z {total} {total|hodnoty|hodnôt|hodnôt}',
      'Usable numbers: {used} of {total} {total|value|values}'],
    'import.found': [
      'Našli sme {n} {n|číslo|čísla|čísel}, napríklad {examples}.', 'We found {n} {n|number|numbers}, for example {examples}.'],
    'import.foundOnly': ['Našli sme {n} {n|číslo|čísla|čísel}.', 'We found {n} {n|number|numbers}.'],
    'import.more': ['Nesedí to? Upraviť', 'Not right? Adjust'],
    'import.less': ['Skryť úpravy', 'Hide adjustments'],
    'import.another': ['Vybrať iný súbor', 'Choose another file'],
    'import.transposed': [
      'Čísla boli v jednom riadku, appka ich zoradila do stĺpca.',
      'The numbers were in a single row, so the app arranged them into a column.'],
    'import.confirm': ['Vyhodnotiť', 'Analyse'],
    'import.cancel': ['Zrušiť', 'Cancel'],
    'delimiter.;': ['bodkočiarka ( ; )', 'semicolon ( ; )'],
    'delimiter.,': ['čiarka ( , )', 'comma ( , )'],
    'delimiter.\t': ['tabulátor', 'tab'],
    'delimiter.|': ['zvislá čiara ( | )', 'vertical bar ( | )'],
    'delimiter.space': ['medzera', 'space'],
    'delimiter.none': ['bez oddeľovača', 'no separator'],
    'format.comma': ['čiarka (1 234,5)', 'comma (1.234,5)'],
    'format.dot': ['bodka (1 234.5)', 'point (1,234.5)'],

    // Datasety a počty
    'dataset.list': ['Nahrané dáta', 'Loaded data'],
    'dataset.select': ['Zobraziť {name}', 'Show {name}'],
    'dataset.reopen': ['Pridať ďalší stĺpec', 'Add another column'],
    'dataset.reopenNamed': ['Pridať ďalší stĺpec zo súboru {name}', 'Add another column from {name}'],
    'dataset.remove': ['Odstrániť', 'Remove'],
    'dataset.removeNamed': ['Odstrániť {name}', 'Remove {name}'],
    'count.total': ['Všetky hodnoty', 'All values'],
    'count.used': ['Použité čísla', 'Numbers used'],
    'count.excluded': ['Vyradené hodnoty', 'Excluded values'],
    'list.and': ['{list} a {last}', '{list} and {last}'],
    'count.numbers': ['{n} {n|číslo|čísla|čísel}', '{n} {n|number|numbers}'],
    'excluded.title': ['Vyradené hodnoty', 'Excluded values'],
    'excluded.reason': ['Dôvod', 'Reason'],
    'excluded.count': ['Počet', 'Count'],
    'excluded.examples': ['Príklady', 'Examples'],
    'excluded.example': ['riadok {row}: {value}', 'row {row}: {value}'],
    'excluded.exampleEmpty': ['riadok {row}', 'row {row}'],
    'excluded.none': ['Žiadna hodnota nebola vyradená.', 'No values were excluded.'],

    // MATH.md, 3.4
    'reason.empty': ['prázdna bunka', 'empty cell'],
    'reason.text': ['nie je to číslo', 'not a number'],
    'reason.zero': ['nula nemá prvú platnú číslicu', 'zero has no leading digit'],
    'reason.date': ['dátum alebo čas', 'date or time'],
    'reason.format_conflict': [
      'iný zápis čísla než zvyšok stĺpca', 'number format differs from the rest of the column'],
    'reason.boolean': ['logická hodnota', 'true/false value'],
    'reason.error': ['chyba z Excelu', 'spreadsheet error'],
    'reason.formula_no_value': ['vzorec bez uloženého výsledku', 'formula without a stored result'],

    // MATH.md, 7.2; vety pre druhú a prvé dve číslice sa líšia len podmetom
    'verdict.title': ['Záver', 'Result'],
    'verdict.too_few': [
      'Na spoľahlivé vyhodnotenie je málo čísel. Použiteľné čísla: {n}, potrebné minimum: {min}.',
      'There are too few numbers for a reliable result. Usable numbers: {n}; minimum needed: {min}.'],
    'verdict.consistent': [
      'Prvé číslice sú v súlade s Benfordovým zákonom. Rozdiely sú malé a dajú sa vysvetliť náhodou.',
      "The first digits are consistent with Benford's law. The differences are small and can be explained by chance."],
    'verdict.small_deviation': [
      'Prvé číslice sa od Benfordovho zákona mierne odchyľujú. Odchýlka je malá, ale náhodou sa dá vysvetliť len ťažko.',
      "The first digits deviate slightly from Benford's law. The deviation is small but not easily explained by chance."],
    'verdict.inconclusive': [
      'Výsledok nie je jednoznačný. Rozdiely vyzerajú väčšie, ale pri tomto počte čísel môžu byť náhodné.',
      'The result is inconclusive. The differences look larger, but with this many numbers they may be due to chance.'],
    'verdict.deviation': [
      'Prvé číslice sa od Benfordovho zákona výrazne odchyľujú. Oplatí sa pozrieť, prečo.',
      "The first digits deviate clearly from Benford's law. It is worth finding out why."],
    'verdict.consistent.second': [
      'Druhé číslice sú v súlade s Benfordovým zákonom. Rozdiely sú malé a dajú sa vysvetliť náhodou.',
      "The second digits are consistent with Benford's law. The differences are small and can be explained by chance."],
    'verdict.small_deviation.second': [
      'Druhé číslice sa od Benfordovho zákona mierne odchyľujú. Odchýlka je malá, ale náhodou sa dá vysvetliť len ťažko.',
      "The second digits deviate slightly from Benford's law. The deviation is small but not easily explained by chance."],
    'verdict.deviation.second': [
      'Druhé číslice sa od Benfordovho zákona výrazne odchyľujú. Oplatí sa pozrieť, prečo.',
      "The second digits deviate clearly from Benford's law. It is worth finding out why."],
    'verdict.consistent.first2': [
      'Prvé dve číslice sú v súlade s Benfordovým zákonom. Rozdiely sú malé a dajú sa vysvetliť náhodou.',
      "The first two digits are consistent with Benford's law. The differences are small and can be explained by chance."],
    'verdict.small_deviation.first2': [
      'Prvé dve číslice sa od Benfordovho zákona mierne odchyľujú. Odchýlka je malá, ale náhodou sa dá vysvetliť len ťažko.',
      "The first two digits deviate slightly from Benford's law. The deviation is small but not easily explained by chance."],
    'verdict.deviation.first2': [
      'Prvé dve číslice sa od Benfordovho zákona výrazne odchyľujú. Oplatí sa pozrieť, prečo.',
      "The first two digits deviate clearly from Benford's law. It is worth finding out why."],
    // Krátky záver do tabuliek a na pečiatku
    'verdictShort.too_few': ['Málo čísel', 'Too few numbers'],
    'verdictShort.consistent': ['V súlade so zákonom', 'Consistent with the law'],
    'verdictShort.small_deviation': ['Mierna odchýlka', 'Slight deviation'],
    'verdictShort.inconclusive': ['Nejednoznačný výsledok', 'Inconclusive'],
    'verdictShort.deviation': ['Výrazná odchýlka', 'Clear deviation'],
    // Jedna obyčajná veta k hlavnému záveru; úplné vety sú v podrobnostiach. Skladá BF.verdictPlain.
    'verdictPlain.consistent': [
      'Prvé číslice sú rozdelené približne tak, ako zákon čaká.',
      'First digits are spread roughly the way the law expects.'],
    'verdictPlain.small_deviation': ['Prvé číslice sa od zákona trochu líšia.', 'First digits differ slightly from the law.'],
    'verdictPlain.inconclusive': [
      'Rozdiely tu sú, ale pri tomto počte čísel môžu byť náhodné.',
      'There are differences, but with this many numbers they may be due to chance.'],
    'verdictPlain.deviation': [
      'Prvé číslice sa od zákona výrazne líšia. Nemusí to byť chyba, na niektoré dáta sa zákon nehodí.',
      'First digits differ clearly from the law. This need not be an error; the law does not fit some data.'],
    // Keď hneď pod záverom stojí konkrétne upozornenie, prečo sa zákon nehodí.
    'verdictPlain.deviation.warned': ['Prvé číslice sa od zákona výrazne líšia.', 'First digits differ clearly from the law.'],
    'verdictPlain.too_few': [
      'Čísel je málo, výsledok preto nie je spoľahlivý. Treba ich aspoň {min}.',
      'There are too few numbers for a reliable result. At least {min} are needed.'],
    'result.one': [
      'Jednotkou začína {observed} čísel, zákon čaká asi {expected}.',
      '{observed} of the numbers start with 1; the law expects about {expected}.'],
    'result.notable': [
      'Nápadná je najmä číslica {digit}: začína ňou {observed} čísel, zákon čaká asi {expected}.',
      'Digit {digit} stands out most: {observed} of the numbers start with it; the law expects about {expected}.'],
    'result.another': ['Skúsiť iný súbor', 'Try another file'],
    'verdictNote.always': [
      'Odchýlka nie je dôkaz podvodu a zhoda nie je dôkaz pravosti údajov.',
      'A deviation is not proof of fraud, and agreement is not proof that the data are genuine.'],
    'verdictNote.unsuitable': [
      'Tento typ dát sa Benfordovým zákonom pravdepodobne riadiť nemá, preto záver berte s rezervou.',
      "This kind of data probably should not be expected to follow Benford's law, so treat the result with caution."],
    'verdictNote.local': [
      'Doplnkové testy ukazujú odchýlku: {tests}. Pozrite si v nich číslice s najväčším rozdielom.',
      'Additional tests show a deviation: {tests}. Look at their digits with the largest differences.'],
    'verdictNote.conflict_large': [
      'Pri veľkom počte čísel test zachytí aj rozdiel, ktorý môže byť v praxi nepodstatný.',
      'With many numbers, the test detects even differences that may not matter in practice.'],
    'verdictNote.conflict_small': [
      'Pri malom počte čísel vychádza MAD vyššie aj čistou náhodou. Pomôže viac údajov.',
      'With few numbers, MAD comes out higher by chance alone. More data would help.'],
    'verdictNote.conflict': [
      'Veľkosť odchýlky (MAD) a test náhody (chí-kvadrát) tu ukazujú rôznym smerom.',
      'The size of the deviation (MAD) and the test of chance (chi-square) point in different directions here.'],

    // MATH.md, 4.2
    'mad.close': ['blízka zhoda', 'close conformity'],
    'mad.acceptable': ['prijateľná zhoda', 'acceptable conformity'],
    'mad.marginal': ['hraničná zhoda', 'marginal conformity'],
    'mad.nonconforming': ['nezhoda', 'nonconformity'],
    // Pri závere too_few: {level} je text pásma. Skladá BF.madText.
    'mad.approx': ['{level} (orientačne, málo dát)', '{level} (approximate, too few data)'],

    // MATH.md, časť 8, a upozornenia zdroja
    'warnings.title': ['Upozornenia', 'Warnings'],
    'warnings.heuristic': [
      'Orientačná kontrola: hranice týchto upozornení sú naša voľba, nie štatistický test.',
      'Rough check: the limits behind these warnings are our own choice, not a statistical test.'],
    'warnings.none': ['Bez upozornení.', 'No warnings.'],
    // Najviac jedno pri výsledku, vyberá BF.view.mainWarning; úplné znenie je v podrobnostiach.
    'mainWarning.narrow_range': [
      'Čísla majú príliš malý rozsah. Na také dáta sa zákon asi nehodí.',
      'The numbers cover too small a range. The law probably does not fit such data.'],
    'mainWarning.sequential': [
      'Vyzerá to na poradové čísla. Na tie sa zákon asi nehodí.',
      'These look like sequential numbers. The law probably does not fit them.'],
    'mainWarning.same_length': [
      'Môže ísť o kódy. Na tie sa zákon asi nehodí.', 'These may be codes. The law probably does not fit them.'],
    'mainWarning.years': [
      'Vyzerá to na letopočty. Na tie sa zákon asi nehodí.', 'These look like calendar years. The law probably does not fit them.'],
    'mainWarning.leading_zeros': [
      'Môže ísť o PSČ alebo iné kódy. Na tie sa zákon asi nehodí.',
      'These may be postal or other codes. The law probably does not fit them.'],
    'mainWarning.many_excluded': [
      'Časť hodnôt sme nepoužili. Skontrolujte, či je vybraný správny stĺpec.',
      'Some values were not used. Check that the right column is selected.'],
    'mainWarning.small_sample': [
      'Čísel je menej než 1\u00a0000, výsledok preto viac ovplyvní náhoda.',
      'There are fewer than 1,000 numbers, so chance affects the result more.'],
    'warning.narrow_range': [
      'Čísla sú si veľkosťou podobné. Zákon zvyčajne potrebuje rozsah cez viac rádov.',
      'The numbers are similar in size. The law usually needs a range over several orders of magnitude.'],
    'warning.sequential': [
      'Vyzerá to na poradové čísla. Tie zákonu zvyčajne nezodpovedajú.',
      'These look like sequential numbers, which usually do not follow the law.'],
    'warning.same_length': [
      'Takmer všetky čísla majú rovnaký počet číslic. Môže ísť o kódy alebo identifikátory.',
      'Almost all numbers have the same length. They may be codes or identifiers.'],
    'warning.years': ['Vyzerá to na letopočty.', 'These look like calendar years.'],
    'warning.leading_zeros': [
      'Niektoré hodnoty začínajú nulou. Môže ísť o PSČ alebo iné kódy.',
      'Some values start with zero. They may be postal or other codes.'],
    'warning.duplicates': ['Niektoré hodnoty sa veľa opakujú.', 'Some values repeat a lot.'],
    'warning.price_endings': [
      'Veľa čísel končí ako ceny typu 9,99. Také ceny určuje obchodník, nie prirodzený rast.',
      'Many numbers end like prices such as 9.99, which are chosen rather than arising naturally.'],
    'warning.mixed_signs': [
      'Sú tu kladné aj záporné čísla. Zvážte ich vyhodnotenie osobitne.',
      'There are both positive and negative numbers. Consider analysing them separately.'],
    'warning.small_sample': [
      'Čísel je menej než 1000, náhoda má na výsledok väčší vplyv.',
      'There are fewer than 1000 numbers, so chance has a larger effect.'],
    'warning.low_expected': [
      'Pre niektoré testy je málo čísel: {tests}.', 'Too few numbers for some tests: {tests}.'],
    'warning.many_excluded': [
      'Vyradená je aspoň desatina neprázdnych buniek. Skontrolujte výber stĺpca.',
      'At least a tenth of the non-empty cells were excluded. Check the selected column.'],
    'warning.ambiguous_number_format': [
      'Nie je isté, či je desatinným znakom čiarka alebo bodka. Pozrite si ukážku a podľa potreby znak zmeňte.',
      'It is unclear whether the decimal mark is a comma or a point. Check the preview and change it if needed.'],
    'warning.formulas_without_values': [
      'Niektoré vzorce nemajú uložený výsledok, preto sa nepoužijú. Otvorte súbor v Exceli, uložte ho a nahrajte znova.',
      'Some formulas have no stored result and will not be used. Open the file in Excel, save it and load it again.'],

    // Chyby: čo sa stalo a čo s tým
    'error.named': ['{name}: {text}', '{name}: {text}'],
    'error.empty_file': ['Súbor je prázdny. Vyberte iný.', 'The file is empty. Choose another one.'],
    'error.empty_paste': [
      'Pole je prázdne. Vložte doň čísla, napríklad stĺpec skopírovaný z Excelu.',
      'The box is empty. Paste some numbers, for example a column copied from Excel.'],
    'error.xls_unsupported': [
      'Starý formát .xls appka nevie prečítať. Otvorte súbor v Exceli a uložte ho ako .xlsx alebo CSV.',
      'The app cannot read the old .xls format. Open the file in Excel and save it as .xlsx or CSV.'],
    'error.password_protected': [
      'Súbor je chránený heslom. Otvorte ho v Exceli, zrušte heslo a uložte ho znova.',
      'The file is password protected. Open it in Excel, remove the password and save it again.'],
    'error.type_unsupported': [
      'Tento typ súboru appka nepodporuje. Uložte dáta ako CSV, TXT alebo XLSX.',
      'The app does not support this type of file. Save the data as CSV, TXT or XLSX.'],
    'error.xlsx_corrupt': [
      'Súbor sa nedá prečítať, pravdepodobne je poškodený. Otvorte ho v Exceli a uložte znova ako .xlsx.',
      'The file cannot be read and is probably damaged. Open it in Excel and save it again as .xlsx.'],
    'error.file_too_large': [
      'Súbor je väčší než 50\u00a0MB. Skopírujte potrebný stĺpec do menšieho súboru.',
      'The file is larger than 50\u00a0MB. Copy the column you need into a smaller file.'],
    'error.sheet_too_large': [
      'Tabuľka je na spracovanie v prehliadači príliš veľká. Skopírujte potrebný stĺpec do nového súboru.',
      'The table is too large to process in the browser. Copy the column you need into a new file.'],
    'error.no_numbers': [
      'V tomto stĺpci nie je žiadne použiteľné číslo. Vyberte iný stĺpec.',
      'This column has no usable numbers. Choose another column.'],
    'error.no_numbers_file': [
      'Nenašli sme žiadne čísla. Skúste iný súbor alebo čísla vložte ručne.',
      'We found no numbers. Try another file or paste the numbers instead.'],
    'error.no_numbers_sheet': [
      'Na tomto hárku nie sú žiadne čísla. Vyberte iný hárok.', 'This sheet has no numbers. Choose another sheet.'],
    'error.read_failed': [
      'Súbor sa nepodarilo načítať. Skontrolujte, či ešte existuje, a skúste to znova.',
      'The file could not be loaded. Check that it still exists and try again.'],
    'error.browser_unsupported': [
      'Tento prehliadač nevie otvoriť súbory XLSX. Aktualizujte ho alebo dáta uložte ako CSV.',
      'This browser cannot open XLSX files. Update it or save the data as CSV.'],
    'error.internal': [
      'V appke nastala chyba. Skúste to znova; ak sa zopakuje, obnovte stránku.',
      'Something went wrong in the app. Try again; if it keeps happening, reload the page.'],

    // Tabuľka číslic
    'table.digit': ['Číslica', 'Digit'],
    'table.pair': ['Dvojica', 'Digits'],
    'table.count': ['Počet', 'Count'],
    'table.observed': ['Pozorované', 'Observed'],
    'table.expected': ['Očakávané', 'Expected'],
    'table.diff': ['Rozdiel', 'Difference'],
    'table.z': ['z-skóre', 'z-score'],
    'table.p': ['p po oprave', 'Corrected p'],
    'table.flag': ['Nápadnosť', 'Notable'],
    'table.caption': [
      '{test}: pozorované a očakávané podiely', '{test}: observed and expected shares'],
    'table.showRows.first': ['Ukázať riadky s prvou číslicou {digit}', 'Show rows with first digit {digit}'],
    'table.showRows.second': ['Ukázať riadky s druhou číslicou {digit}', 'Show rows with second digit {digit}'],
    'table.showRows.first2': ['Ukázať riadky s dvojicou {digit}', 'Show rows starting with {digit}'],
    'flags.title': ['Nápadné číslice', 'Notable digits'],
    'flags.intro': [
      'Tieto číslice sa od očakávania líšia viac, než by sa dalo ľahko vysvetliť náhodou. Oplatí sa preveriť, prečo.',
      'These digits differ from what is expected by more than chance easily explains. It is worth finding out why.'],
    'flags.none': ['Žiadna číslica nie je nápadná.', 'No digit stands out.'],
    'flags.too_few': [
      'Na označenie nápadných číslic je málo čísel. Treba ich aspoň {min}.',
      'There are too few numbers to mark notable digits. At least {min} are needed.'],
    'flags.item': [
      '{digit}: pozorované {observed}, očakávané {expected}', '{digit}: observed {observed}, expected {expected}'],
    'flag.high': ['viac, než sa čaká', 'more than expected'],
    'flag.low': ['menej, než sa čaká', 'fewer than expected'],

    // Podrobnosti
    'details.show': ['Podrobné výsledky a výpočty', 'Detailed results and calculations'],
    'details.hide': ['Skryť podrobné výsledky', 'Hide detailed results'],
    'details.lead': [
      'Nájdete tu ďalšie testy, presné hodnoty, nápadné číslice, vyradené dáta, vzorce a postup.',
      'Here you will find further tests, exact values, notable digits, excluded data, formulas and the method.'],
    'details.title': ['Podrobnosti výpočtu', 'Calculation details'],
    'details.n': ['Počet čísel v teste (n)', 'Numbers in the test (n)'],
    'details.chi2': ['Chí-kvadrát (χ²)', 'Chi-square (χ²)'],
    'details.df': ['Stupne voľnosti', 'Degrees of freedom'],
    'details.critical': ['Kritická hodnota pre α = 0,05', 'Critical value for α = 0.05'],
    'details.p': ['p-hodnota', 'p-value'],
    'details.mad': ['MAD, priemerná odchýlka podielov', 'MAD, mean absolute deviation'],
    'details.madChance': [
      'MAD čakané len náhodou pri tomto n', 'MAD expected by chance alone at this n'],
    'details.level': ['Pásmo MAD', 'MAD category'],
    'details.thresholds': ['Hranice pásiem MAD', 'MAD category limits'],
    'details.verdict': ['Záver testu', 'Test result'],
    'details.skipped': ['Preskočené krátke čísla', 'Short numbers skipped'],
    'details.unreliable': ['orientačne, málo dát', 'approximate, too few data'],
    'details.significant': [
      'Taký rozdiel sa dá náhodou vysvetliť len ťažko (p < 0,05).',
      'Chance does not easily explain a difference like this (p < 0.05).'],
    'details.notSignificant': [
      'Taký rozdiel môže byť náhodný (p ≥ 0,05).', 'A difference like this may be due to chance (p ≥ 0.05).'],
    'details.pMeaning': [
      'p je pravdepodobnosť aspoň takej odchýlky, ak by dáta boli náhodným výberom, ktorý zákon spĺňa. Vyššia p-hodnota neznamená lepšie dáta.',
      'p is the probability of a deviation at least this large if the data were a random sample that follows the law. A higher p-value does not mean better data.'],
    'details.madMeaning': [
      'MAD hovorí, aká veľká je priemerná odchýlka. Chí-kvadrát hovorí, či by taká odchýlka bola pri náhodnom výbere nezvyčajná.',
      'MAD tells how large the average deviation is. Chi-square tells whether such a deviation would be unusual in a random sample.'],

    // Vzorce, MATH.md, časti 1 a 4
    'formula.title': ['Vzorce', 'Formulas'],
    'formula.first': ['P(d) = log₁₀(1 + 1/d), d = 1 až 9', 'P(d) = log₁₀(1 + 1/d), d = 1 to 9'],
    'formula.second': [
      'P(d) = Σ log₁₀(1 + 1/(10j + d)) pre j = 1 až 9, d = 0 až 9',
      'P(d) = Σ log₁₀(1 + 1/(10j + d)) for j = 1 to 9, d = 0 to 9'],
    'formula.first2': ['P(m) = log₁₀(1 + 1/m), m = 10 až 99', 'P(m) = log₁₀(1 + 1/m), m = 10 to 99'],
    'formula.chi2': ['χ² = Σ (Oᵢ − Eᵢ)² / Eᵢ, kde Eᵢ = n · Pᵢ', 'χ² = Σ (Oᵢ − Eᵢ)² / Eᵢ, where Eᵢ = n · Pᵢ'],
    'formula.df': ['df = k − 1', 'df = k − 1'],
    'formula.mad': ['MAD = (1/k) · Σ |Oᵢ/n − Pᵢ|', 'MAD = (1/k) · Σ |Oᵢ/n − Pᵢ|'],
    'formula.madChance': [
      'MAD₀(n) = (1/k) · Σ √(2 · Pᵢ · (1 − Pᵢ) / (π · n))', 'MAD₀(n) = (1/k) · Σ √(2 · Pᵢ · (1 − Pᵢ) / (π · n))'],
    'formula.z': [
      'z = (|Oᵢ/n − Pᵢ| − c) / √(Pᵢ · (1 − Pᵢ) / n), kde c = 1/(2n), ak je to menej než |Oᵢ/n − Pᵢ|, inak 0',
      'z = (|Oᵢ/n − Pᵢ| − c) / √(Pᵢ · (1 − Pᵢ) / n), where c = 1/(2n) if that is less than |Oᵢ/n − Pᵢ|, otherwise 0'],
    'formula.symbols': [
      'Oᵢ je pozorovaný počet, Eᵢ očakávaný počet, Pᵢ očakávaný podiel, n počet čísel v teste a k počet možných číslic alebo dvojíc.',
      'Oᵢ is the observed count, Eᵢ the expected count, Pᵢ the expected share, n the number of values in the test and k the number of possible digits or pairs.'],

    // Metodika a obmedzenia
    'method.title': ['Metodika', 'Method'],
    'method.digits': [
      'Číslice sa berú z desiatkového zápisu čísla bez znamienka a úvodných núl. Číslo 0,00123 má teda prvú číslicu 1 a druhú 2. Hodnoty 1,2 a 1,20 sa počítajú rovnako.',
      'Digits are taken from the decimal form of the number, ignoring the sign and leading zeros. The first digit of 0.00123 is therefore 1 and the second is 2. The values 1.2 and 1.20 are treated the same.'],
    'method.skipped': [
      'Číslo, ktoré má pri presnosti daného stĺpca len jednu číslicu, sa v teste druhej číslice a prvých dvoch číslic preskočí. Do testu prvej číslice patrí.',
      'A number that has only one digit at the precision of its column is skipped in the second-digit and first-two-digits tests. It still counts in the first-digit test.'],
    'method.chi2': [
      'Chí-kvadrát test sa počíta z počtov na hladine významnosti 0,05. Predpokladá nezávislé pozorovania. Pri matematických postupnostiach a úplných zoznamoch je p-hodnota len orientačná.',
      'The chi-square test is computed from counts at the 0.05 significance level. It assumes independent observations. For mathematical sequences and complete lists the p-value is only a rough guide.'],
    'method.mad': [
      "Hranice pásiem MAD sú empirické, nie matematicky odvodené. Pripisujú sa knihe M. J. Nigriniho Benford's Law (2012).",
      "The MAD category limits are empirical, not derived mathematically. They are attributed to M. J. Nigrini's book Benford's Law (2012)."],
    'method.madSecond': [
      'Pri druhej číslici sa zdroje v poslednej hranici líšia: 0,012 alebo 0,011. Appka používa 0,012. Hlavný záver to neovplyvní.',
      'For the second digit, sources disagree on the last limit: 0.012 or 0.011. The app uses 0.012. This does not affect the main result.'],
    'method.flags': [
      'Nápadné číslice určuje z-skóre s Bonferroniho opravou, lebo sa naraz testuje viac číslic. Číslica je nápadná, ak je opravená p-hodnota menšia než 0,05.',
      'Notable digits are found from z-scores with the Bonferroni correction, because several digits are tested at once. A digit is notable if its corrected p-value is below 0.05.'],
    'method.verdict': [
      'Hlavný záver určuje prvá číslica. O výraznej odchýlke hovoríme, len keď je veľká podľa MAD a podľa chí-kvadrátu ju nemožno ľahko vysvetliť náhodou.',
      'The main result is based on the first digit. We speak of a clear deviation only if it is large by MAD and, by chi-square, not easily explained by chance.'],
    'method.minimum': [
      'Najmenší počet čísel je 110 pre prvú číslicu, 59 pre druhú a 1146 pre prvé dve. Vtedy sa každá číslica čaká aspoň päťkrát.',
      'The minimum is 110 numbers for the first digit, 59 for the second and 1146 for the first two. Each digit is then expected at least five times.'],
    'details.levelNote': [
      'Pásmo MAD hodnotí len veľkosť rozdielu. Záver berie do úvahy aj to, či môže byť náhodný, preto sa môžu líšiť.',
      'The MAD category rates only the size of the difference. The result also considers whether it may be due to chance, so the two can differ.'],
    'limits.title': ['Obmedzenia', 'Limitations'],
    'limits.chance': [
      'Aj z dát, ktoré zákon spĺňajú, približne každý dvadsiaty súbor vyjde náhodou s p < 0,05.',
      'Even when data follow the law, about one file in twenty comes out with p < 0.05 by chance.'],
    'limits.second': [
      'Druhá číslica je slabý test. Aj celkom rovnomerné druhé číslice môžu mať MAD v pásme prijateľnej zhody.',
      'The second digit is a weak test. Even perfectly uniform second digits can have an acceptable MAD.'],
    'limits.bounds': [
      'Umelé minimum alebo maximum, napríklad iba faktúry nad 100\u00a0€, appka spoľahlivo nespozná.',
      'The app cannot reliably recognise an artificial minimum or maximum, such as only invoices above €100.'],

    // Riadky z dát
    'rows.title.first': ['Riadky s prvou číslicou {digit}', 'Rows with first digit {digit}'],
    'rows.title.second': ['Riadky s druhou číslicou {digit}', 'Rows with second digit {digit}'],
    'rows.title.first2': ['Riadky s dvojicou {digit}', 'Rows starting with {digit}'],
    'rows.total': ['{n} {n|riadok|riadky|riadkov}', '{n} {n|row|rows}'],
    'rows.range': ['{from} až {to} z {total}', '{from} to {to} of {total}'],
    'rows.row': ['Riadok', 'Row'],
    'rows.value': ['Pôvodná hodnota', 'Original value'],
    'rows.empty': [
      'Túto číslicu v dátach nemá žiadny riadok.', 'No row in the data has this digit.'],
    'rows.next': ['Ďalšie riadky', 'Next rows'],
    'rows.prev': ['Predchádzajúce riadky', 'Previous rows'],
    'rows.close': ['Zavrieť riadky', 'Close rows'],
    'rows.hintChart': ['Kliknite na stĺpec a uvidíte jeho čísla.', 'Click a bar to see its numbers.'],
    'rows.hint': [
      'Vyberte číslicu v grafe alebo tabuľke a uvidíte riadky, z ktorých pochádza.',
      'Select a digit in the chart or table to see the rows it comes from.'],

    // Porovnanie, MATH.md, časť 9
    'compare.title': ['Porovnanie súborov', 'File comparison'],
    'compare.empty': [
      'Na porovnanie treba aspoň dva súbory. Pridajte ešte {n}, môže to byť aj ukážka.',
      'A comparison needs at least two files. Add {n} more; a sample will do too.'],
    'compare.test': ['Porovnať podľa', 'Compare by'],
    'compare.name': ['Dáta', 'Data'],
    'compare.count': ['Počet čísel', 'Numbers'],
    'compare.more': ['Podrobné porovnanie', 'Detailed comparison'],
    'compare.less': ['Skryť podrobné porovnanie', 'Hide detailed comparison'],
    'compare.toggle': ['Porovnať {name}', 'Compare {name}'],
    'compare.limit': [
      'Naraz sa dajú porovnať najviac 4 súbory. Najprv jeden zrušte.',
      'You can compare up to 4 files at once. Deselect one first.'],
    'compare.size': [
      'Súbory majú rôzny počet čísel. Menší súbor máva vyššie MAD aj náhodou a χ² pri rovnakej odchýlke rastie s počtom čísel.',
      'The files differ in size. A smaller file tends to have a higher MAD by chance alone, and for the same deviation χ² grows with the number of values.'],
    'compare.scope': [
      'Každý súbor sa porovnáva so zákonom. Či sa súbory líšia medzi sebou, appka netestuje. Pásmo MAD hodnotí len veľkosť rozdielu, záver aj to, či môže byť náhodný.',
      'Each file is compared with the law. The app does not test whether the files differ from each other. The MAD category rates only the size of the difference; the result also considers chance.'],
    'compare.sort': ['Zoradiť podľa: {column}', 'Sort by: {column}'],
    'column.n': ['n', 'n'],
    'column.mad': ['MAD', 'MAD'],
    'column.madChance': ['MAD náhodou', 'MAD by chance'],
    'column.level': ['Pásmo MAD', 'MAD category'],
    'column.chi2': ['χ²', 'χ²'],
    'column.p': ['p', 'p'],
    'column.verdict': ['Záver', 'Result'],

    // Grafy
    'chart.sequence': ['v rastúcej postupnosti', 'in the growing sequence'],
    'chart.observed': ['pozorované v dátach', 'observed in the data'],
    'chart.expected': ['očakávané podľa zákona', 'expected by the law'],
    // Jednoduchý graf (simple: true)
    'chart.yours': ['v dátach', 'in the data'],
    'chart.law': ['podľa zákona', 'by the law'],
    'chart.share': ['Podiel čísel', 'Share of numbers'],
    'chart.subtitle': ['{test}, n = {n}', '{test}, n = {n}'],
    'chart.digits': [
      'Graf: {name}, {test}. Pozorované a očakávané podiely; presné hodnoty sú v tabuľke.',
      'Chart: {name}, {test}. Observed and expected shares; exact values are in the table.'],
    'chart.first': [
      'Graf: {name}. Prvé číslice v dátach a podiely podľa zákona; presné hodnoty sú v podrobných výsledkoch.',
      'Chart: {name}. First digits in the data and shares by the law; exact values are in the detailed results.'],
    'chart.intro': [
      'Graf zákona: jednotkou začína asi 30 čísel zo 100, ďalšími číslicami čoraz menej a deviatkou asi 5.',
      'Chart of the law: about 30 numbers in 100 start with 1, fewer with each following digit and about 5 with 9.'],
    'chart.compare': [
      'Graf: {test}, {n} {n|súbor|súbory|súborov} a očakávané podiely podľa zákona.',
      'Chart: {test}, {n} {n|file|files} and the shares expected by the law.'],
    'chart.explain': [
      'Graf: podiely prvých číslic v rastúcej postupnosti a podľa zákona.',
      'Chart: shares of first digits in a growing sequence and by the law.'],
    'chart.bar': [
      '{digit}: {n} {n|číslo|čísla|čísel}, pozorované {observed}, očakávané {expected}',
      '{digit}: {n} {n|number|numbers}, observed {observed}, expected {expected}'],

    'chart.barSimple': [
      '{digit}: {n} {n|číslo|čísla|čísel}, v dátach {observed}, podľa zákona {expected}',
      '{digit}: {n} {n|number|numbers}, in the data {observed}, by the law {expected}'],

    // Export a správa
    'export.title': ['Export', 'Export'],
    'export.png': ['Stiahnuť graf', 'Download chart'],
    'export.csv': ['Stiahnuť výsledky (CSV)', 'Download results (CSV)'],
    'export.report': ['Vytlačiť správu', 'Print report'],
    'export.compareCsv': ['Stiahnuť porovnanie (CSV)', 'Download comparison (CSV)'],
    'export.fileResult': ['vysledky', 'results'],
    'export.fileChart': ['graf', 'chart'],
    'export.fileCompare': ['porovnanie', 'comparison'],
    'report.title': [
      'Správa o vyhodnotení podľa Benfordovho zákona', "Report on the Benford's law analysis"],
    'report.date': ['Dátum: {date}', 'Date: {date}'],

    // Vysvetlenie zákona
    'explain.title': ['Prečo je jednotka najčastejšia', 'Why 1 is the most common first digit'],
    'explain.lead': [
      'Predstavte si mesto, ktoré každý rok narastie o rovnaké percento. Jeden krok je jeden rok. Posuňte tempo a sledujte, ktorou číslicou počet obyvateľov začína najčastejšie.',
      'Imagine a town that grows by the same percentage every year. One step is one year. Move the rate and see which digit the population starts with most often.'],
    'explain.rate': ['Tempo rastu na jeden krok', 'Growth rate per step'],
    'explain.rateValue': ['{rate} za krok', '{rate} per step'],
    'explain.live': [
      'Keď číslo rastie o {rate} za krok, začína jednotkou v {share} krokov, zákon čaká {expected}.',
      'When a number grows by {rate} per step, it starts with 1 in {share} of the steps; the law expects {expected}.'],
    'explain.slow': [
      'Rast je pomalý a čísla nestihli dosť narásť, preto sa od zákona líšia.',
      'Growth is slow and the numbers have not grown enough, so they differ from the law.'],
    'explain.repeating': [
      'Prvé číslice sa tu po pár krokoch opakujú, preto sa od zákona líšia.',
      'Here the first digits repeat after a few steps, so they differ from the law.'],
    'explain.whenTitle': ['Kedy zákon zvyčajne sedí', 'When the law usually fits'],
    'explain.when1': ['počty obyvateľov miest a krajín', 'populations of cities and countries'],
    'explain.when2': ['sumy platieb a faktúr', 'amounts of payments and invoices'],
    'explain.when3': ['rozlohy krajín a jazier', 'areas of countries and lakes'],
    'explain.whenNotTitle': ['Kedy zvyčajne nesedí', 'When it usually does not fit'],
    'explain.whenNot1': ['telefónne čísla, PSČ a poradové čísla', 'phone numbers, postcodes and serial numbers'],
    'explain.whenNot2': ['výška alebo vek ľudí', 'human height or age'],
    'explain.whenNot3': ['bežné ceny v obchode, napríklad 9,99', 'everyday shop prices, such as 9.99'],
    'explain.askBounds': [
      'Majú vaše dáta umelú hranicu, napríklad iba faktúry nad 100\u00a0€? Odchýlka potom môže pochádzať z nej.',
      'Do your data have an artificial limit, such as only invoices above €100? A deviation may then come from that limit.'],
  };

  const messages = { sk: new Map(), en: new Map() };
  for (const [key, pair] of Object.entries(TEXTS)) LANGS.forEach((l, i) => messages[l].set(key, pair[i]));

  // V Node (unit testy) je chýbajúci text chyba; v stránke sa ohlási do konzoly, kde ho zachytia e2e testy.
  function problem(text) {
    if (typeof document === 'undefined') throw new Error(text);
    console.error(text);
  }

  // Jazyk
  function storedLang() {
    try {
      const saved = globalThis.localStorage.getItem(STORAGE_KEY);
      return LANGS.includes(saved) ? saved : 'sk';
    } catch {
      return 'sk';
    }
  }
  let lang = storedLang();
  BF.getLang = () => lang;
  BF.setLang = function setLang(next) {
    if (!LANGS.includes(next)) throw new TypeError(`Neznámy jazyk: ${next}`);
    lang = next;
    try {
      globalThis.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Prehliadač úložisko nedovolí: jazyk platí do zatvorenia stránky.
    }
  };

  // Preklad
  const SLOT = /\{(\w+)(?:\|([^{}]*))?\}/g;

  function pluralForm(n, forms) {
    const i = n === 1 ? 0 : lang === 'sk' && n >= 2 && n <= 4 && Number.isInteger(n) ? 1 : forms.length - 1;
    return forms[i];
  }

  BF.t = function t(key, params = {}) {
    const text = messages[lang].get(key);
    if (text === undefined) {
      problem(`Chýba preklad: ${key}`);
      return key;
    }
    return text.replace(SLOT, (slot, name, forms) => {
      const value = Object.hasOwn(params, name) ? params[name] : undefined;
      if (value === undefined || value === null) {
        problem(`Preklad ${key}: chýba parameter ${name}`);
        return '–';
      }
      if (forms !== undefined) return pluralForm(value, forms.split('|'));
      return typeof value === 'number' ? BF.fmt.num(value) : String(value);
    });
  };

  BF.msg = function msg(group, { code, params = {} }) {
    if (!GROUPS.includes(group)) throw new TypeError(`Neznáma skupina textov: ${group}`);
    if (code === null) return '–'; // mad.level pri n = 0
    let key = `${group}.${code}`;
    const values = { ...params };
    if (Array.isArray(values.tests)) values.tests = values.tests.map((id) => BF.t(`testInline.${id}`)).join(', ');
    if (group === 'verdict') {
      const testId = TEST_IDS.includes(values.testId) ? values.testId : 'first';
      values.min ??= MIN_N[testId];
      if (messages[lang].has(`${key}.${testId}`)) key += `.${testId}`;
    }
    const text = BF.t(key, values);
    return group === 'error' && values.name ? BF.t('error.named', { name: values.name, text }) : text;
  };

  // Pásmo MAD jedného testu. MATH.md, časť 6: pod minimom len s výhradou, pri n = 0 pomlčka.
  BF.madText = function madText({ verdict, mad }) {
    const level = BF.msg('mad', { code: mad.level });
    return verdict === 'too_few' && mad.level ? BF.t('mad.approx', { level }) : level;
  };

  // MATH.md, časť 7: vhodnosť pred záverom, potom záver, spor testov, lokálna odchýlka a stála veta.
  BF.verdictText = function verdictText(dataset) {
    const { code, conflict, params } = dataset.verdict;
    const note = (name, p) => BF.msg('verdictNote', { code: name, params: p });
    const alsoIn = params.alsoIn || [];
    const after = [];
    if (conflict) {
      // Pri lokálnej odchýlke by veta o nepodstatnom rozdiele zľahčovala to, na čo má ďalšia veta upozorniť.
      if (code === 'small_deviation' && params.n >= LARGE_N && !alsoIn.length) after.push(note('conflict_large'));
      else if (code === 'inconclusive' && params.n < LARGE_N) after.push(note('conflict_small'));
      else after.push(note('conflict'));
    }
    if (alsoIn.length) after.push(note('local', { tests: alsoIn }));
    if (code !== 'too_few') after.push(note('always'));
    return {
      before: params.unsuitable ? [note('unsuitable')] : [],
      main: BF.msg('verdict', { code, params: { n: params.n, min: params.min } }),
      after,
    };
  };

  // Základný pohľad: krátky záver a jedna obyčajná veta. MATH.md, časť 7, sa tým nemení, úplné vety dá verdictText.
  // warned: pod záverom je konkrétne upozornenie na nevhodné dáta, všeobecná veta by ho opakovala.
  BF.verdictPlain = function verdictPlain({ verdict: { code, params } }, { warned = false } = {}) {
    const key = code === 'deviation' && warned ? 'deviation.warned' : code;
    return { code, short: BF.t(`verdictShort.${code}`), text: BF.t(`verdictPlain.${key}`, { min: params.min }) };
  };

  const slotNames = (text) => [...new Set([...text.matchAll(SLOT)].map((m) => m[1]))].sort().join(', ');

  BF.addMessages = function addMessages({ sk, en }) {
    for (const key of new Set([...Object.keys(sk), ...Object.keys(en)])) {
      if (!key.startsWith('ui.')) throw new Error(`Text návrhu musí mať predponu ui.: ${key}`);
      if (typeof sk[key] !== 'string' || typeof en[key] !== 'string') throw new Error(`Text ${key} nie je v oboch jazykoch`);
      if (slotNames(sk[key]) !== slotNames(en[key])) throw new Error(`Text ${key} má v SK a EN rôzne parametre`);
      messages.sk.set(key, sk[key]);
      messages.en.set(key, en[key]);
    }
  };

  // Prvok s data-i18n smie obsahovať len text: celý obsah sa nahradí.
  const TEXT_ATTR = /^(?:aria-[a-z]+|title|alt|placeholder|label|content)$/;
  BF.applyI18n = function applyI18n(root) {
    const doc = root.nodeType === 9 ? root : root.ownerDocument;
    doc.documentElement.setAttribute('lang', lang);
    const all = (selector) => [
      ...(root.nodeType === 1 && root.matches(selector) ? [root] : []), ...root.querySelectorAll(selector)];
    for (const node of all('[data-i18n]')) node.textContent = BF.t(node.getAttribute('data-i18n'));
    for (const node of all('[data-i18n-attr]')) {
      for (const pair of node.getAttribute('data-i18n-attr').trim().split(/\s*;\s*/).filter(Boolean)) {
        const [, attr, key] = /^([^:\s]+)\s*:\s*(\S+)$/.exec(pair) || [];
        if (!attr || !TEXT_ATTR.test(attr)) throw new Error(`Neplatné data-i18n-attr: ${pair}`);
        node.setAttribute(attr, BF.t(key));
      }
    }
  };

  // Pre testy: zoznam kľúčov, surový text a mená parametrov.
  BF.i18n = {
    keys: (l) => [...messages[l].keys()],
    raw: (l, key) => messages[l].get(key),
    slots: slotNames,
  };
})();
