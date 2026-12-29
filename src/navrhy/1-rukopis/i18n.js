// Texty návrhu Rukopis: názov článku, stavba, spojovacie vety. Závery a upozornenia sú z jadra.
(function () {
  'use strict';
  globalThis.BF.addMessages({
    sk: {
      'ui.title': 'Rukopis – Benfordov zákon',
      'ui.titleWith': '{name} – Rukopis, Benfordov zákon',
      'ui.brand': 'Rukopis',
      'ui.contents': 'Obsah článku',
      'ui.nav.data': 'Dáta',
      'ui.nav.abstract': 'Výsledok',
      'ui.nav.methods': 'Metódy',
      'ui.nav.results': 'Výsledky',
      'ui.nav.discussion': 'Diskusia',
      'ui.nav.compare': 'Porovnanie',
      'ui.nav.appendix': 'Vysvetlenie',
      'ui.gloss.abstract': 'abstrakt',
      'ui.gloss.appendix': 'dodatok',
      'ui.heading.before': 'Riadia sa dáta ',
      'ui.heading.name': '„{name}“',
      'ui.heading.after': ' Benfordovým zákonom?',
      'ui.byline': '{where}{sheet}, {n} {n|číslo|čísla|čísel}, {date}',
      'ui.where.label': 'Stĺpec „{label}“',
      'ui.where.letter': 'Stĺpec {letter}',
      'ui.where.sheet': ', hárok „{sheet}“',

      'ui.data.caption': 'Vyhodnotené dáta',
      'ui.data.shown': 'Opisuje ich tento článok',

      'ui.methods.data': 'Vyhodnotené dáta majú {total} {total|hodnotu|hodnoty|hodnôt}. Do výpočtu {used|vošlo|vošli|vošlo} {used} {used|číslo|čísla|čísel}.',
      'ui.methods.excluded': 'Vyradené hodnoty a dôvody uvádza tabuľka {tab}.',
      'ui.methods.law': 'V každom čísle sa sledovala prvá číslica, druhá číslica a prvé dve číslice. Ich podiely sa porovnali s podielmi, ktoré očakáva Benfordov zákon. Pri prvej číslici je to',
      'ui.methods.chi2': 'Či by taká odchýlka bola pri náhodnom výbere nezvyčajná, hovorí chí-kvadrát test na hladine významnosti 0,05:',
      'ui.methods.mad': 'Aká veľká je odchýlka v priemere, hovorí MAD, priemerná absolútna odchýlka podielov:',

      'ui.overview.caption': 'Prehľad testov',
      'ui.overview.test': 'Test',
      'ui.results.lead': 'Tri testy zhŕňa tabuľka {tab}. Hlavný záver určuje prvá číslica, ďalšie dva testy ho dopĺňajú.',
      'ui.results.stats': 'χ² = {chi2}, df = {df}, {p}; MAD = {mad}, pásmo MAD: {level}; n = {n}.',
      'ui.results.refs': 'Podiely ukazuje obrázok {fig}, presné hodnoty tabuľka {tab}.',
      'ui.figure': 'Obrázok {n}.',
      'ui.table': 'Tabuľka {n}.',
      'ui.figure.digits': '{test}: stĺpce sú podiely pozorované v dátach, čiarky podiely očakávané podľa zákona.',
      'ui.note.first2': 'Dvojíc je 90, preto tento test potrebuje najviac čísel. Môže však ukázať aj odchýlku, ktorú prvá číslica skryje.',

      'ui.discussion.range': 'Najmenšia a najväčšia veľkosť čísla (bez znamienka) sú od seba {orders} rádu, prostredných 90\u00a0% čísel zaberá {spread} rádu. Zákon zvyčajne potrebuje rozsah cez viac rádov.',
      'ui.discussion.meaning': 'Nápadná číslica hovorí, kde sa oplatí pozrieť do dát, nie prečo odchýlka vznikla.',

      'ui.export.title': 'Na stiahnutie',
      'ui.export.png': 'Ako PNG sa uloží obrázok {fig} ({test}). Iný vyberiete v tabuľke {tab}.',

    },
    en: {
      'ui.title': "Manuscript – Benford's law",
      'ui.titleWith': "{name} – Manuscript, Benford's law",
      'ui.brand': 'Manuscript',
      'ui.contents': 'Contents of the article',
      'ui.nav.data': 'Data',
      'ui.nav.abstract': 'Result',
      'ui.nav.methods': 'Methods',
      'ui.nav.results': 'Results',
      'ui.nav.discussion': 'Discussion',
      'ui.nav.compare': 'Comparison',
      'ui.nav.appendix': 'Explanation',
      'ui.gloss.abstract': 'abstract',
      'ui.gloss.appendix': 'appendix',
      'ui.heading.before': 'Do the data ',
      'ui.heading.name': '“{name}”',
      'ui.heading.after': ' follow Benford’s law?',
      'ui.byline': '{where}{sheet}, {n} {n|number|numbers}, {date}',
      'ui.where.label': 'Column “{label}”',
      'ui.where.letter': 'Column {letter}',
      'ui.where.sheet': ', sheet “{sheet}”',

      'ui.data.caption': 'Data analysed',
      'ui.data.shown': 'Described in this article',

      'ui.methods.data': 'The analysed data have {total} {total|value|values}. The calculation uses {used} {used|number|numbers}.',
      'ui.methods.excluded': 'The excluded values and the reasons are listed in Table {tab}.',
      'ui.methods.law': "The first digit, the second digit and the first two digits of each number were examined. Their shares were compared with those expected by Benford's law. For the first digit these are",
      'ui.methods.chi2': 'The chi-square test at the 0.05 significance level tells whether such a deviation would be unusual in a random sample:',
      'ui.methods.mad': 'The size of the average deviation is given by MAD, the mean absolute deviation of the shares:',

      'ui.overview.caption': 'Overview of the tests',
      'ui.overview.test': 'Test',
      'ui.results.lead': 'Table {tab} summarises the three tests. The first digit determines the main result; the other two tests add to it.',
      'ui.results.stats': 'χ² = {chi2}, df = {df}, {p}; MAD = {mad}, MAD category: {level}; n = {n}.',
      'ui.results.refs': 'Figure {fig} shows the shares, Table {tab} the exact values.',
      'ui.figure': 'Figure {n}.',
      'ui.table': 'Table {n}.',
      'ui.figure.digits': '{test}: bars are the shares observed in the data, marks are the shares expected by the law.',
      'ui.note.first2': 'There are 90 pairs, so this test needs the most numbers. It can, however, show a deviation that the first digit hides.',

      'ui.discussion.range': 'The smallest and the largest magnitude (ignoring the sign) are {orders} orders of magnitude apart; the middle 90% of the numbers span {spread} orders. The law usually needs a range over several orders of magnitude.',
      'ui.discussion.meaning': 'A notable digit tells you where to look in the data, not why the deviation arose.',

      'ui.export.title': 'Downloads',
      'ui.export.png': 'The PNG will contain Figure {fig} ({test}). Choose another one in Table {tab}.',

    },
  });
})();
