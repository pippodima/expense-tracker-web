/* Activity's sections (one per day, one per imported month, each with its net) and
   Stats' "top 7 + Other" split. Runs the real txSections, isMonthlyTotal and
   splitOther. */
const vm = require('vm');
const { lang } = require('./app-source');
const src = require('./app-source').src;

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

const ctx = vm.createContext({ ...lang, Math });
vm.runInContext([extract('isMonthlyTotal'), extract('txSections'), extract('splitOther'),
  'globalThis.f = { txSections, splitOther };'].join('\n'), ctx);
const { txSections, splitOther } = ctx.f;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  \x1b[32m✓\x1b[0m ' + label);
  else { fails++; console.log('  \x1b[31m✗\x1b[0m ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

// Newest first, as filteredTransactions() sorts them: a month's totals sort after its last day
const tx = (date, type, amount, monthly) => ({ date, type, amount, monthly: !!monthly });
const list = [
  tx('2026-12-07', 'expense', 12.8),
  tx('2026-12-07', 'income', 100),
  tx('2026-12-05', 'expense', 3.1),
  tx('2026-12-05', 'transfer', 500),
  tx('2025-12-01', 'expense', 650, true),
  tx('2025-12-01', 'expense', 207.4, true),
  tx('2025-12-01', 'income', 1800, true),
  tx('2025-11-01', 'expense', 650, true)
];

console.log('sections by date');
const secs = txSections(list, true);
ok('two days, then two imported months', secs.map((s) => s.kind).join(',') === 'day,day,month,month',
  secs.map((s) => s.kind));
ok('a day nets income against spending', secs[0].net === 87.2, secs[0].net);
ok('a transfer moves nothing', secs[1].net === -3.1, secs[1].net);
ok('an imported month holds all its totals', secs[2].items.length === 3, secs[2].items.length);
ok('…and nets them', secs[2].net === 942.6, secs[2].net);
ok('each month is its own section', secs[3].key === 'm:2025-11' && secs[3].items.length === 1, secs[3].key);
ok('every transaction lands in exactly one section',
  secs.reduce((n, s) => n + s.items.length, 0) === list.length);

console.log('sorted by amount');
const flat = txSections(list, false);
ok('one plain section, no headings', flat.length === 1 && flat[0].kind === 'plain' && flat[0].items.length === 8);

console.log('top 7 + Other');
const e = (n) => Array.from({ length: n }, (_, i) => ({ id: 'c' + i, value: 100 - i }));
ok('8 or fewer stay as they are', splitOther(e(8)).top.length === 8 && splitOther(e(8)).rest.length === 0);
const s20 = splitOther(e(20));
ok('20 become 7 and 13 in Other', s20.top.length === 7 && s20.rest.length === 13,
  [s20.top.length, s20.rest.length]);
ok('Other holds the smallest', s20.rest[0].id === 'c7' && s20.rest[12].id === 'c19');
ok('9 fold two into Other (never an Other of one)', splitOther(e(9)).rest.length === 2);

(async () => {
  console.log('one account');
  const a = await require('./app-world').app({ now: '2026-12-15T12:00:00' });
  const [bank, cash] = ['Checking', 'Cash'].map((n) => a.acct(n).id), cat = a.DB.state.categories[0].id;
  await a.DB.bulkPut('transactions', [
    { id: 'atm', date: '2026-12-02', type: 'transfer', amount: 50, note: 'ATM', accountId: bank, toAccountId: cash },
    { id: 'lunch', date: '2026-12-03', type: 'expense', amount: 12, note: 'Lunch', categoryId: cat, accountId: cash },
    { id: 'rent', date: '2026-12-04', type: 'expense', amount: 500, note: 'Rent', categoryId: cat, accountId: bank }]);
  const ui = vm.runInContext('ui', a.ctx);
  const shown = (id, extra) => { Object.assign(ui.tx, { accountId: id, q: '' }, extra); return a.ctx.filteredTransactions().map((t) => t.id).join(); };
  ok('a transfer shows where the money went', shown(cash) === 'lunch,atm', shown(cash));
  ok('and where it came from', shown(bank) === 'rent,atm', shown(bank));
  ok('no filter: each one once', shown('') === 'rent,lunch,atm', shown(''));
  a.ctx.renderAccounts();
  const rows = a.document.querySelector('#view-accounts').all('button').map((b) => b.text).join(' | ');
  ok('Accounts counts the same ones', /Cash[^|]*2 transactions/.test(rows) && /Checking[^|]*2 transactions/.test(rows), rows);

  console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
