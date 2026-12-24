/* A save either reaches the disk or says it didn't. A full phone and the connection
   Safari drops in the background are played on a fake disk (tests/app-world.js); the app,
   js/db.js included, is the real one. */
const { app, fakeIDB } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
/** What a promise came to, or 'never ends': a save that hangs must fail, not hang the test. */
const outcome = (p) => Promise.race([p.then(() => 'saved', () => 'failed'),
  new Promise((r) => setTimeout(() => r('never ends'), 300))]);

(async () => {
  console.log('a write the phone refuses');
  const idb = fakeIDB(), a = await app({ idb }), told = [];
  a.DB.onFail = (e) => told.push(e);
  const tx = (id) => ({ id, date: '2026-12-01', type: 'expense', amount: 5, note: 'Bar',
    categoryId: a.DB.state.categories[0].id, accountId: a.DB.state.accounts[0].id });
  const save = (id) => outcome(a.DB.put('transactions', tx(id)));
  const onDisk = async () => (await app({ idb })).txs().map((t) => t.id).join();

  idb.failNext('abort');
  const full = await save('t1');
  ok('a full disk: the save ends, and fails', full === 'failed', full);
  ok('what was not saved is not shown', a.txs().length === 0, a.txs());
  ok('the app is told, once', told.length === 1, told.length);

  idb.failNext('lost');
  const back = await save('t2');
  ok('a dropped connection is reopened, and the save goes through', back === 'saved', back);
  ok('it is on disk', await onDisk() === 't2', await onDisk());
  ok('nothing to tell', told.length === 1, told.length);

  idb.failNext('request');
  const mid = await outcome(a.DB.put('transactions', { ...tx('t2'), amount: 6 }));
  ok('so is one that drops halfway through', mid === 'saved' && a.txs()[0].amount === 6, mid);

  idb.failNext('lost', 2);
  const gone = await save('t3');
  ok('dropped again: the save fails and nothing changes', gone === 'failed' && a.txs().length === 1, [gone, a.txs().length]);
  ok('and the app is told', told.length === 2, told.length);

  console.log('every kind of write');
  for (const [name, write] of Object.entries({
    bulkPut: () => a.DB.bulkPut('transactions', [tx('t4'), tx('t5')]),
    del: () => a.DB.del('transactions', 't2'),
    bulkDel: () => a.DB.bulkDel('transactions', ['t2']),
    setMeta: () => a.DB.setMeta('exportNaming', 'dated')
  })) {
    idb.failNext('abort');
    const end = await outcome(write());
    ok(name + ' fails without changing what you see', end === 'failed' && a.txs().map((t) => t.id).join() === 't2' &&
      !a.DB.state.meta.exportNaming, [end, a.txs().map((t) => t.id)]);
  }
  idb.failNext('lost');
  ok('reading the snapshots reopens a dropped connection too', await outcome(a.DB.listSnapshots()) === 'saved');
  idb.failNext('abort');
  const n = told.length;
  await outcome(a.DB.saveSnapshot({ id: 's1', at: 1 }));
  ok('a snapshot that fails is not reported as your data', told.length === n, told.length - n);

  await a.DB.bulkPut('transactions', [{ ...tx('t2'), amount: 9 }, tx('t6'), tx('t7'), { ...tx('t6'), amount: 7 }]);
  ok('bulkPut replaces rows by id and adds the others', a.txs().map((t) => t.id + ':' + t.amount).join() === 't2:9,t6:7,t7:5',
    a.txs().map((t) => t.id + ':' + t.amount));

  console.log('in the app');
  const said = () => a.document.querySelector('#toast').textContent || '';
  const alert = () => a.document.body.all('div').filter((d) => d.id === 'toast-action').pop();
  a.DB.onFail = a.ctx.saveFailed;
  a.ctx.requestAnimationFrame = (f) => f();          // a message's words come a frame after it
  a.ctx.openTxSheet(null);
  const sheet = a.last(), amount = sheet.body.all('input')[0];
  amount.value = '7,77';
  const cat = a.DB.state.categories[0];
  await a.press(sheet, cat.icon + ' ' + cat.name);
  const before = a.txs().length;
  idb.failNext('abort');
  const pressed = await outcome(a.press(sheet, 'Add transaction'));
  ok('a failed save leaves the sheet open, with what you typed', pressed === 'failed' && sheet.open &&
    amount.value === '7,77' && a.txs().length === before, [pressed, sheet.open, amount.value]);
  ok('and says so', /^Not saved/.test(said()), said());
  await a.press(sheet, 'Add transaction');
  ok('trying again saves it, once', !sheet.open && a.txs().filter((t) => t.amount === 7.77).length === 1, a.txs());

  idb.failNext('lost', 2);
  await outcome(a.DB.put('transactions', tx('t8')));
  ok('a connection lost for good offers to reload', alert() && /connection to your data was lost/i.test(alert().text) &&
    /Reload/.test(alert().text), alert() && alert().text);

  console.log('a launch that can’t read the data');
  const b = await app({ idb });
  b.ctx.console.error = () => {};
  b.DB.init = async () => { throw new Error('broken'); };
  const start = await outcome(b.ctx.boot());
  const page = b.document.querySelector('#view-dashboard');
  ok('says so instead of leaving a blank page', start === 'saved' && /Nothing has been deleted/.test(page.text) &&
    page.all('button').some((x) => x.text === 'Try again'), [start, page.text]);

  // A row to repair at launch (no type) on a phone with no space left to save the repair
  await a.DB.put('transactions', { id: 'raw', date: '2026-12-02', amount: -3, accountId: 'gone', note: 'Raw' });
  const c = await app({ idb });
  c.ctx.console.error = () => {};
  idb.failNext('abort', 99);
  await outcome(c.ctx.boot());
  idb.failNext('abort', 0);
  ok('a full phone still opens what is there', !/Nothing has been deleted/.test(c.document.querySelector('#view-dashboard').text) &&
    c.txs().length === a.txs().length, c.document.querySelector('#view-dashboard').text);

  console.log('restoring a backup');
  const disk = fakeIDB(), d = await app({ idb: disk });
  const row = (id, note) => ({ id, date: '2026-12-01', type: 'expense', amount: 5, note, categoryId: 'c', accountId: 'a' });
  await d.DB.bulkPut('transactions', ['m1', 'm2', 'm3'].map((id) => row(id, 'mine')));
  await d.DB.setMeta('budget', { amount: 600 });
  await d.DB.setMeta('autosaveFile', { name: 'mine.json' });
  await d.DB.saveSnapshot({ id: 'snap', at: 1 });
  const other = { transactions: [row('o1', 'other'), { ...row('x', 'no id'), id: undefined }],
    accounts: [{ id: 'a', name: 'Bank', type: 'checking', startingBalance: 0 }],
    categories: [{ id: 'c', name: 'Food' }], rules: [], presets: [], meta: { language: 'it' } };
  const look = (w) => [w.txs().map((t) => t.note).sort().join(), JSON.stringify(w.DB.state.meta.budget || null), w.DB.state.accounts.length].join(' ');
  const mine = look(d);
  disk.failNext('abort');
  const half = await outcome(d.DB.replaceAll(JSON.parse(JSON.stringify(other))));
  ok('a restore that fails leaves your data on screen', half === 'failed' && look(d) === mine, [half, look(d), mine]);
  ok('and on disk', look(await app({ idb: disk })) === mine, look(await app({ idb: disk })));
  const torn = [];
  for (let after = 1; after <= 8; after++) {
    const w = await app({ idb: fakeIDB() }), idb2 = w.ctx.indexedDB;
    await w.DB.replaceAll({ transactions: ['m1', 'm2'].map((id) => row(id, 'mine')), accounts: d.DB.state.accounts,
      categories: d.DB.state.categories, rules: [], presets: [], meta: { budget: { amount: 600 } } });
    const was = look(w);
    idb2.failNext('abort', 1, after);
    const end = await outcome(w.DB.replaceAll(JSON.parse(JSON.stringify(other))));
    idb2.failNext('abort', 0);
    const saw = look(w), kept = look(await app({ idb: idb2 }));
    if (saw !== kept || (end === 'failed') !== (saw === was)) torn.push([after, end, saw, kept]);
  }
  ok('wherever it stops, never half of each', !torn.length, torn[0]);
  await d.DB.replaceAll(JSON.parse(JSON.stringify(other)));
  const wanted = 'no id,other null 1';
  ok('one that works leaves only the backup', look(d) === wanted && look(await app({ idb: disk })) === wanted, [look(d), look(await app({ idb: disk }))]);
  ok('every row has an id', d.txs().every((t) => t.id), d.txs());
  ok('the linked file is this device’s, and stays', d.DB.state.meta.autosaveFile && d.DB.state.meta.autosaveFile.name === 'mine.json' &&
    d.DB.state.meta.language === 'it', d.DB.state.meta);
  ok('so do the snapshots', (await d.DB.listSnapshots()).length === 1);
  disk.failNext('abort', 1, 1);
  const wiped = await outcome(d.DB.wipeAll());
  ok('erasing everything is all or nothing too', ['failed', 'saved'].includes(wiped) && look(d) === (wiped === 'failed' ? wanted : ' null 0') &&
    disk.dump('expense-tracker').transactions.length === d.txs().length, [wiped, look(d)]);
  disk.failNext('abort', 0);
  await d.DB.wipeAll();
  ok('and erases the snapshots', !d.txs().length && !(await d.DB.listSnapshots()).length);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
