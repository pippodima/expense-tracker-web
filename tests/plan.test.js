/* The yearly plan (docs/design/monthly-plan.md, phase 1): a month's own budget and
   category limits on top of the defaults. Runs the real budgetAmountFor, catLimitFor,
   catBudgetStatus, budgetStatus, cleanPlanMonth, mergePlans and plannedMonthsAhead. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { src, refundCore } = require('./app-source');

const baseCtx = vm.createContext({ ...lang, Intl, Date, Math, Number, String, Array, Object });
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
  const ctx = vm.createContext({ ...lang, console, Date, Math, Number, String, Array, Object, Map, Set,
    U, DB, ui, fmtEUR: (v) => U.fmtEUR(v).replace(/\u00a0/g, ' '),
    merchantKey: (s) => String(s || '').toUpperCase() });
  vm.runInContext([
    refundCore,
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    'const periodRange = () => U.monthRange(ui.period.y, ui.period.m0);',
    'const inRange = (t, r) => t.date >= r.from && t.date <= r.to;',
    line('const catBudgets ='), line('const planMonthKey ='), line('const cents ='), line('const dayNum ='),
    extract('tripForDate'), extract('isProtectedRecurring'), extract('isMonthlyTotal'), extract('tripExpenseOf'),
    extract('budgetSkipCfg'), extract('budgetSkipReason'), extract('countsInBudget'),
    extract('budgetAmountFor'), extract('budgetStatus'), extract('catLimitFor'), extract('catBudgetStatus'),
    extract('cleanPlanMonth'), extract('mergePlans'), extract('plannedMonthsAhead'),
    extract('incomeFor'), extract('hasPlanFor'), extract('tripBudgetsByMonth'), extract('yearPlan'),
    extract('yearCompleteMonths'), extract('planHeadline'),
    'globalThis.api = { budgetAmountFor, budgetStatus, catLimitFor, catBudgetStatus, cleanPlanMonth,' +
      ' mergePlans, plannedMonthsAhead, incomeFor, hasPlanFor, tripBudgetsByMonth, yearPlan,' +
      ' yearCompleteMonths, planHeadline };'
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

console.log('planned income (phase 2)');
{
  const plan = { income: 2000, months: { '2027-06': { income: 3000 }, '2027-08': { budget: 2150 } } };
  const w = world({ plan });
  ok('a bonus month has its own income', w.incomeFor(2027, 5) === 3000);
  ok('other months the usual one', w.incomeFor(2027, 7) === 2000 && w.incomeFor(2027, 0) === 2000);
  ok('no plan, no income', world().incomeFor(2027, 5) === null);
  ok('a year with planned income has a plan', w.hasPlanFor(2027) && w.hasPlanFor(2030));
  ok('a year with only its own months planned has one', world({ plan: { months: { '2027-08': { budget: 1 } } } }).hasPlanFor(2027));
  ok('…and the next year doesn\'t', !world({ plan: { months: { '2027-08': { budget: 1 } } } }).hasPlanFor(2028));
  ok('no plan at all, no plan for any year', !world().hasPlanFor(2027));
}

console.log('trip budgets are planned spending');
{
  // 900 € over 9 days, 28 July to 5 August: 4 days in July, 5 in August
  const trips = [{ name: 'Sardinia', from: '2027-07-28', to: '2027-08-05', budget: 900 },
    { name: 'No budget', from: '2027-03-01', to: '2027-03-04' }];
  const w = world({ trips });
  const t = w.tripBudgetsByMonth(2027);
  ok('split by days across two months', t[6] === 400 && t[7] === 500, [t[6], t[7]]);
  ok('a trip without a budget plans nothing', t[2] === 0);
  ok('nothing in other months', t.reduce((s, v) => s + v, 0) === 900);
  const across = world({ trips: [{ from: '2026-12-30', to: '2027-01-02', budget: 400 }] }).tripBudgetsByMonth(2027);
  ok('a trip over New Year: this year gets its share', across[0] === 200, across[0]);
}

console.log('the year: planned and actual saving');
{
  const plan = { income: 2000, months: { '2027-06': { income: 3000 }, '2027-08': { budget: 2150 } } };
  const trips = [{ name: 'Sardinia', from: '2027-07-28', to: '2027-08-05', budget: 900 }];
  const txs = [exp('2027-03-10', 120, 'auto'), exp('2027-03-11', 30, 'cibo'),
    Object.assign(exp('2027-04-02', 80, 'cibo'), { excludeFromBudget: true })];
  const w = world({ plan, trips, txs, today: '2027-11-15',
    budget: { amount: 800, mode: 'daily' } });
  const p = w.yearPlan(2027);
  ok('planned spending is the budget plus trip budgets', p.spend[6] === 1200 && p.spend[7] === 2650 && p.spend[0] === 800,
    [p.spend[6], p.spend[7], p.spend[0]]);
  ok('planned saving: income − budget − trips', p.saving[0] === 1200 && p.saving[5] === 2200 && p.saving[7] === -650,
    [p.saving[0], p.saving[5], p.saving[7]]);
  ok('a year of it', Math.round(p.saving.reduce((s, v) => s + v, 0)) === 2000 * 11 + 3000 - 800 * 11 - 2150 - 900);
  ok('one-offs kept out of the budget are counted on their own', p.outside[3] === 80 && p.outside[2] === 0, p.outside.slice(2, 4));
  ok('with income planned, it says so', p.hasIncome);
  const noInc = world({ plan: { months: { '2027-08': { budget: 2150 } } } }).yearPlan(2027);
  ok('without planned income there is no planned saving', noInc.saving.every((v) => v === null) && !noInc.hasIncome);
}

console.log('the headline');
{
  const w = world();
  ok('months that are over', w.yearCompleteMonths(2027, '2027-11-15') === 10 &&
    w.yearCompleteMonths(2026, '2027-11-15') === 12 && w.yearCompleteMonths(2028, '2027-11-15') === 0);
  const saving = new Array(12).fill(250), net = new Array(12).fill(0);
  for (let m = 0; m < 10; m++) net[m] = 240;
  const h = w.planHeadline(2027, saving, net, 10);
  ok('planned for the year, and where it stands at the end of the last full month',
    h === 'Planned to save 3.000,00 € in 2027. By the end of Ottobre: 2.400,00 € saved, against 2.500,00 € planned.', h);
  ok('a year that is over says what was saved',
    w.planHeadline(2026, saving, net, 12) === 'Planned to save 3.000,00 € in 2026. Saved 2.400,00 €.');
  const lost = new Array(12).fill(-100);
  ok('a year that went backwards says so plainly',
    w.planHeadline(2026, saving, lost, 12) === 'Planned to save 3.000,00 € in 2026. Spent 1.200,00 € more than came in.',
    w.planHeadline(2026, saving, lost, 12));
  ok('…and so far, too', w.planHeadline(2027, saving, lost, 10).endsWith(
    'By the end of Ottobre: 1.000,00 € more spent than came in, against 2.500,00 € planned.'));
  ok('a year not started yet only says the plan', w.planHeadline(2028, saving, net, 0) === 'Planned to save 3.000,00 € in 2028.');
  ok('nothing without planned income', w.planHeadline(2027, new Array(12).fill(null), net, 10) === null);
}

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
