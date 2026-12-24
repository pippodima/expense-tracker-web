/* Automatic snapshots (js/app/data/autosave.js): one per real change, and old ones thinned
   out instead of dropped, so a mistake noticed days later can still be undone. */
const { app, fakeIDB } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const DAY = 86400000;

(async () => {
  console.log('when one is taken');
  const idb = fakeIDB();
  let a = await app({ idb, now: '2026-12-01T09:00:00' });
  const count = async (w) => (await w.DB.listSnapshots()).length;
  const tx = (w, id, date, extra) => w.DB.put('transactions', { id, date, type: 'expense', amount: 5, note: 'Bar ' + id,
    categoryId: w.DB.state.categories[0].id, accountId: w.DB.state.accounts[0].id, ...extra });
  await tx(a, 'm', '2026-12-01');
  await tx(a, 'b', '2026-12-01');
  await a.ctx.runAutosave('change');
  for (let i = 0; i < 12; i++) {
    a.setNow(Date.parse('2026-12-01T10:00:00') + i * 60000);
    await a.ctx.runAutosave('hidden');
  }
  ok('closing the app without changes saves nothing', await count(a) === 1, await count(a));
  await a.ctx.setPrivacy({ on: true });
  await a.ctx.runAutosave('hidden');
  ok('nor does hiding the amounts', await count(a) === 1, await count(a));

  // After a relaunch the rows come back in another order
  a = await app({ idb, now: '2026-12-02T09:00:00' });
  await a.ctx.runAutosave('hidden');
  ok('nor a relaunch', await count(a) === 1, await count(a));
  await tx(a, 'c', '2026-12-02');
  await Promise.all([a.ctx.runAutosave('hidden'), a.ctx.runAutosave('close')]);
  ok('a change is saved, once', await count(a) === 2, await count(a));
  const newest = (await a.DB.listSnapshots())[0];
  ok('with everything in it', JSON.parse(newest.data).transactions.length === 3 && newest.counts.transactions === 3);

  await tx(a, 'd', '2026-12-02');
  a.setNow('2026-12-02T10:00:00');
  idb.failNext('abort');
  await a.ctx.runAutosave('hidden');
  const missed = await count(a);
  await a.ctx.runAutosave('hidden');
  ok('one that couldn’t be saved is tried again', missed === 2 && await count(a) === 3, [missed, await count(a)]);

  const same = JSON.parse(JSON.stringify(a.ctx.buildBackupPayload()));
  await a.DB.wipeAll();
  await a.DB.replaceAll(same);
  await a.ctx.runAutosave('hidden');
  ok('after erasing everything, the same data brought back is saved again', await count(a) === 1, await count(a));

  console.log('which are kept');
  const now = new Date('2026-12-24T18:00:00').getTime();
  const at = (days, minutes = 0) => ({ id: days + '/' + minutes, at: now - days * DAY - minutes * 60000 });
  const many = [...Array(40)].map((_, i) => at(0, i)).concat([...Array(60)].map((_, i) => at(i + 1)));
  const kept = a.ctx.snapshotsToKeep([...many].reverse());
  const age = (s) => Math.round((now - s.at) / DAY);
  const days = many.filter((s) => kept.has(s.id)).map(age);
  ok('the newest five', many.slice(0, 5).every((s) => kept.has(s.id)), [...kept]);
  ok('one a day for a week', [1, 2, 3, 4, 5, 6].every((d) => days.includes(d)), days);
  ok('then one a week, about a month back', Math.max(...days) >= 21 && Math.max(...days) <= 35, days);
  ok('sixteen at most', kept.size <= 16, kept.size);
  const rare = [0, 45, 90, 400].map((d) => at(d));
  ok('someone who rarely opens the app loses none', a.ctx.snapshotsToKeep(rare).size === 4);

  console.log('a mistake noticed weeks later');
  const idb2 = fakeIDB();
  a = await app({ idb: idb2, now: '2026-10-30T09:00:00' });       // a Friday
  for (let i = 0; i < 20; i++) await tx(a, 'old' + i, '2026-10-' + String(i + 10));
  await a.ctx.runAutosave('change');
  await a.DB.bulkDel('transactions', a.txs().map((t) => t.id));       // the mistake, on Monday
  for (let d = 0; d < 20; d++) {
    for (let k = 0; k < 8; k++) {
      a.setNow(Date.parse('2026-11-02T10:00:00') + d * DAY + k * 3600000);
      if (k % 4 === 0) await tx(a, 'n' + d + '-' + k, '2026-11-02');
      await a.ctx.runAutosave('hidden');
    }
  }
  const list = await a.DB.listSnapshots();
  ok('three weeks and 160 closings later, the good copy is still there', list.some((s) => s.counts.transactions === 20 &&
    JSON.parse(s.data).transactions.some((t) => t.id === 'old0')) && list.length <= 16,
    list.map((s) => new Date(s.at).toISOString().slice(0, 10) + ':' + s.counts.transactions));

  console.log('snapshots from before');
  const idb3 = fakeIDB();
  a = await app({ idb: idb3, now: '2026-12-24T09:00:00' });
  await tx(a, 'then', '2026-12-20');
  const was = a.ctx.buildBackupPayload();
  await a.DB.saveSnapshot({ id: 'snap-old', at: Date.parse('2026-12-20T09:00:00'), reason: 'close', hash: 'abc', size: 1,
    counts: { transactions: 1, accounts: 2, categories: 9, rules: 0 }, data: JSON.stringify(was) });
  await a.DB.del('transactions', 'then');
  a.ctx.openSnapshotsSheet();
  await new Promise((r) => setTimeout(r, 30));
  const sheet = a.last(), restoring = a.press(sheet, 'Restore');
  await a.press(a.last(), 'Restore');
  await restoring;
  ok('still open and restore', a.txs().length === 1 && a.txs()[0].id === 'then', a.txs());
  ok('with a copy of what they replaced', (await a.DB.listSnapshots()).some((s) => s.reason === 'pre-restore' && s.counts.transactions === 0));

  console.log('the copy taken before a restore');
  const idb4 = fakeIDB();
  a = await app({ idb: idb4, now: '2026-12-24T09:00:00' });
  await tx(a, 'one', '2026-12-20');
  await a.ctx.runAutosave('change');
  for (const id of ['two', 'three', 'four']) await tx(a, id, '2026-12-21');
  const openRestore = async () => {
    a.ctx.openSnapshotsSheet();
    await new Promise((r) => setTimeout(r, 30));
    const rows = a.last().body.all('button').filter((b) => b.text === 'Restore');
    const done = rows[rows.length - 1].on.click();           // the oldest
    return { done };
  };
  const settle = () => new Promise((r) => setTimeout(r, 30));
  const inApp = () => a.txs().map((t) => t.id).join();
  let r = await openRestore();
  idb4.failNext('abort');
  await a.press(a.last(), 'Restore');
  await settle();
  ok('if it can’t be saved, the restore stops and asks', inApp() === 'one,two,three,four' && a.last().open &&
    /couldn’t be saved/.test(a.last().body.text), [inApp(), a.last().body.text]);
  if (/couldn’t be saved/.test(a.last().body.text)) await a.press(a.last(), 'Cancel');
  await r.done;
  ok('and saying no leaves everything as it was', inApp() === 'one,two,three,four', inApp());
  await a.DB.setMeta('autosave', { snapshots: false });
  const were = await count(a);
  a.setNow('2026-12-24T10:00:00');
  r = await openRestore();
  await a.press(a.last(), 'Restore');
  await r.done;
  ok('it is taken even with automatic snapshots off, as the sheet says', inApp() === 'one' && await count(a) === were + 1,
    [inApp(), were, await count(a)]);

  await a.DB.setMeta('autosave', { snapshots: true });
  await tx(a, 'five', '2026-12-22');
  const had = await count(a), said = [];
  a.DB.onFail = (e) => said.push(e.message);
  idb4.failNext('abort', 99, 1);                             // room for the snapshot and nothing else
  for (let i = 0; i < 4; i++) { a.setNow('2026-12-24T11:0' + i + ':00'); await a.ctx.runAutosave('hidden'); }
  idb4.failNext('abort', 0);
  ok('a snapshot and the note that it was taken are saved together', await count(a) === had + 1 && !said.length,
    [had, await count(a), said]);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
