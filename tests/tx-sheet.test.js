/* The transaction sheet (js/app/views/tx-sheet.js), pressing its real buttons: what you
   didn't touch is saved as it was, above all an amount in a foreign currency. */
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

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
