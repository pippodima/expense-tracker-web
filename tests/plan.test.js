/* The yearly plan (docs/design/monthly-plan.md, phase 1): a month's own budget and
   category limits on top of the defaults. Runs the real budgetAmountFor, catLimitFor,
   catBudgetStatus, budgetStatus, cleanPlanMonth, mergePlans and plannedMonthsAhead. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { src, refundCore } = require('./app-source');

const baseCtx = vm.createContext({ Intl, Date, Math, Number, String, Array, Object });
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
const line = (prefix) => {
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('not found: ' + prefix);
  return src.slice(i, src.indexOf('\n', i));
};

function world({ today = '2027-08-10', budget = { amount: 800, mode: 'daily' }, plan = null,
  categoryBudgets = null, trips = [], txs = [] } = {}) {
  const U = Object.assign(Object.create(null), realU, { todayISO: () => today });
  const DB = {
    state: { transactions: txs.slice(), meta: { budget, plan, categoryBudgets, trips,
      subscriptions: { confirmed: {} } } },
    category: () => null
  };
  const ui = { period: { type: 'month', y: Number(today.slice(0, 4)), m0: Number(today.slice(5, 7)) - 1 } };
  const ctx = vm.createContext({ console, Date, Math, Number, String, Array, Object, Map, Set,
    U, DB, ui, merchantKey: (s) => String(s || '').toUpperCase() });
  vm.runInContext([
    refundCore,
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    'const periodRange = () => U.monthRange(ui.period.y, ui.period.m0);',
    'const inRange = (t, r) => t.date >= r.from && t.date <= r.to;',
    line('const catBudgets ='), line('const planMonthKey ='), line('const cents ='),
    extract('tripForDate'), extract('isProtectedRecurring'), extract('isMonthlyTotal'), extract('tripExpenseOf'),
    extract('budgetSkipCfg'), extract('budgetSkipReason'), extract('countsInBudget'),
    extract('budgetAmountFor'), extract('budgetStatus'), extract('catLimitFor'), extract('catBudgetStatus'),
    extract('cleanPlanMonth'), extract('mergePlans'), extract('plannedMonthsAhead'),
    'globalThis.api = { budgetAmountFor, budgetStatus, catLimitFor, catBudgetStatus, cleanPlanMonth,' +
      ' mergePlans, plannedMonthsAhead };'
  ].join('\n'), ctx);
  return ctx.api;
}

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  \x1b[32m✓\x1b[0m ' + label);
  else { fails++; console.log('  \x1b[31m✗\x1b[0m ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const near = (a, b) => Math.abs(a - b) < 0.005;
const exp = (date, amount, categoryId = 'svago') =>
  ({ id: 'x' + date + amount, date, amount, type: 'expense', categoryId, accountId: 'a', note: '' });

const august = { months: { '2027-08': { budget: 2150, cats: { svago: 900 }, note: 'Holidays' } } };

console.log('which budget a month has');
{
  const w = world({ plan: august, categoryBudgets: { svago: 150, casa: 50 } });
  ok('a planned month has its own budget', w.budgetAmountFor(2027, 7) === 2150, w.budgetAmountFor(2027, 7));
  ok('any other month keeps the default', w.budgetAmountFor(2027, 6) === 800);
  ok('the default is still there underneath', w.budgetAmountFor(2027, 7, true) === 800);
  ok('a category planned for the month', w.catLimitFor('svago', 2027, 7) === 900);
  ok('…and its usual limit elsewhere', w.catLimitFor('svago', 2027, 6) === 150);
  ok('a category not in the plan keeps its limit that month', w.catLimitFor('casa', 2027, 7) === 50);
  ok('no limit at all is null', w.catLimitFor('nope', 2027, 7) === null);
}
{
  const w = world({ budget: { perDay: 25, amount: 775, mode: 'daily' },
    plan: { months: { '2027-02': { cats: { svago: 300 } } } } });
  ok('a per-day default still follows the month length', w.budgetAmountFor(2027, 0) === 775 && w.budgetAmountFor(2027, 1) === 700,
    [w.budgetAmountFor(2027, 0), w.budgetAmountFor(2027, 1)]);
  ok('a month planning only a category keeps the default budget', w.budgetAmountFor(2027, 1) === 700);
}

console.log('August is not a failure');
{
  // 10 August: 1.200 € of holiday so far. On the 800 € default that's 400 over.
  const txs = [exp('2027-08-02', 700), exp('2027-08-05', 500)];
  const flat = world({ txs }).budgetStatus();
  const planned = world({ txs, plan: august }).budgetStatus();
  ok('without a plan the month is over', flat.monthRemaining < 0, flat.monthRemaining);
  ok('with the plan it has 950 € left', near(planned.monthRemaining, 950), planned.monthRemaining);
  ok('today spreads what\'s left over the 22 days left', near(planned.todayBudget, 950 / 22), planned.todayBudget);
  ok('it says the month is planned, with its note', planned.planned && planned.planNote === 'Holidays');
  ok('…and what the default would have been', planned.defaultAmount === 800);
  ok('the default\'s per-day figure doesn\'t apply to it',
    world({ txs, budget: { perDay: 25, amount: 775, mode: 'daily' }, plan: august }).budgetStatus().perDay === null);
  ok('an unplanned month says so', flat.planned === false);
}
{
  const bs = world({ budget: null, plan: august }).budgetStatus();
  ok('a planned month works with no default budget', bs && bs.amount === 2150 && bs.mode === 'daily', bs && bs.amount);
  ok('…and other months still have none', world({ budget: null, plan: august, today: '2027-09-03' }).budgetStatus() === null);
}

console.log('category limits follow the month');
{
  const w = world({ plan: august, categoryBudgets: { svago: 150 }, txs: [exp('2027-08-02', 700)] });
  const aug = w.catBudgetStatus('svago', { from: '2027-08-01', to: '2027-08-31' });
  ok('August\'s leisure is measured against 900 €', aug.limit === 900 && !aug.over, aug);
  const jul = w.catBudgetStatus('svago', { from: '2027-07-01', to: '2027-07-31' });
  ok('July against 150 €', jul.limit === 150);
}

console.log('what gets stored');
{
  const w = world();
  ok('an empty month is no month', w.cleanPlanMonth({ budget: null, cats: {}, note: '  ' }) === null);
  const m = w.cleanPlanMonth({ budget: 2150.004, cats: { a: 0, b: 99.999 }, note: ' Holidays ' });
  ok('amounts in cents, zero limits dropped, note trimmed',
    m.budget === 2150 && m.cats.b === 100 && !('a' in m.cats) && m.note === 'Holidays', m);
  ok('a note alone is worth keeping', w.cleanPlanMonth({ note: 'Exams' }).note === 'Exams');
}

console.log('counting planned months');
{
  const w = world({ today: '2027-08-10', plan: { months: { '2027-06': { budget: 1 }, '2027-08': { budget: 1 }, '2027-12': { budget: 1 } } } });
  ok('this month and later ones count, earlier ones don\'t', w.plannedMonthsAhead() === 2, w.plannedMonthsAhead());
}

console.log('a backup\'s plan');
{
  const w = world();
  const here = { months: { '2027-08': { budget: 2000 } } };
  const incoming = { months: { '2027-08': { budget: 9999 }, '2027-12': { budget: 1750, cats: { old: 300 } } } };
  const merged = w.mergePlans(here, incoming, new Map([['old', 'new']]));
  ok('a month planned here stays as it is', merged.months['2027-08'].budget === 2000);
  ok('a month only in the backup comes in', merged.months['2027-12'].budget === 1750);
  ok('its categories are renamed to this device\'s ids', merged.months['2027-12'].cats.new === 300 &&
    !('old' in merged.months['2027-12'].cats));
  ok('nothing here: the backup\'s plan is taken', w.mergePlans(null, incoming, new Map()).months['2027-08'].budget === 9999);
  ok('nothing in the backup: this plan is kept', w.mergePlans(here, null, new Map()) === here);
}

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
