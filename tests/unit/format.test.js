'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('../helpers/bf');
const BF = load('i18n', 'format');
const { fmt } = BF;

const NB = '\u00a0';

function inLang(lang, cases) {
  BF.setLang(lang);
  for (const [actual, expected] of cases()) assert.equal(actual, expected);
  BF.setLang('sk');
}

test('slovenský formát: desatinná čiarka a nedeliteľná medzera', () => inLang('sk', () => [
  [fmt.num(1234567.891, 2), `1${NB}234${NB}567,89`],
  [fmt.num(361.52852, 3), '361,529'],
  [fmt.num(0.0594, 5), '0,05940'],
  [fmt.num(-2.5, 2), '−2,50'],
  [fmt.int(999), '999'],
  [fmt.int(1000), `1${NB}000`],
  [fmt.int(100000), `100${NB}000`],
  [fmt.pct(0.30103), `30,1${NB}%`],
  [fmt.pct(1, 0), `100${NB}%`],
  [fmt.pp(0.0123), `+1,2${NB}p.${NB}b.`],
  [fmt.pp(-0.0123, 2), `−1,23${NB}p.${NB}b.`],
  [fmt.date(new Date(2025, 0, 9)), `9.${NB}1.${NB}2025`],
]));

test('anglický formát: desatinná bodka a čiarka medzi tisícmi', () => inLang('en', () => [
  [fmt.num(1234567.891, 2), '1,234,567.89'],
  [fmt.int(100000), '100,000'],
  [fmt.pct(0.30103), '30.1%'],
  [fmt.pp(0.0123), `+1.2${NB}pp`],
  [fmt.p(0.00001), `<${NB}0.0001`],
  [fmt.date(new Date(2025, 0, 9)), '9 January 2025'],
]));

test('nula po zaokrúhlení nemá znamienko', () => inLang('sk', () => [
  [fmt.num(-0.001, 2), '0,00'],
  [fmt.num(-0, 0), '0'],
  [fmt.pp(0.00001), `0,0${NB}p.${NB}b.`],
  [fmt.pp(-0.00001), `0,0${NB}p.${NB}b.`],
  [fmt.pp(0), `0,0${NB}p.${NB}b.`],
]));

test('bez počtu miest sa číslo nestratí ani pri krajných veľkostiach', () => inLang('sk', () => [
  [fmt.num(0), '0'],
  [fmt.num(42), '42'],
  [fmt.num(12345678.25), `12${NB}345${NB}678,25`],
  [fmt.num(0.00123), '0,00123'],
  [fmt.num(3.9), '3,9'],
  [fmt.num(1e-7), `1,00${NB}·${NB}10⁻⁷`],
  [fmt.num(2 ** 1000), `1,07${NB}·${NB}10³⁰¹`],
  [fmt.num(1e21, 2), `1,00${NB}·${NB}10²¹`],
]));

test('p-hodnota sa nikdy nezobrazí ako 0 ani 1', () => inLang('sk', () => [
  [fmt.p(0), `<${NB}0,0001`],
  [fmt.p(2.350615e-275), `<${NB}0,0001`],
  [fmt.p(0.0001), '0,0001'],
  [fmt.p(0.4726), '0,4726'],
  [fmt.p(0.9999), '0,9999'],
  [fmt.p(0.99995), `>${NB}0,9999`],
  [fmt.p(1), `>${NB}0,9999`],
  [fmt.pText(0), `p <${NB}0,0001`],
  [fmt.pText(0.0341), 'p = 0,0341'],
]));

test('p tesne pod 0,05 sa neukáže ako 0,0500', () => inLang('sk', () => [
  [fmt.p(0.04996), '0,04996'],
  [fmt.p(0.0499996), '0,0499996'],
  [fmt.p(0.04994), '0,0499'],
  [fmt.p(0.049999999999999996), `<${NB}0,05`],
  [fmt.pText(0.049999999999999996), `p <${NB}0,05`],
  [fmt.p(0.05), '0,0500'],
  [fmt.p(0.05004), '0,0500'],
  [fmt.pText(0.04996), 'p = 0,04996'],
]));

test('chýbajúca hodnota je pomlčka, nikdy NaN', () => {
  for (const x of [null, undefined, NaN, Infinity]) {
    for (const f of ['num', 'int', 'pct', 'pp', 'p']) assert.equal(fmt[f](x), '–', `${f}(${x})`);
    assert.equal(fmt.pText(x), 'p = –');
    assert.equal(fmt.raw(x), '');
  }
});

test('cell zapíše číslo podľa jazyka a text nechá tak', () => {
  inLang('sk', () => [[fmt.cell(36.3), '36,3'], [fmt.cell(1234567.89012), '1234567,89012'], [fmt.cell(0), '0'], [fmt.cell('36.3'), '36.3'], [fmt.cell(''), '']]);
  inLang('en', () => [[fmt.cell(36.3), '36.3'], [fmt.cell('36,3'), '36,3']]);
});

test('raw drží plnú presnosť a prečíta ho Excel', () => {
  inLang('sk', () => [[fmt.raw(-1234.056789), '-1234,056789'], [fmt.raw(3.13e-73), '3,13e-73']]);
  inLang('en', () => [[fmt.raw(-1234.056789), '-1234.056789']]);
});
