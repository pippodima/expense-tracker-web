/* Importing a plan (docs/design/monthly-plan.md, phase 3): a budget planner's year
   sheet read by Detect.detectPlanTable, turned into plan months by the real
   planImportDefaults / planFromTable / withImportedPlan, and last year's month as a
   starting point (spentInBudget). The fixture has the shape of a planner saved as CSV
   from Excel: a title and "Anno di riferimento" above the table, a row per month,
   amounts as "1.234,00 €", "-" for nothing, negatives in brackets, the sheet's own
   totals and actuals beside the typed-in columns, and a TOTALE row under December.
   The figures are made up. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { src, refundCore } = require('./app-source');

function extract(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('not found: ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + name);
}
const line = (prefix) => {
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('not found: ' + prefix);
  return src.slice(i, src.indexOf('\n', i));
};
const block = (prefix) => {
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('not found: ' + prefix);
  return src.slice(i, src.indexOf('];', i) + 2);
};

const lib = vm.createContext({ ...lang, Intl, Date, Math, Number, String, Array, Object, Map, Set, JSON });
vm.runInContext(['util.js', 'csv.js', 'detect.js'].map((f) =>
  fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n') +
  '\nglobalThis.U = U; globalThis.CSV = CSV; globalThis.Detect = Detect;', lib);
const { U, CSV, Detect } = lib;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  \x1b[32m✓\x1b[0m ' + label);
  else { fails++; console.log('  \x1b[31m✗\x1b[0m ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

/* ---------- the file ---------- */
const MONTHS = ['Gennaio', 'Febbraio', 'Marzo', 'Aprile', 'Maggio', 'Giugno', 'Luglio', 'Agosto',
  'Settembre', 'Ottobre', 'Novembre', 'Dicembre'];
const eur = (v) => v == null ? '-' : v < 0 ? '(' + eur(-v) + ')'
  : v.toLocaleString('it-IT', { minimumFractionDigits: 2, useGrouping: 'always' }) + ' €';
const head = ['Mese', 'Stipendio (€)', 'Altre entrate (€)', 'Affitto (€)', 'Spesa (€)', 'Bollette (€)',
  'Svago (€)', 'Entrate previste (€)', 'Spese previste (€)', 'Risparmio previsto (€)',
  'Entrate reali (€)', 'Spese reali (€)', 'Saldo reale (€)', 'Budget residuo (€)'];
const body = MONTHS.map((m, i) => {
  const extra = i === 5 ? 900 : i === 11 ? 1100 : null;            // giugno, dicembre
  const fun = i === 7 ? 700 : 150;                                  // agosto
  const income = 1500 + (extra || 0), spend = 600 + 280 + 0 + fun;
  return [m, eur(1500), eur(extra), eur(600), eur(280), eur(null), eur(fun), eur(income), eur(spend),
    eur(income - spend), eur(null), eur(null), eur(null), eur(spend)];
});
const csvText = [
  'IL MIO PIANO  |  ANNO;;;;;;;;;;;;;',
  ';;;;;;;;;;;;;',
  'Anno di riferimento;2031;;;;;;;;;;;;',
  ';;;;;;;;;;;;;',
  head.join(';'),
  ...body.map((r) => r.join(';')),
  'TOTALE ANNUO;' + eur(18000) + ';;;;;;;;;;;;',
  ';;;;;;;;;;;;;'
].join('\r\n');

console.log('reading the plan out of the sheet');
const table = Detect.detectPlanTable(CSV.parse(csvText).rows, 'Budget.csv');
ok('found', !!table);
ok('the year from "Anno di riferimento"', table.year === 2031 && table.yearFrom === 'sheet', table.year);
ok('twelve months, stopping at TOTALE', table.months.length === 12 && table.months[11] === 11, table.months);
const names = table.columns.map((c) => c.name + ':' + c.kind);
ok('typed-in columns, (€) dropped, empty Bollette left out',
  names.join(',') === 'Stipendio:income,Altre entrate:income,Affitto:expense,Spesa:expense,Svago:expense,' +
    'Entrate previste:incomeTotal,Spese previste:spendTotal', names);
ok('actuals, balances, saving and what’s left are not the plan',
  !table.columns.some((c) => /reali|saldo|residuo|risparmio/i.test(c.name)));
ok('"1.500,00 €" is 1500', table.columns[0].values[0] === 1500, table.columns[0].values[0]);
ok('"-" is nothing', table.columns[1].values[0] === null && table.columns[1].values[5] === 900,
  table.columns[1].values);
