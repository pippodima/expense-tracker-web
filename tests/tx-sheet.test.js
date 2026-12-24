/* The transaction sheet (js/app/views/tx-sheet.js), pressing its real buttons: what you
   didn't touch is saved as it was, above all an amount in a foreign currency. */
const vm = require('vm');
const { app } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const TRIP = { id: 'v', name: 'New York', emoji: '✈️', from: '2026-12-10', to: '2026-12-20', budget: null, currency: 'USD', rate: 0.9 };

(async () => {
  const a = await app({ now: '2026-12-15T12:00:00' });
  const cat = a.DB.state.categories[0].id, bank = a.DB.state.accounts[0].id;
  const row = (id, extra) => ({ id, date: '2026-12-12', type: 'expense', amount: 10, note: id, categoryId: cat, accountId: bank, ...extra });
  const field = (s, kind) => s.body.all('input').find((x) => (kind === 'amount' ? x.inputmode === 'decimal' : /^Note/.test(x.placeholder || '')));
  const type = (s, kind, text) => { const f = field(s, kind); f.value = text; f.on.input(); };
  const open = (id, preset) => { a.ctx.openTxSheet(id && a.txs().find((t) => t.id === id), preset); return a.last(); };
  const money = (id) => { const t = a.txs().find((x) => x.id === id); return [t.amount, t.origAmount, t.origCurrency, t.rate]; };
  const is = (got, ...want) => JSON.stringify(got) === JSON.stringify(want);
  await a.DB.setMeta('trips', [TRIP]);
  await a.DB.bulkPut('transactions', [
    row('hotel', { amount: 94.6, origAmount: 100, origCurrency: 'USD', rate: 0.946 }),
    row('old', { date: '2026-03-01', amount: 47.11, origAmount: 50, origCurrency: 'USD', rate: 0.9422 }),
    row('euro', { amount: 20 })]);

  console.log('a payment the bank converted at its own rate');
  let s = open('hotel');
  ok('shows what the bank took', /94,60/.test(s.body.text) && !/90,00/.test(s.body.text), s.body.text.slice(0, 200));
  type(s, 'note', 'Hotel Roma');
  await a.press(s, 'Save changes');
  ok('changing the note leaves the amount alone', is(money('hotel'), 94.6, 100, 'USD', 0.946), money('hotel'));
  ok('and saves the note', a.txs().find((t) => t.id === 'hotel').note === 'Hotel Roma');
  s = open('hotel');
  await a.press(s, 'Use €'); await a.press(s, 'Use USD');
  type(s, 'amount', '100,00');
  await a.press(s, 'Save changes');
  ok('so does going back to the same number', is(money('hotel'), 94.6, 100, 'USD', 0.946), money('hotel'));
  await a.press(open('old'), 'Save changes');
  ok('one with no trip around it stays whole', is(money('old'), 47.11, 50, 'USD', 0.9422), money('old'));

  console.log('changing the amount');
  s = open('hotel'); type(s, 'amount', '110');
  ok('the line under it follows', /99,00/.test(s.body.text), s.body.text.slice(0, 200));
  await a.press(s, 'Save changes');
  ok('uses the trip’s rate', is(money('hotel'), 99, 110, 'USD', 0.9), money('hotel'));
  s = open('hotel'); await a.press(s, 'Use €'); type(s, 'amount', '95');
  await a.press(s, 'Save changes');
  ok('in euro: no foreign amount is left', is(money('hotel'), 95) || is(money('hotel').filter((x) => x !== undefined), 95), money('hotel'));
  ok('not even as an empty field', !('origAmount' in a.txs().find((t) => t.id === 'hotel')));
  s = open('old'); type(s, 'amount', '48');
  await a.press(s, 'Save changes');
  ok('one with no trip becomes plain euro', a.txs().find((t) => t.id === 'old').amount === 48 && !('rate' in a.txs().find((t) => t.id === 'old')));

  console.log('new ones, during the trip');
  s = open(null); type(s, 'amount', '100'); type(s, 'note', 'Diner');
  a.last().body.all('button').find((b) => b.text.includes(a.DB.category(cat).name)).on.click();
  await a.press(s, 'Add transaction');
  const diner = a.txs().find((t) => t.note === 'Diner');
  ok('typed in the local currency', is(money(diner.id), 90, 100, 'USD', 0.9), money(diner.id));
  await a.press(open('euro'), '↩ Record a refund');
  await a.press(a.last(), 'Add transaction');
  const back = a.txs().find((t) => t.refundOf === 'euro');
  ok('a refund of 20 € is 20 €, not 20 dollars', back && back.amount === 20 && !back.origCurrency, back);

  console.log('a detail sheet under the one you edit in');
  const D = '2026-11-20';
  const b = await app({ now: '2026-12-15T12:00:00' });
  const undo = [];
  vm.runInContext('U', b.ctx).toastAction = (msg, label, fn) => undo.push(fn);
  b.ctx.confirmSheet = async () => true;
  b.ctx.renderStats = () => {};
  const said = () => b.document.querySelector('#toast').textContent || '';
  const c2 = b.DB.state.categories.find((c) => c.name === 'Dining');
  const put = (id, extra) => b.DB.put('transactions', { id, date: D, type: 'expense', amount: 10, note: 'Pizzeria Sole', categoryId: c2.id, accountId: b.acct('Checking').id, ...extra });
  const amountIn = (sheet) => field(sheet, 'amount');
  const tap = (sheet, text) => sheet.body.all('button').find((x) => x.className === 'cat-tx' && x.text.includes(text)).on.click();
  const RANGE = { from: '2026-11-01', to: '2026-11-30', label: 'November' };
  const NOV = (x) => x.ctx.ledger().filter((t) => t.date.startsWith('2026-11'));
  const kinds = {
    day: () => b.ctx.openDayDetail(D),
    category: () => b.ctx.openCategoryDetail(c2, RANGE, 'November'),
    place: () => b.ctx.openMerchantDetail(b.ctx.groupByMerchant(NOV(b)).find((g) => g.key === 'PIZZERIA SOLE'), RANGE),
    search: () => {
      b.ctx.openGlobalSearch();
      const q = b.last().body.all('input')[0];
      q.value = 'sole'; b.ctx.setTimeout = (f) => { f(); return 0; }; q.on.input(); b.ctx.setTimeout = () => 0;
    },
    subscription: () => b.ctx.openSubscriptionSheet(b.ctx.detectSubscriptions().find((x) => x.key === 'PIZZERIA SOLE'))
  };
  for (const [name, show] of Object.entries(kinds)) {
    await b.DB.bulkDel('transactions', b.txs().map((t) => t.id));
    await put('p0', { date: '2026-09-20' }); await put('p1', { date: '2026-10-20' }); await put('p2');
    show();
    const under = b.last();
    tap(under, name === 'day' ? 'Pizzeria' : '20 nov');
    let edit = b.last();
    amountIn(edit).value = '12,50'; amountIn(edit).on.input();
    await b.press(edit, 'Save changes');
    ok(name + ': shows the new amount', under.open && /12,50/.test(under.body.text), under.body.text);
    if (name === 'search') ok('search: keeps what you were looking for', under.body.all('input')[0].value === 'sole');
    tap(under, '12,50');
    edit = b.last();
    ok(name + ': so does the row when you open it again', amountIn(edit).value === '12,50', amountIn(edit).value);
    await b.press(edit, 'Delete transaction');
    ok(name + ': a deleted one goes away', !/12,50/.test(under.body.text), under.body.text);
    await undo.pop()();
    ok(name + ': and Undo brings it back', /12,50/.test(under.body.text), under.body.text);
  }
  const count = b.sheets.length, stale = { ...b.txs().find((t) => t.id === 'p2') };
  await b.ctx.deleteTransactions([stale]);
  b.ctx.openTxSheet(stale);
  ok('one deleted meanwhile doesn’t open', b.sheets.length === count && said() === 'This transaction was deleted', [b.sheets.length - count, said()]);

  console.log('the same expense open twice, one over the other');
  await put('e', { amount: 30, note: 'Shoes' }); await put('r', { type: 'income', amount: 5, note: 'Back', refundOf: 'e' });
  const openB = (id) => { b.ctx.openTxSheet(b.txs().find((t) => t.id === id)); return b.last(); };
  const low = openB('e'), top = openB('e');
  amountIn(top).value = '28'; amountIn(top).on.input();
  await b.press(top, 'Save changes');
  type(low, 'note', 'Shoes, red');
  await b.press(low, 'Save changes');
  const shoes = b.txs().find((t) => t.id === 'e');
  ok('the one below keeps the change made above', shoes.amount === 28 && shoes.note === 'Shoes, red', shoes);
  const low2 = openB('e');
  await b.press(openB('e'), 'Delete transaction');
  await b.press(low2, 'Save changes');
  ok('and doesn’t bring back what was deleted', !b.txs().some((t) => t.id === 'e') && !low2.open, b.txs());

  console.log('tapping twice');
  await b.DB.bulkDel('transactions', b.txs().map((t) => t.id));
  await put('f1', { date: '2026-12-01' }); await put('f2', { date: '2026-12-02' });
  await put('f3', { date: '2026-12-01', note: 'Edicola' }); await put('f4', { date: '2026-12-02', note: 'Edicola' });
  b.ctx.openTxSheet(null);
  const chips = b.last().body.all('button').filter((x) => /repeat-chip/.test(x.className));
  await Promise.all([chips[0].on.click(), chips[0].on.click(), chips[1].on.click()]);
  ok('a frequent one is added once', b.txs().length === 5, b.txs().length);
  b.ctx.openTripSheet({ from: '2026-11-01', to: '2026-11-03', name: 'Roma' });
  const save = b.last().body.all('button').find((x) => x.text === 'Save trip');
  await Promise.all([save.on.click(), save.on.click()]);
  ok('a new trip is saved once', b.DB.state.meta.trips.length === 1, b.DB.state.meta.trips);
  b.ctx.openReconcileSheet(b.acct('Cash'));
  amountIn(b.last()).value = '50';
  const adjust = b.last().body.all('button').find((x) => x.text === 'Adjust'), had = b.txs().length;
  await Promise.all([adjust.on.click(), adjust.on.click()]);
  ok('a balance is adjusted once', b.txs().length === had + 1 && b.DB.accountBalance(b.acct('Cash').id) === 50, b.txs().length - had);
  b.ctx.openTxSheet(null);
  const add = b.last().body.all('button').find((x) => x.text === 'Add transaction');
  await add.on.click();
  amountIn(b.last()).value = '3';
  await b.press(b.last(), b.ctx.orderedCategories()[0].icon);
  await add.on.click();
  ok('a tap refused (no amount yet) doesn’t block the next', b.txs().length === had + 2, b.txs().length - had);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
