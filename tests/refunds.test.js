/* Linked refunds (js/app/refunds.js). A refund linked to its expense stops being
   income and comes off that expense, in the expense's month and category. Runs the
   real ledger / refundRemaining / refundLine, the real budgetStatus and tripTotals
   on top of them, and the real mergeBackup's id remap. Dates are pinned. */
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

function world(txs, opts = {}) {
  const today = opts.today || '2026-03-20';
  const U = Object.assign(Object.create(null), realU, { todayISO: () => today });
  let seq = 0;
  U.uid = () => 'new' + (++seq);
  const DB = {
    state: { transactions: txs, categories: [], accounts: [], rules: [], presets: [],
      meta: Object.assign({ trips: [] }, opts.meta || {}) },
    category: () => null, account: () => null,
    dupKey: (d, s, n) => d + '|' + s.toFixed(2) + '|' + String(n || '').trim().toLowerCase(),
    dupMatcher() {
      const left = this.state.transactions.map((t) => [this.dupKey(t.date, t.type === 'income' ? t.amount : -t.amount, t.note), t.id]);
      return { use() {}, take(key) { const i = left.findIndex(([k]) => k === key); return i < 0 ? null : left.splice(i, 1)[0][1]; } };
    },
    async put(store, o) { if (!o.id) o.id = U.uid(); this.state[store].push(o); return o; },
    async bulkPut(store, list) {
      for (const o of list) { if (!o.id) o.id = U.uid(); this.state[store].push(o); }
    },
    async setMeta(k, v) { this.state.meta[k] = v; }
  };
  const ui = { period: { type: 'month', y: Number(today.slice(0, 4)),
    m0: Number(today.slice(5, 7)) - 1 } };
  const ctx = vm.createContext({ ...lang, console, Date, Math, Number, String, Array, Object, Map, Set,
    U, DB, ui, fmtEUR: U.fmtEUR, bumpChanges: async () => {},
    merchantKey: (s) => String(s || '').toUpperCase().split(/\s+/)[0] });
  vm.runInContext([
    refundCore,
    extract('refundsOf'), extract('refundRemaining'),
    line('const shortDate ='), extract('refundLine'),
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    extract('tripForDate'), extract('isProtectedRecurring'), extract('isMonthlyTotal'), extract('tripExpenseOf'),
    extract('budgetSkipCfg'), extract('budgetSkipReason'),
    extract('countsInStats'), extract('countsInBudget'), extract('budgetAmountFor'), extract('budgetStatus'),
    extract('countsAsTripSpending'), extract('tripTagged'), extract('tripBookedAhead'),
    extract('tripTotals'),
    extract('mergeTrips'), 'async ' + extract('mergeBackup'),
    'globalThis.api = { ledger, rawTx, refundRemaining, refundLine, budgetStatus, tripTotals, mergeBackup };'
  ].join('\n'), ctx);
  return { api: ctx.api, DB };
}

const exp = (id, date, amount, extra) =>
  Object.assign({ id, type: 'expense', date, amount, categoryId: 'shop', accountId: 'a', note: 'AMAZON' }, extra);
const inc = (id, date, amount, extra) =>
  Object.assign({ id, type: 'income', date, amount, categoryId: 'shop', accountId: 'a', note: 'Rimborso' }, extra);
const sum = (list, type) => list.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);

console.log('ledger: nothing linked is today\'s app');
{
  const txs = [exp('e1', '2026-03-03', 12.99), inc('r1', '2026-03-14', 8)];
  const { api, DB } = world(txs);
  ok('returns the very same array', api.ledger() === DB.state.transactions);
}

