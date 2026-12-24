/* Deleting an account (js/app/views/accounts.js) takes its transactions away and nothing
   else: money it exchanged with the other accounts stays in their balance. All in one step,
   and undoable. */
const vm = require('vm');
const { app, fakeIDB } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const outcome = (p) => Promise.race([Promise.resolve(p).then(() => 'done', () => 'failed'),
  new Promise((r) => setTimeout(() => r('never ends'), 500))]);
const byId = (rows) => [...rows].sort((x, y) => (x.id < y.id ? -1 : 1));
const picture = (a) => JSON.stringify([byId(a.txs()), byId(a.DB.state.accounts), Object.entries(a.DB.state.meta.bankAccountMap || {}).sort(),
  a.DB.state.meta.withdrawalSettings, a.DB.state.meta.deletedImports || {}]);

/** A has 100 € and sends 50,10 to X; X sends 20,05 to B and spends 5. */
async function world(idb) {
  const a = await app({ idb });
  const cat = a.DB.state.categories[0].id;
  await a.DB.bulkDel('accounts', a.DB.state.accounts.map((x) => x.id));
  await a.DB.bulkPut('accounts', [
    { id: 'A', name: 'Bank', type: 'checking', startingBalance: 100 },
    { id: 'B', name: 'Savings', type: 'savings', startingBalance: 0 },
    { id: 'X', name: 'Old card', type: 'credit', startingBalance: 0 }]);
  await a.DB.bulkPut('transactions', [
    { id: 't1', type: 'transfer', date: '2026-12-01', amount: 50.1, accountId: 'A', toAccountId: 'X', categoryId: null, note: 'Top-up', importKey: 'k1' },
    { id: 't2', type: 'transfer', date: '2026-12-02', amount: 20.05, accountId: 'X', toAccountId: 'B', categoryId: null, note: 'Aside', externalId: 'bank-2' },
    { id: 't3', type: 'expense', date: '2026-12-03', amount: 5, accountId: 'X', categoryId: cat, note: 'Bar' },
    { id: 't4', type: 'expense', date: '2026-12-03', amount: 0.2, accountId: 'A', categoryId: cat, note: 'Bag' }]);
  await a.DB.setMeta('bankAccountMap', { 'app:old': 'X', 'app:bank': 'A' });
  await a.DB.setMeta('withdrawalSettings', { mode: 'transfer', toAccountId: 'X' });
  a.bal = (id) => Math.round(a.DB.accountBalance(id) * 100) / 100;
  return a;
}

(async () => {
  console.log('deleting an account with transfers');
  const a = await world();
  const before = picture(a);
  const undo = await a.ctx.deleteAccount('X');
  ok('the other balances stay as they were', a.bal('A') === 49.7 && a.bal('B') === 20.05, [a.bal('A'), a.bal('B')]);
  ok('exact to the cent', a.DB.account('A').startingBalance === 49.9 && a.DB.account('B').startingBalance === 20.05, a.DB.state.accounts);
  ok('the account and its transactions are gone', !a.DB.account('X') && a.txs().map((t) => t.id).join() === 't4', a.txs());
  ok('no setting names it', !JSON.stringify([a.DB.state.meta.bankAccountMap, a.DB.state.meta.withdrawalSettings]).includes('X') &&
    a.DB.state.meta.bankAccountMap['app:bank'] === 'A' && a.DB.state.meta.withdrawalSettings.mode === 'transfer',
  [a.DB.state.meta.bankAccountMap, a.DB.state.meta.withdrawalSettings]);
  ok('nothing is left to repair', await a.ctx.repairData() === 0);
  ok('importing the same files doesn’t bring the transfers back', ['csv:k1', 'bank-2'].every((id) => vm.runInContext('wasDeleted', a.ctx)([id])));

  console.log('undo');
  await undo();
  ok('everything is as before', picture(a) === before, JSON.parse(picture(a)));
  const again = await a.ctx.deleteAccount('X');
  await a.DB.put('transactions', { id: 't5', type: 'expense', date: '2026-12-04', amount: 3, accountId: 'A', categoryId: a.DB.state.categories[0].id, note: 'Later' });
  await a.DB.put('accounts', { ...a.DB.account('A'), name: 'Main' });
  await again();
  ok('and keeps what you did in between', a.DB.account('A').name === 'Main' && a.DB.account('A').startingBalance === 100 &&
    a.txs().some((t) => t.id === 't5'), a.DB.state.accounts);

  console.log('odd transfers');
  await a.DB.bulkPut('transactions', [
    { id: 'same', type: 'transfer', date: '2026-12-05', amount: 9, accountId: 'X', toAccountId: 'X', categoryId: null, note: '' },
    { id: 'lost', type: 'transfer', date: '2026-12-05', amount: 9, accountId: 'X', toAccountId: 'nobody', categoryId: null, note: '' }]);
  const bals = [a.bal('A'), a.bal('B')].join();
  await a.ctx.deleteAccount('X');
  ok('to itself, or to an account that isn’t there: no balance moves', [a.bal('A'), a.bal('B')].join() === bals, [a.bal('A'), a.bal('B'), bals]);
  ok('an unknown account: nothing happens', await a.ctx.deleteAccount('X') === null);

  console.log('a phone with no space left');
  const wrong = [];
  for (let after = 0; after < 5; after++) {
    const idb = fakeIDB(), p = await world(idb);
    const was = picture(p);
    idb.failNext('abort', 99, after);
    const end = await outcome(p.ctx.deleteAccount('X'));
    idb.failNext('abort', 0);
    const fresh = await app({ idb });
    const now = picture(fresh);
    if (now !== picture(p)) wrong.push([after, 'screen and disk differ']);
    if (now !== was && p.DB.account('X')) wrong.push([after, 'half done']);
    if ((end === 'failed') !== (now === was)) wrong.push([after, end]);
  }
  ok('it’s all deleted, or nothing is', !wrong.length, wrong);

  console.log('what the button says');
  const s = await world();
  let asked = '';
  s.ctx.confirmSheet = async (m) => { asked = m; return true; };
  let undoToast = null;
  const U = vm.runInContext('U', s.ctx);
  U.toastAction = (msg, label, fn) => { undoToast = { msg, label, fn }; };
  s.ctx.toastUndo = (msg, fn) => { undoToast = { msg, fn }; };
  const row = () => { s.ctx.openAccountSheet(s.DB.account('X')); return s.last(); };
  await s.press(row(), 'Delete account');
  ok('it counts transfers too, and promises the other balances', asked === 'Delete "Old card" and its 3 transactions? The other accounts keep their balance.', asked);
  ok('Undo instead of “cannot be undone”', undoToast && undoToast.msg === 'Account deleted' && !s.DB.account('X'), undoToast);
  await undoToast.fn();
  ok('which works', !!s.DB.account('X') && s.txs().length === 4);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
