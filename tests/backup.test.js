/* A backup is checked before it replaces anything (js/app/data/backup-check.js): what can't
   be read is left out and counted, the rest goes in, and a good backup goes in untouched. */
const { app } = require('./app-world');
const { src } = require('./app-source');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const copy = (o) => JSON.parse(JSON.stringify(o));
const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
const row = (id, extra) => ({ id, date: '2026-12-01', type: 'expense', amount: 5, note: 'Bar',
  categoryId: 'c1', accountId: 'a1', ...extra });
const backup = (transactions, extra) => ({ app: 'expense-tracker', version: 1,
  accounts: [{ id: 'a1', name: 'Bank', type: 'checking', startingBalance: 100 }],
  categories: [{ id: 'c1', name: 'Food', icon: '🍕', color: 'green' }],
  rules: [], presets: [], transactions, meta: {}, ...extra });

(async () => {
  const a = await app();
  const check = (data) => a.ctx.checkBackup(data);
  const { BACKUP_META, LOCAL_META } = require('vm').runInContext('({ BACKUP_META, LOCAL_META })', a.ctx);

  console.log('every setting is either in the backup or this device’s');
  const written = [...new Set([...src.matchAll(/set(?:Meta|Note)\('(\w+)'/g)].map((m) => m[1]))];
  const lost = written.filter((k) => (k in BACKUP_META) === LOCAL_META.includes(k));
  ok('each one is in exactly one list', written.length > 25 && !lost.length, lost);
  a.DB.state.meta.tripsDismissed = ['2026-05-01_2026-05-04'];
  ok('dismissed trip suggestions are in the backup', same(a.ctx.buildBackupPayload().meta.tripsDismissed, ['2026-05-01_2026-05-04']));

  console.log('a good backup');
  await a.DB.bulkPut('transactions', [row('t1', { categoryId: a.DB.state.categories[0].id, accountId: a.DB.state.accounts[0].id }),
    row('t2', { type: 'income', refundOf: 't1', categoryId: a.DB.state.categories[0].id, accountId: a.DB.state.accounts[0].id })]);
  a.DB.state.meta.trips = [{ id: 'v', name: 'Roma', emoji: '🏛️', from: '2026-05-01', to: '2026-05-04', budget: null }];
  a.DB.state.meta.categoryGroups = [{ id: 'g', name: 'Casa', icon: '🏠', color: 'yellow' }];
  const mine = copy(a.ctx.buildBackupPayload());
  const fine = check(mine);
  ok('comes out as it went in', fine.ok && fine.dropped === 0 && same(copy(fine.data), mine), fine.dropped);

  console.log('rows');
  const bad = backup([row('t1'), row('t2', { date: null }), row('t3', { date: '2026-02-31' }), row('t4', { amount: 'abc' }),
    row('t5', { amount: null }), null, 'x', row('t6', { amount: '12.5' }), row('t7', { date: '2026-12-01T08:30:00' }), row('t8', { note: 42 })]);
  const before = JSON.stringify(bad), got = check(bad);
  ok('no date, an impossible one, no amount, no row: left out and counted', got.dropped === 6 &&
    got.data.transactions.map((t) => t.id).join() === 't1,t6,t7,t8', [got.dropped, got.data.transactions.map((t) => t && t.id)]);
  ok('an amount written as text is read', got.data.transactions[1].amount === 12.5, got.data.transactions[1]);
  ok('a date with a time keeps the date', got.data.transactions[2].date === '2026-12-01', got.data.transactions[2]);
  ok('a note is always text', got.data.transactions[3].note === '42', got.data.transactions[3]);
  ok('the file itself is not modified', JSON.stringify(bad) === before);

  const ids = check(backup([row('t1'), row('t1', { amount: 6 }), row(undefined, { amount: 7 }), row('', { amount: 8 })])).data.transactions;
  ok('missing and repeated ids get a new one', ids.length === 4 && ids[0].id === 't1' &&
    new Set(ids.map((t) => t.id)).size === 4 && ids.every((t) => t.id), ids.map((t) => t.id));
  const refund = check(backup([row('t1', { date: null }), row('r', { type: 'income', refundOf: 't1' })])).data.transactions;
  ok('a refund of a row left out stays, as income', refund.length === 1 && refund[0].type === 'income' && !('refundOf' in refund[0]), refund);

  console.log('accounts, categories, settings');
  const odd = check(backup([row('t1')], {
    accounts: [{ id: 'a1', name: 'Bank', startingBalance: '100.5' }, null, { id: 'a2', name: 7 }],
    categories: [{ id: 'c1', name: 'Food', color: 'red;background:url(x)' }, { id: 'c2', name: 'Old', color: '#1baf7a' }, 3],
    rules: 'none', presets: undefined,
    meta: { trips: 'oops', plan: [1], language: 5, budget: { amount: 600 }, lastBackup: 1, madeUp: { x: 1 },
      categoryGroups: [{ id: 'g', name: 'Casa', color: 'expression(1)' }, null] } }));
  const d = odd.data;
  ok('rows that aren’t rows are left out', odd.dropped === 3 && d.accounts.length === 2 && d.categories.length === 2, odd.dropped);
  ok('names are text, balances numbers', d.accounts[1].name === '7' && d.accounts[0].startingBalance === 100.5, d.accounts);
  ok('a colour is one of the app’s or a hex code', d.categories.map((c) => c.color).join() === 'blue,#1baf7a', d.categories);
  ok('lists that aren’t lists are empty', same([d.rules, d.presets], [[], []]), [d.rules, d.presets]);
  ok('settings of the wrong kind, of a device, or unknown are ignored', same(Object.keys(d.meta), ['budget', 'categoryGroups']), d.meta);
  ok('groups are checked like categories', same(d.meta.categoryGroups, [{ id: 'g', name: 'Casa', color: 'blue' }]), d.meta.categoryGroups);
  const trips = check(backup([], { meta: { trips: [{ id: 'v', name: 'Roma', from: '2026-05-01', to: '2026-05-04' },
    { id: 'w', name: 'Nowhere', from: null, to: '2026-05-04' }] } }));
  ok('a trip without its dates is left out', trips.data.meta.trips.length === 1 && trips.dropped === 1, trips);

  console.log('files that aren’t backups for this app');
  ok('a newer version is refused', same(copy(check(backup([], { version: 2 }))), { ok: false, why: 'newer' }), check(backup([], { version: 2 })));
  ok('one with no version is an old one', check(backup([], { version: undefined })).ok);
  ok('no list of transactions', check(backup('many')).why === 'shape');
  ok('nothing at all', check(null).why === 'shape' && check([]).why === 'shape');

  console.log('in the app');
  const said = () => a.document.querySelector('#toast').textContent;
  const now = JSON.stringify(a.DB.state.transactions), sheets = a.sheets.length;
  await a.ctx.handleBackupText(JSON.stringify(backup([], { version: 2 })));
  ok('importing a newer backup explains and stops', /newer version/.test(said()) && a.sheets.length === sheets, said());
  await a.ctx.handleBackupText(JSON.stringify(bad));
  ok('the import sheet says how many rows are left out', a.last().title === 'Import backup' &&
    /6 rows can’t be read and will be left out/.test(a.last().body.text), a.last().body.text);
  ok('and counts only the readable ones', /This file has 4 transactions/.test(a.last().body.text), a.last().body.text);
  ok('nothing has changed yet', JSON.stringify(a.DB.state.transactions) === now);
  const replacing = a.press(a.last(), 'Replace everything');
  await a.press(a.last(), 'Replace all data');
  await replacing;
  ok('replacing brings in the readable rows', a.txs().map((t) => t.id).join() === 't1,t6,t7,t8', a.txs().map((t) => t.id));
  await a.ctx.handleBackupText(JSON.stringify(backup([row('n0', { note: 'Fine' })])));
  ok('a good file says nothing about it', !/null|left out/.test(a.last().body.text), a.last().body.text);
  await a.ctx.handleBackupText(JSON.stringify(backup([row('n1', { note: 'New', amount: 3 }), row('n2', { date: null })])));
  await a.press(a.last(), 'Merge with current data');
  ok('merging too', a.txs().length === 5 && a.txs().every((t) => t.date), a.txs().length);

  await a.DB.saveSnapshot({ id: 's1', at: Date.now(), reason: 'close', hash: 'x', size: 1,
    counts: { transactions: 2, accounts: 1, categories: 1, rules: 0 }, data: JSON.stringify(backup([row('t1'), row('t2', { date: null })])) });
  a.ctx.openSnapshotsSheet();
  await new Promise((r) => setTimeout(r, 30));
  const restoring = a.press(a.last(), 'Restore');
  ok('restoring a snapshot says it too', /1 row can’t be read/.test(a.last().body.text), a.last().body.text);
  await a.press(a.last(), 'Restore');
  await restoring;
  ok('and leaves the row out', a.txs().map((t) => t.id).join() === 't1', a.txs().map((t) => t.id));

  console.log('merging: identical payments');
  const merged = async (here, theirs, meta = {}, theirMeta = {}) => {
    const w = await app();
    const [bank] = w.DB.state.accounts;
    await w.DB.bulkPut('transactions', here.map((t) => ({ ...t, accountId: bank.id, categoryId: w.DB.state.categories[0].id })));
    for (const [k, v] of Object.entries(meta)) await w.DB.setMeta(k, v);
    w.theirs = check(backup(theirs, { meta: theirMeta })).data;
    w.res = await w.ctx.mergeBackup(w.theirs);
    return w;
  };
  const coffee = (id, extra) => row(id, { note: 'Bar Sport', amount: 1.2, ...extra });
  let m = await merged([], [coffee('x1', { externalId: 'bank-1' }), coffee('x2', { externalId: 'bank-2' })]);
  ok('two equal coffees the bank tells apart are two', m.res.added === 2 && m.txs().length === 2, m.res);
  m = await merged([], [coffee('x1'), coffee('x2'), coffee('x3')]);
  ok('so are three typed by hand', m.res.added === 3, m.res);
  const twice = await m.ctx.mergeBackup(m.theirs);
  ok('merging the same file again adds nothing', twice.added === 0 && twice.skipped === 3 && m.txs().length === 3, twice);
  m = await merged([coffee('h1', { externalId: 'bank-1' })], [coffee('x2', { externalId: 'bank-2' }), coffee('x1', { externalId: 'bank-1' })]);
  ok('the one already here is found by its bank id, whatever the order', m.res.added === 1 &&
    m.txs().map((t) => t.externalId).sort().join() === 'bank-1,bank-2', [m.res, m.txs().map((t) => t.externalId)]);
  m = await merged([coffee('h1')], [coffee('x1'), coffee('x2')]);
  ok('one here and two there: one is added', m.res.added === 1 && m.txs().length === 2, m.res);
  m = await merged([coffee('h1', { note: 'Caffè', importKey: '2026-12-01|-1.20|bar sport' })], [coffee('x1')]);
  ok('one you renamed here is still the same', m.res.added === 0 && m.txs()[0].note === 'Caffè', m.res);
  m = await merged([coffee('h1', { externalId: 'bank-1', altIds: ['ntf-9'] })], [coffee('x1', { externalId: 'ntf-9', note: 'SumUp Bar' })]);
  ok('and so is one you joined with its twin', m.res.added === 0, m.res);
  m = await merged([coffee('h1')], [coffee('x1'), coffee('x2'), { ...coffee('r'), type: 'income', note: 'Back', refundOf: 'x2' }]);
  const back = m.txs().find((t) => t.refundOf);
  ok('a refund follows its own coffee', back && back.refundOf !== 'h1' && m.txs().some((t) => t.id === back.refundOf), back);

  console.log('merging: trips and accounts');
  const trip = (id, name, from, to) => ({ id, name, emoji: '✈️', from, to, budget: null });
  const ist = trip('v1', 'Istanbul', '2026-05-01', '2026-05-08'), lis = trip('v2', 'Lisbona', '2026-07-01', '2026-07-05');
  m = await merged([], [coffee('x1', { tripId: 'v2' })], { trips: [ist] }, { trips: [lis] });
  ok('a phone that already has a trip gets the others too', m.DB.state.meta.trips.map((t) => t.name).join() === 'Istanbul,Lisbona', m.DB.state.meta.trips);
  ok('and what was attached to them', m.txs()[0].tripId === 'v2', m.txs()[0]);
  m = await merged([], [coffee('x1', { tripId: 'v2' }), coffee('x3', { tripId: 'gone', note: 'Taxi' })], { trips: [ist] },
    { trips: [{ ...ist, id: 'v2', name: ' istanbul' }] });
  ok('the same trip under another id isn’t doubled', m.DB.state.meta.trips.length === 1 && m.DB.state.meta.trips[0].id === 'v1', m.DB.state.meta.trips);
  ok('its bookings move to the one here', m.txs().find((t) => t.note === 'Bar Sport').tripId === 'v1', m.txs());
  ok('a trip nobody has is dropped', !m.txs().find((t) => t.note === 'Taxi').tripId, m.txs());
  await m.ctx.mergeBackup(m.theirs);
  ok('again: nothing changes', m.DB.state.meta.trips.length === 1 && m.txs().length === 2);
  m = await merged([], [], { trips: [ist], tripsDismissed: ['a_b'] }, { trips: [{ ...ist, name: 'Turkey', to: '2026-05-09' }], tripsDismissed: ['c_d'] });
  ok('the same id: this phone’s version stays', m.DB.state.meta.trips.length === 1 && m.DB.state.meta.trips[0].name === 'Istanbul', m.DB.state.meta.trips);
  ok('suggestions dismissed on either stay dismissed', m.DB.state.meta.tripsDismissed.join() === 'a_b,c_d', m.DB.state.meta.tripsDismissed);
  m = await merged([], [], {}, { withdrawalSettings: { mode: 'transfer', toAccountId: 'a1' } });
  ok('cash withdrawals go to the account as it is called here', m.DB.state.meta.withdrawalSettings.toAccountId === m.acct('Bank').id, m.DB.state.meta.withdrawalSettings);

  console.log('repairing what older versions left behind');
  m = await merged([], [], { trips: [ist] });
  await m.DB.bulkPut('transactions', [{ ...coffee('t1', { tripId: 'v1' }), accountId: m.acct('Bank').id }, { ...coffee('t2', { tripId: 'gone' }), accountId: m.acct('Bank').id }]);
  await m.ctx.repairData();
  const at = (id) => m.txs().find((t) => t.id === id);
  ok('a trip that’s gone is let go of', !('tripId' in at('t2')) && at('t2').amount === 1.2, at('t2'));
  ok('one that’s there isn’t', at('t1').tripId === 'v1', at('t1'));

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