console.log('ledger: one partial refund');
{
  const txs = [exp('e1', '2026-03-03', 12.99), inc('r1', '2026-03-14', 8, { refundOf: 'e1' }),
    inc('pay', '2026-03-27', 1500, { note: 'Stipendio', categoryId: 'salary' })];
  const { api } = world(txs);
  const L = api.ledger();
  const e = L.find((t) => t.id === 'e1');
  ok('the expense costs what was kept', near(e.amount, 4.99), e.amount);
  ok('...and remembers the original and the refund', e.gross === 12.99 && near(e.refunded, 8));
  ok('the copy is marked, never to be written back', e._ledger === true);
  ok('the refund is no longer income', !L.some((t) => t.id === 'r1'));
  ok('income is only the salary', near(sum(L, 'income'), 1500), sum(L, 'income'));
  ok('net is unchanged by linking', near(sum(L, 'income') - sum(L, 'expense'), 1500 + 8 - 12.99));
  ok('rawTx maps the copy back to the stored row', api.rawTx(e) === txs[0]);
  ok('the stored expense is untouched', txs[0].amount === 12.99 && !('gross' in txs[0]));
}

console.log('ledger: several refunds, a full refund, and too much refunded');
{
  const txs = [
    exp('e1', '2026-03-03', 50), inc('r1', '2026-03-10', 20, { refundOf: 'e1' }),
    inc('r2', '2026-03-12', 10, { refundOf: 'e1' }),
    exp('e2', '2026-03-04', 30), inc('r3', '2026-03-09', 30, { refundOf: 'e2' }),
    exp('e3', '2026-03-05', 10), inc('r4', '2026-03-08', 15, { refundOf: 'e3' })
  ];
  const { api } = world(txs);
  const L = api.ledger();
  ok('two refunds add up', near(L.find((t) => t.id === 'e1').amount, 20));
  ok('a fully refunded expense is gone from spending', !L.some((t) => t.id === 'e2'));
  ok('a refund larger than its expense: the expense is gone…', !L.some((t) => t.id === 'e3'));
  const r4 = L.find((t) => t.id === 'r4');
  ok('…and only the excess stays income', r4 && near(r4.amount, 5), r4 && r4.amount);
  ok('nothing vanishes from net', near(sum(L, 'income') - sum(L, 'expense'),
    sum(txs, 'income') - sum(txs, 'expense')));
}

console.log('ledger: links that don\'t hold');
{
  const txs = [
    inc('r1', '2026-03-14', 8, { refundOf: 'gone' }),
    inc('i1', '2026-03-01', 100), inc('r2', '2026-03-02', 5, { refundOf: 'i1' }),
    exp('e1', '2026-03-03', 9, { refundOf: 'i1' })
  ];
  const { api } = world(txs);
  const L = api.ledger();
  ok('a refund of a deleted expense is plain income again', L.find((t) => t.id === 'r1').amount === 8);
  ok('a "refund" of an income is plain income', L.find((t) => t.id === 'r2').amount === 5);
  ok('refundOf on an expense means nothing', L.find((t) => t.id === 'e1').amount === 9);
}

console.log('ledger: a foreign-currency trip expense shrinks in its own currency too');
{
  const txs = [exp('e1', '2026-03-03', 30, { origAmount: 1000, origCurrency: 'TRY', rate: 0.03 }),
    inc('r1', '2026-03-05', 15, { refundOf: 'e1' })];
  const e = world(txs).api.ledger().find((t) => t.id === 'e1');
  ok('half refunded → half the lira', near(e.amount, 15) && near(e.origAmount, 500), e);
}

console.log('the refund counts in the expense\'s month');
{
  const txs = [exp('e1', '2026-02-20', 100), inc('r1', '2026-03-02', 40, { refundOf: 'e1' }),
    exp('e2', '2026-03-05', 60)];
  const feb = world(txs, { today: '2026-02-25', meta: { budget: { amount: 500, mode: 'monthly' } } });
  ok('February spent 60, not 100', near(feb.api.budgetStatus().spentMonth, 60),
    feb.api.budgetStatus().spentMonth);
  const mar = world(txs, { today: '2026-03-20', meta: { budget: { amount: 500, mode: 'monthly' } } });
  ok('March is not paid for by February\'s refund', near(mar.api.budgetStatus().spentMonth, 60),
    mar.api.budgetStatus().spentMonth);
}

