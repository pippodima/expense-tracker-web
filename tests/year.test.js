/* Stats → Trends → "The year" (js/app/views/stats-year.js). Runs the real yearData,
   balanceAt, yearRollup and yearCSVRows on top of the real ledger(), trip and group
   helpers, with a pinned "today". The rule that matters most: income − expenses
   for the year equals the change in the balance, trips and refunds included. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const { src, refundCore } = require('./app-source');
const ROOT = path.resolve(__dirname, '..');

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

const baseCtx = vm.createContext({ ...lang, Intl, Date, Math, Number, String, Array, Object });
vm.runInContext(fs.readFileSync(ROOT + '/js/util.js', 'utf8') + '\nglobalThis.U = U;', baseCtx);
const realU = baseCtx.U;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? '  — got ' + JSON.stringify(got) : '')); }
};
const near = (a, b) => Math.abs(a - b) < 0.005;
const sum = (a) => a.reduce((s, v) => s + (v || 0), 0);

const CATS = [
  { id: 'rent', name: 'Affitto', icon: '🏠', color: 'yellow' },
  { id: 'cond', name: 'Condominio', icon: '🏢', color: 'yellow' },
  { id: 'food', name: 'Groceries', icon: '🛒', color: 'green' },
  { id: 'sal', name: 'Salary', icon: '💰', color: 'aqua' }
];

function world(txs, opts = {}) {
  const today = opts.today || '2026-04-15';
  const U = Object.assign(Object.create(null), realU, { todayISO: () => today });
  const DB = {
    state: { transactions: txs, categories: opts.cats || CATS,
      accounts: opts.accounts || [{ id: 'a', startingBalance: 1000 }, { id: 'b', startingBalance: 500 }],
      meta: Object.assign({ trips: [] }, opts.meta || {}) },
    category: (id) => (opts.cats || CATS).find((c) => c.id === id) || null
  };
  const ctx = vm.createContext({ ...lang, console, Date, Math, Number, String, Array, Object, Map, Set,
    U, DB, merchantKey: (s) => String(s || '').toUpperCase().split(/\s+/)[0] });
  vm.runInContext([
    refundCore,
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    extract('tripForDate'), extract('isProtectedRecurring'), extract('isMonthlyTotal'), extract('tripExpenseOf'),
    extract('budgetSkipCfg'), extract('budgetSkipReason'), extract('countsInStats'),
    line('const categoryGroups ='), extract('groupById'), line('const groupOf ='),
    extract('hasGroups'), extract('groupSections'),
    line('const YEAR_TRIPS ='), extract('yearElapsedMonths'), extract('balanceAt'),
    extract('yearData'), extract('yearRollup'), extract('yearCSVRows'),
    'globalThis.api = { yearData, balanceAt, yearRollup, yearCSVRows, yearElapsedMonths };'
  ].join('\n'), ctx);
  return ctx.api;
}

const tx = (type, date, amount, categoryId, extra) =>
  Object.assign({ id: Math.random().toString(36).slice(2), type, date, amount, categoryId, accountId: 'a' }, extra);

const YEAR = [
  tx('income', '2026-01-27', 1700, 'sal'), tx('income', '2026-02-27', 1700, 'sal'),
  tx('income', '2026-03-27', 1700, 'sal'),
  tx('expense', '2026-01-05', 700, 'rent'), tx('expense', '2026-02-05', 700, 'rent'),
  tx('expense', '2026-03-05', 700, 'rent'), tx('expense', '2026-03-10', 120, 'cond'),
  tx('expense', '2026-01-12', 80.5, 'food'), tx('expense', '2026-02-12', 95.25, 'food'),
  tx('transfer', '2026-02-01', 300, null, { toAccountId: 'b' }),
  tx('expense', '2025-12-20', 999, 'food')                 // last year: not in 2026
];

console.log('totals and months');
{
  const d = world(YEAR).yearData(2026);
  ok('income by month', d.income.slice(0, 4).join() === '1700,1700,1700,0', d.income);
  ok('expenses by month', near(d.expense[0], 780.5) && near(d.expense[1], 795.25) && near(d.expense[2], 820));
  ok('net = income − expenses', d.net.every((v, m) => near(v, d.income[m] - d.expense[m])));
  ok('a transfer is neither income nor spending', near(sum(d.income), 5100) && near(sum(d.expense), 2395.75));
  ok('rows biggest first', d.expRows.map((r) => r.id).join() === 'rent,food,cond', d.expRows.map((r) => r.id));
  ok('row values per month', d.expRows[0].values.slice(0, 3).join() === '700,700,700');
  ok('income rows by category', d.incRows.length === 1 && d.incRows[0].total === 5100);
  ok('4 months started by mid-April', d.elapsed === 4);
}

console.log('balance');
{
  const api = world(YEAR);
  const d = api.yearData(2026);
  ok('January ends at starting balances + January', near(d.balance[0], 1500 - 999 + 1700 - 780.5), d.balance[0]);
  ok('April (current) is today\'s balance', near(d.balance[3], api.balanceAt('2026-04-15')));
  ok('months not started yet are blank', d.balance.slice(4).every((v) => v === null));
  ok('the year\'s net equals the balance change',
    near(d.balance[3] - api.balanceAt('2025-12-31'), sum(d.net)), [d.balance[3], sum(d.net)]);
  const past = api.yearData(2025);
  ok('a past year: all twelve months, average over 12', past.balance.every((v) => v !== null) && past.elapsed === 12);
  ok('a future year: nothing started', api.yearData(2027).elapsed === 0 &&
    api.yearData(2027).balance.every((v) => v === null));
}

console.log('trips kept out of Stats get their own row');
{
  const trip = { id: 't', name: 'Lisbon', from: '2026-03-14', to: '2026-03-18', budget: 0 };
  const txs = YEAR.concat([tx('expense', '2026-03-15', 250, 'food')]);
  const d = world(txs, { meta: { trips: [trip] } }).yearData(2026);
  const trips = d.expRows.find((r) => r.id === '__trips');
  ok('the trip spending is a row of its own', trips && near(trips.total, 250), trips);
  ok('...listed last', d.expRows[d.expRows.length - 1].id === '__trips');
  ok('...and still in Expenses, so net matches the balance', near(d.expense[2], 1070));
  ok('Groceries stays without it', near(d.expRows.find((r) => r.id === 'food').total, 175.75));
  const shown = world(txs, { meta: { trips: [trip], tripSettings: { excludeFromStats: false } } }).yearData(2026);
  ok('with trips counted in Stats there is no trips row', !shown.expRows.some((r) => r.id === '__trips'));
}

console.log('refunds net in their expense\'s month; balance unchanged');
{
  const e = tx('expense', '2026-02-20', 100, 'food', { id: 'E' });
  const r = tx('income', '2026-03-02', 40, 'food', { id: 'R', refundOf: 'E' });
  const api = world(YEAR.concat([e, r]));
  const d = api.yearData(2026);
  ok('February spends 60 more, not 100', near(d.expense[1], 795.25 + 60), d.expense[1]);
  ok('March income has no refund in it', near(d.income[2], 1700));
  ok('net still matches the balance change',
    near(d.balance[3] - api.balanceAt('2025-12-31'), sum(d.net)));
}

console.log('groups roll up');
{
  const cats = CATS.map((c) => (c.id === 'rent' || c.id === 'cond' ? Object.assign({}, c, { groupId: 'casa' }) : c));
  const api = world(YEAR, { cats, meta: { categoryGroups: [{ id: 'casa', name: 'Casa', icon: '🏠' }] } });
  const d = api.yearData(2026);
  const rows = api.yearRollup(d.expRows);
  ok('Casa first, Groceries after', rows.map((r) => r.id).join() === 'g:casa,food', rows.map((r) => r.id));
  ok('Casa holds rent + condominio', near(rows[0].total, 2220) && rows[0].children.length === 2);
  ok('Casa per month', near(rows[0].values[2], 820));
  const flat = world(YEAR).yearRollup(world(YEAR).yearData(2026).expRows);
  ok('no groups: rows unchanged', flat.length === 3 && !flat.some((r) => r.children));
}

console.log('export');
{
  const trip = { id: 't', name: 'Lisbon', from: '2026-03-14', to: '2026-03-18' };
  const cats = CATS.map((c) => (c.id === 'rent' || c.id === 'cond' ? Object.assign({}, c, { groupId: 'casa' }) : c));
  const api = world(YEAR.concat([tx('expense', '2026-03-15', 250, 'food')]),
    { cats, meta: { trips: [trip], categoryGroups: [{ id: 'casa', name: 'Casa', icon: '🏠' }] } });
  const rows = api.yearCSVRows(2026);
  const head = rows[0];
  ok('header: Group, Expenses, 12 months with the year, Total, Average',
    head[0] === 'Group' && head[1] === 'Expenses' && head.length === 16 && /2026$/.test(head[2]) &&
    head[14] === 'Total' && head[15] === 'Average', head);
  const casa = rows.find((r) => r[0] === 'Casa');
  ok('a group is a total row', casa && casa[1] === 'Total' && casa[4] === '820,00', casa);
  const food = rows.find((r) => r[1] === 'Groceries');
  ok('trip spending goes back to its category in the file', food && food[4] === '250,00', food);
  ok('an empty month is an empty cell', food[5] === '');
  const expSection = rows.slice(1, rows.findIndex((r) => r.length === 0));
  const expTotal = expSection.filter((r) => r[1] !== 'Total')
    .reduce((s, r) => s + Number(String(r[14]).replace(',', '.')), 0);
  ok('the file\'s categories add up to the year\'s expenses', near(expTotal, 2395.75 + 250), expTotal);
  const incHead = rows.find((r) => r[1] === 'Income');
  ok('income is its own section after a blank line', incHead && rows[rows.indexOf(incHead) - 1].length === 0);
  ok('average over months elapsed', rows.find((r) => r[1] === 'Salary')[15] === '1275,00');
}

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
