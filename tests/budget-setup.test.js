/* Setting a budget up from history: the suggested daily amount, the fixed costs
   offered for leaving out, and the one-line summary. Runs the real
   recentSpendMonths / fixedCategoryCandidates / suggestDailyBudget / budgetSummary. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const src = require('./app-source').src;

const baseCtx = vm.createContext({ ...lang, console, Intl, Date, Math, Number, String, Array, Object,
  JSON, isFinite, crypto: { randomUUID: () => 'x' },
  window: { matchMedia: () => ({ matches: false }) },
  document: { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {},
    addEventListener() {} }), body: { appendChild() {} }, querySelector: () => null },
  navigator: {}, URL: { createObjectURL: () => '', revokeObjectURL() {} }, Blob: class {} });
vm.runInContext(fs.readFileSync(ROOT + '/js/util.js', 'utf8') + '\nglobalThis.U = U;', baseCtx);
const realU = baseCtx.U;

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

function world({ today = '2026-12-07', txs = [], meta = {} } = {}) {
  const U = Object.assign(Object.create(null), realU, { todayISO: () => today });
  const DB = {
    state: { transactions: txs.slice(),
      meta: Object.assign({ trips: [], subscriptions: { confirmed: {} } }, meta) },
    category: (id) => ({ id, name: id })
  };
  const ctx = vm.createContext({ ...lang, console, Date, Math, Number, String, Array, Object, Map, Set,
    U, DB, ui: { period: { type: 'month', y: 2026, m0: 11 } }, fmtEUR: U.fmtEUR,
    merchantKey: (s) => String(s || '').toUpperCase().split(/\s+/)[0] });
  vm.runInContext([
    require('./app-source').refundCore,
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    extract('median'), extract('budgetSkipCfg'), extract('budgetSkipReason'),
    extract('tripForDate'), extract('isProtectedRecurring'), extract('isMonthlyTotal'), extract('tripExpenseOf'),
    extract('countsInBudget'), extract('recentSpendMonths'), extract('fixedCategoryCandidates'),
    extract('suggestDailyBudget'), extract('plannedMonthsAhead'), extract('budgetSummary'),
    'globalThis.api = { recentSpendMonths, fixedCategoryCandidates, suggestDailyBudget, budgetSummary };'
  ].join('\n'), ctx);
  return ctx.api;
}

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  \x1b[32m✓\x1b[0m ' + label);
  else { fails++; console.log('  \x1b[31m✗\x1b[0m ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

let n = 0;
const tx = (date, amount, categoryId, extra) => Object.assign(
  { id: 't' + (n++), type: 'expense', date, amount, categoryId, accountId: 'a' }, extra || {});

/* Four months: rent and internet the same each month, groceries all over the place,
   electricity every other month. 30-day months, so per-day maths stays readable. */
const months = ['2026-06', '2026-07', '2026-08', '2026-09'];
const history = [];
months.forEach((m, i) => {
  history.push(tx(m + '-01', 650, 'rent'));
  history.push(tx(m + '-05', 21.9 + (i === 2 ? 1 : 0), 'internet'));
  history.push(tx(m + '-10', [180, 320, 240, 410][i], 'groceries'));
  if (i % 2 === 0) history.push(tx(m + '-20', 120, 'power'));
});

console.log('recent months');
{
  const api = world({ today: '2026-10-07', txs: [...history, tx('2026-10-02', 50, 'groceries')] });
  const keys = api.recentSpendMonths(3).map((m) => m.key);
  ok('the three before this month, oldest first', keys.join() === '2026-07,2026-08,2026-09', keys);
  const old = world({ today: '2027-12-07', txs: history }).recentSpendMonths(2).map((m) => m.key);
  ok('old history still counts when nothing is newer', old.join() === '2026-08,2026-09', old);
}

console.log('fixed costs');
{
  const api = world({ today: '2026-10-07', txs: history });
  const ids = api.fixedCategoryCandidates().map((f) => f.id);
  ok('rent is fixed', ids.includes('rent'), ids);
  ok('internet is fixed, a 1 € wobble included', ids.includes('internet'), ids);
  ok('groceries are not', !ids.includes('groceries'), ids);
  ok('every-other-month electricity is not', !ids.includes('power'), ids);
  // One total a month, like a yearly sheet: steady-ish, but still everyday spending
  const dining = world({ today: '2026-10-07', txs: [...history,
    ...months.map((m, i) => tx(m + '-28', [235.78, 207.98, 210.5, 206.85][i], 'dining'))] });
  ok('dining out that moves a few % a month is not fixed',
    !dining.fixedCategoryCandidates().some((f) => f.id === 'dining'));
  ok('biggest first', ids[0] === 'rent', ids);
  const already = world({ today: '2026-10-07', txs: history,
    meta: { budgetSkip: { categories: ['rent'], keywords: [] } } }).fixedCategoryCandidates();
  ok('a category already kept out is not offered again', !already.some((f) => f.id === 'rent'));
  const short = world({ today: '2026-10-07', txs: history.filter((t) => t.date >= '2026-08') });
  ok('two months are not enough to call anything fixed', short.fixedCategoryCandidates().length === 0);
}

console.log('suggested daily budget');
{
  const api = world({ today: '2026-10-07', txs: history });
  // Jul 650+21.9+320 = 991.9 / 31; Aug 650+22.9+240+120 = 1032.9 / 31; Sep 650+21.9+410 = 1081.9 / 30
  const all = api.suggestDailyBudget();
  ok('median of the last three months, per day, whole euros', all === 33, all);
  const free = api.suggestDailyBudget(['rent', 'internet']);
  // Jul 320/31 = 10.3, Aug 360/31 = 11.6, Sep 410/30 = 13.7 → 11.6 → 12
  ok('leaving out fixed costs lowers it', free === 12, free);
  const kept = world({ today: '2026-10-07', txs: history,
    meta: { budgetSkip: { categories: ['groceries'], keywords: [] } } }).suggestDailyBudget(['rent', 'internet']);
  ok('what the budget already keeps out stays out', kept < free, kept);
  ok('no history, no suggestion', world({ txs: [] }).suggestDailyBudget() === null);
  const tiny = world({ today: '2026-10-07', txs: [tx('2026-09-03', 5, 'coffee')] }).suggestDailyBudget();
  ok('never below 1 €', tiny === 1, tiny);
}

console.log('summary');
{
  const s = (b) => world({ meta: { budget: b } }).budgetSummary();
  ok('per day', s({ perDay: 25, amount: 775, mode: 'daily' }) === '25,00 € a day', s({ perDay: 25 }));
  ok('a month, spread', /800,00.*a month · spread per day/.test(s({ amount: 800, mode: 'daily' })));
  ok('a month, capped', /monthly cap/.test(s({ amount: 800, mode: 'monthly' })));
  ok('none', s(null) === null && s({ amount: 0 }) === null);
}

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