ok('two typed-in income and three spending columns score 5', table.score === 5, table.score);

const noYear = Detect.detectPlanTable(CSV.parse(csvText.replace('Anno di riferimento;2031', 'Note;2000')).rows, 'piano.csv');
ok('a bare 2000 with no "year" label is an amount, not the year', noYear.year === null, noYear.year);
ok('…then the file name gives it', Detect.detectPlanTable(CSV.parse(csvText.replace('Anno di riferimento;2031', ';')).rows,
  'piano 2032.csv').year === 2032);

const summary = Detect.detectPlanTable([['Mese', 'Budget spese (€)', 'Spese reali (€)', 'Residuo (€)'],
  ...MONTHS.map((m) => [m, '1.000,00 €', '-', '1.000,00 €'])], 'riepilogo.csv');
ok('a summary with only a budget column still reads, as a planned total',
  summary && summary.columns.length === 1 && summary.columns[0].kind === 'spendTotal' && summary.score === 0,
  summary && summary.columns);

ok('a list of transactions is not a plan', Detect.detectPlanTable([['Data', 'Descrizione', 'Importo'],
  ['01/02/2031', 'Bar', '-3,00'], ['02/02/2031', 'Spesa', '-40,00']], 'x.csv') === null);
ok('a yearly grid (months across) is not a plan', Detect.detectPlanTable([['', ...MONTHS],
  ['Spesa', ...MONTHS.map(() => '100')]], 'x.csv') === null);
ok('daily rows (1, 2, 3 under Giorno) are not months', Detect.detectPlanTable([['Giorno', 'Spesa'],
  ['1', '3'], ['2', '4'], ['3', '5'], ['4', '6']], 'x.csv') === null);

const wb = Detect.detectWorkbookPlan([
  { name: 'Riepilogo', rows: [['Mese', 'Budget spese'], ...MONTHS.map((m) => [m, 1000])] },
  { name: 'Piano annuale', rows: CSV.parse(csvText).rows },
  { name: 'Gennaio', rows: [['Giorno', 'Data', 'Spesa'], [1, '2031-01-01', '']] }
], 'Piano.xlsx');
ok('a workbook: the sheet with the typed-in columns wins', wb && wb.sheet === 'Piano annuale', wb && wb.sheet);

/* ---------- into plan months ---------- */
function world({ cats = [], plan = null, txs = [], budgetSkip = null } = {}) {
  const DB = { state: { transactions: txs, categories: cats, meta: { plan, budgetSkip, trips: [] } },
    category: (id) => cats.find((c) => c.id === id) || null };
  const ctx = vm.createContext({ ...lang, Math, Number, String, Array, Object, Map, Set, U, DB });
  vm.runInContext([
    refundCore,
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    extract('catKey'), line('const planMonthKey ='), line('const cents ='), line('const dayNum ='), block('const GRID_SYNONYMS ='),
    extract('gridMatchCategory'), extract('planMatchCategory'), extract('tripForDate'), extract('isProtectedRecurring'), extract('isMonthlyTotal'),
    extract('tripExpenseOf'), extract('budgetSkipCfg'), extract('budgetSkipReason'), extract('countsInBudget'),
    extract('cleanPlanMonth'), extract('planImportDefaults'), extract('planFromTable'),
    extract('withImportedPlan'), extract('spentInBudget'),
    'globalThis.api = { planImportDefaults, planFromTable, withImportedPlan, spentInBudget };'
  ].join('\n'), ctx);
  return ctx.api;
}

console.log('what each column becomes');
const cats = [{ id: 'g', name: 'Groceries' }, { id: 'r', name: 'Affitto' }, { id: 'f', name: 'Divertimento' }];
const w = world({ cats });
const use = w.planImportDefaults(table, cats);
const as = use.map((u) => u.as + (u.catId ? ':' + u.catId : ''));
ok('income columns are income; the sheet’s totals step aside for them', as[0] === 'income' &&
  as[1] === 'income' && as[5] === 'skip' && as[6] === 'skip', as);
ok('Affitto goes to Affitto, Spesa to Groceries, Svago to Divertimento (synonyms)',
  as[2] === 'cat:r' && as[3] === 'cat:g' && as[4] === 'cat:f', as);
const cats2 = [{ id: 'c', name: 'Casa' }, { id: 'a', name: 'Affitto/mutuo' }, { id: 'm', name: 'Auto/Moto' },
  { id: 'x', name: 'Altro (Casa)' }];
