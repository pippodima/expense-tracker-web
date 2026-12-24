/* Reading what banks write: dates with a time after them, days that don't exist, amounts
   with the minus at the end, and + / − columns. Runs the real CSV and Detect. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { ROOT, lang } = require('./app-source');

const ctx = vm.createContext({ ...lang, console, Intl, Date, Math, Number, String, Array, Object, JSON,
  isFinite, isNaN, RegExp, Map, Set, crypto: {}, window: { matchMedia: () => ({ matches: false }) }, document: {}, navigator: {} });
vm.runInContext(['js/util.js', 'js/csv.js', 'js/detect.js'].map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n') +
  '\nglobalThis.CSV = CSV; globalThis.Detect = Detect;', ctx);
const { CSV, Detect } = ctx;

let fails = 0;
const eq = (n, got, want) => {
  if (JSON.stringify(got) === JSON.stringify(want)) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + ' — got ' + JSON.stringify(got) + ', want ' + JSON.stringify(want)); }
};
const d = (s, f = 'dmy') => Detect.parseDateSmart(s, f);

console.log('dates with a time');
eq('day/month, not month/day', d('03/07/2026 14:32'), '2026-07-03');
eq('with seconds', d('25/07/2026 14:32:10'), '2026-07-25');
eq('after a comma', d('03.07.2026, 10:00'), '2026-07-03');
eq('month/day with PM', d('07/03/2026 2:32 PM', 'mdy'), '2026-07-03');
eq('Italian dots', d('03/07/2026 14.32'), '2026-07-03');
eq('ISO', [d('2026-07-03T23:59:59Z'), d('2026-07-03 08:00', 'iso')], ['2026-07-03', '2026-07-03']);
eq('with an offset', d('03/07/2026T14:32:10.000+02:00'), '2026-07-03');
eq('month in words', [d('3 luglio 2026 14:32'), d('July 3, 2026 2:32 PM'), d('Fri Jul 03 2026 14:32:10')],
  ['2026-07-03', '2026-07-03', '2026-07-03']);
eq('the older reader too', CSV.parseDate('03/07/2026 14:32'), '2026-07-03');
eq('they look like dates', ['03/07/2026 14:32', '03.07.2026, 10:00', '3 lug 2026 9:05', '2026-07-03T10:00'].map(Detect.looksDate), [true, true, true, true]);
eq('a time on its own doesn’t', [Detect.looksDate('14:32'), d('14:32')], [false, null]);
const fmt = (list) => { const f = Detect.detectDateFormat(list); return [f.format, f.ambiguous]; };
eq('a mixed column is day/month', fmt(['03/07/2026 14:32', '25/07/2026']), ['dmy', false]);
eq('or month/day', fmt(['07/03/2026 2:32 PM', '07/25/2026 9:00 AM']), ['mdy', false]);

console.log('dates as before');
eq('plain', [d('3/7/26'), d('03-07-2026'), d('07/03/2026', 'mdy'), d('3 lug 2026'), d('2026-7-3')],
  ['2026-07-03', '2026-07-03', '2026-07-03', '2026-07-03', '2026-07-03']);
eq('year first, with slashes or dots', [d('2026/07/03'), d('2026.07.03 10:00')], ['2026-07-03', '2026-07-03']);
eq('days that don’t exist', [d('31/02/2026'), d('2026-02-31'), d('29/02/2026'), d('31 giugno 2026'), CSV.parseDate('31/02/2026')],
  [null, null, null, null, null]);
eq('29 February in a leap year does', d('29/02/2028'), '2028-02-29');
eq('numbers and words aren’t dates', [d('12'), d('1234.56'), d('Bar 12')], [null, null, null]);

console.log('amounts');
eq('thousands more than once', [CSV.parseAmount('1.234.567'), CSV.parseAmount('1.234.567,89'), CSV.parseAmount('1.234')], [1234567, 1234567.89, 1234]);
eq('minus at the end', [CSV.parseAmount('12,34-'), CSV.parseAmount('1.234,50 -'), Detect.parseAmountSmart('12,34-', 'eu'), Detect.parseAmountSmart('12.34 -', 'us')],
  [-12.34, -1234.5, -12.34, -12.34]);
eq('plus at the end', [CSV.parseAmount('12,34+'), Detect.parseAmountSmart('12,34+', 'eu')], [12.34, 12.34]);
eq('minus in front, as before', [CSV.parseAmount('-12,34'), CSV.parseAmount('(12,34)'), CSV.parseAmount('-')], [-12.34, -12.34, null]);
eq('they look like amounts', ['12,34-', '€ 5,00-', '1.234,56 +'].map(Detect.looksAmount), [true, true, true]);

console.log('a + / − column');
eq('signs', ['-', '+', '−', ' - '].map(Detect.classifyDirection), ['expense', 'income', 'expense', 'expense']);
eq('words, as before', ['Uscita', 'Entrata', 'D', 'C', '', '—'].map(Detect.classifyDirection), ['expense', 'income', 'expense', 'income', null, null]);
const rows = [['01/12/2026', 'Bar', '1,20', '-'], ['02/12/2026', 'Stipendio', '900,00', '+'], ['03/12/2026', 'Taxi', '9,00', '-']];
const dir = Detect.detectDirectionColumn(['Data', 'Descrizione', 'Importo', 'Segno'], rows, new Set([0, 1, 2]));
eq('found, with its two labels', dir && [dir.i, [...dir.values].sort()], [3, ['+', '-']]);

if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
console.log('\nall checks passed');