console.log('daily allowance');
{
  const txs = [exp('e1', '2026-03-10', 200), inc('r1', '2026-03-15', 200, { refundOf: 'e1' })];
  const { api } = world(txs, { today: '2026-03-20',
    meta: { budget: { amount: 310, mode: 'daily' } } });
  const bs = api.budgetStatus();
  ok('a fully refunded purchase gives the allowance back', near(bs.spentBefore, 0) &&
    near(bs.todayBudget, 310 / 12), bs);
}

console.log('trips: a refunded hotel');
{
  const trip = { id: 'tr', name: 'Istanbul', from: '2026-03-01', to: '2026-03-05', budget: 500 };
  const txs = [exp('h', '2026-03-02', 300, { note: 'HOTEL' }),
    inc('r', '2026-03-12', 100, { refundOf: 'h', note: 'HOTEL refund' })];
  const { api } = world(txs, { meta: { trips: [trip] } });
  ok('the trip cost 200', near(api.tripTotals(trip).spent, 200), api.tripTotals(trip).spent);
}

console.log('refundRemaining and the row line');
{
  const txs = [exp('e1', '2026-03-03', 12.99), inc('r1', '2026-03-14', 8, { refundOf: 'e1' })];
  const { api } = world(txs);
  ok('4,99 left to refund', near(api.refundRemaining(txs[0]), 4.99));
  ok('editing the refund itself: its own amount doesn\'t count', near(api.refundRemaining(txs[0], 'r1'), 12.99));
  ok('an income can\'t be refunded', api.refundRemaining(txs[1]) === 0);
  const eLine = api.refundLine(txs[0]);
  ok('expense row says what came back and the net', eLine && /Refunded 8,00/.test(eLine.text) &&
    /net 4,99/.test(eLine.text) && !eLine.full, eLine && eLine.text);
  const rLine = api.refundLine(txs[1]);
  ok('refund row says what it was for', rLine && rLine.refund && /Refund of AMAZON/.test(rLine.text),
    rLine && rLine.text);
  ok('an unlinked expense has no line', world([exp('x', '2026-03-01', 5)]).api.refundLine(exp('x', '2026-03-01', 5)) === null);
  const full = world([exp('e', '2026-03-01', 5), inc('r', '2026-03-02', 5, { refundOf: 'e' })]);
  const fl = full.api.refundLine(full.DB.state.transactions[0]);
  ok('a full refund is said as such', fl && fl.full && /Fully refunded/.test(fl.text), fl && fl.text);
}

console.log('merging a backup keeps the link');
(async () => {
  {
    const { api, DB } = world([]);
    await api.mergeBackup({ transactions: [
      inc('old-r', '2026-03-14', 8, { refundOf: 'old-e' }),     // refund listed before its expense
      exp('old-e', '2026-03-03', 12.99),
      inc('old-x', '2026-03-15', 3, { refundOf: 'not-in-backup' })
    ] });
    const T = DB.state.transactions;
    const e = T.find((t) => t.type === 'expense');
    const r = T.find((t) => t.amount === 8);
    const x = T.find((t) => t.amount === 3);
    ok('the expense got a new id', e && e.id !== 'old-e', e && e.id);
    ok('the refund points at the new id', r && r.refundOf === e.id, r && r.refundOf);
    ok('a refund of an expense not in the backup arrives unlinked', x && !('refundOf' in x), x);
  }
  {
    // The expense already exists here, so it's skipped as a duplicate: the refund
    // must link to the row that's already on this device.
    const here = exp('mine', '2026-03-03', 12.99);
    const { api, DB } = world([here]);
    await api.mergeBackup({ transactions: [
      exp('theirs', '2026-03-03', 12.99), inc('r', '2026-03-14', 8, { refundOf: 'theirs' })
    ] });
    const r = DB.state.transactions.find((t) => t.amount === 8);
    ok('skipped duplicate: the refund links to the existing expense', r && r.refundOf === 'mine',
      r && r.refundOf);
    ok('...and the duplicate wasn\'t added', DB.state.transactions.filter((t) => t.type === 'expense').length === 1);
  }
  console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
  process.exit(fails ? 1 : 0);
})();