const w2 = world({ cats: cats2 });
ok('"Affitto" is the "Affitto/mutuo" category before the Casa synonym',
  w2.planImportDefaults(table, cats2)[2].catId === 'a', w2.planImportDefaults(table, cats2)[2]);
ok('"Auto" is "Auto/Moto"; "Casa" is Casa, not "Altro (Casa)"',
  w2.planImportDefaults({ columns: [{ name: 'Auto', kind: 'expense' }, { name: 'Casa', kind: 'expense' }] }, cats2)
    .map((u) => u.catId).join() === 'm,c');
const bare = w.planImportDefaults(summary, cats);
ok('a sheet with only a planned total puts it in the budget', bare[0].as === 'budget', bare);
ok('a column with no category of its name goes in the budget alone',
  world({ cats: [] }).planImportDefaults(table, [])[2].as === 'budget');

console.log('the months it plans');
const def = new Array(12).fill(1030);
const res = w.planFromTable(table, use, { defBudget: def, limits: { g: 280 }, usualIncome: 0, skipCats: [] });
ok('each month’s budget is its spending columns', res.rows[0].budget === 1030 && res.rows[7].budget === 1580,
  res.rows.map((r) => r.budget));
ok('income adds the bonus in', res.rows[5].income === 2400 && res.rows[0].income === 1500,
  res.rows.map((r) => r.income));
ok('the usual income is the commonest month', res.income === 1500, res.income);
ok('a month equal to the default budget keeps no budget of its own',
  res.months[0].budget === null && res.months[7].budget === 1580, [res.months[0].budget, res.months[7].budget]);
ok('only bonus months keep an income', res.months[0].income === null && res.months[11].income === 2600,
  [res.months[0].income, res.months[11].income]);
ok('limits equal to the usual one aren’t exceptions', !('g' in res.months[0].cats) &&
  res.months[0].cats.r === 600 && res.months[7].cats.f === 700, res.months[0].cats);

const kept = w.planFromTable(table, use, { defBudget: def, limits: {}, usualIncome: 1600, skipCats: ['r'] });
ok('a category the budget keeps out gets its limit, not budget', kept.rows[0].budget === 430 &&
  kept.months[0].cats.r === 600, [kept.rows[0].budget, kept.months[0].cats]);
ok('an income already set stays the usual one', kept.income === 1600 && kept.months[0].income === 1500,
  [kept.income, kept.months[0].income]);

const skipAll = w.planFromTable(table, use.map((u) => (u.as === 'income' ? { as: 'skip' } : u)),
  { defBudget: def, limits: {}, usualIncome: 0 });
ok('income left out: no income planned', skipAll.income === null && skipAll.rows[5].income === 0);

console.log('into the stored plan');
const here = { income: 1400, months: {
  '2031-08': { budget: 2000, note: 'Ferie' },
  '2031-03': { budget: 900 },
  '2030-12': { budget: 1800, note: 'Natale' }
} };
const merged = w.withImportedPlan(here, 2031, res);
ok('a note written here stays', merged.months['2031-08'].note === 'Ferie' && merged.months['2031-08'].budget === 1580,
  merged.months['2031-08']);
ok('a budget planned here is replaced (March matches the default now)',
  merged.months['2031-03'] && !('budget' in merged.months['2031-03']), merged.months['2031-03']);
ok('other years are left alone', merged.months['2030-12'].note === 'Natale');
ok('the usual income comes from the import', merged.income === 1500, merged.income);
ok('category limits are stored per month', merged.months['2031-01'].cats.r === 600, merged.months['2031-01']);
ok('nothing to keep: null', w.withImportedPlan(null, 2031, { income: null, months: { 0: { budget: null, cats: {} } } }) === null);

console.log('last year’s month');
const tx = (date, amount, extra) => Object.assign({ id: date + amount, date, amount, type: 'expense', categoryId: 'g' }, extra || {});
const h = world({ cats, txs: [
  tx('2030-08-03', 400), tx('2030-08-20', 250.5), tx('2030-09-01', 99),
  tx('2030-08-10', 600, { categoryId: 'r' }), tx('2030-08-11', 50, { excludeFromBudget: true }),
  { id: 'in', date: '2030-08-27', amount: 1500, type: 'income' }
], budgetSkip: { categories: ['r'] } });
ok('what August cost in the budget', h.spentInBudget(2030, 7) === 650.5, h.spentInBudget(2030, 7));
ok('rent kept out and a one-off kept out don’t count; income doesn’t either', h.spentInBudget(2030, 7) === 650.5);
ok('an empty month is 0', h.spentInBudget(2029, 7) === 0);

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
