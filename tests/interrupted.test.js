/* Actions made of several writes, when one in the middle fails: what's on screen is what was
   saved, doing it again finishes the job without doubling anything, and two settings changed
   in a row are both kept. */
const vm = require('vm');
const { app, fakeIDB } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const outcome = (p) => Promise.race([Promise.resolve(p).then(() => 'done', () => 'failed'),
  new Promise((r) => setTimeout(() => r('never ends'), 500))]);
/** Try `action` with the disk filling up after 0, 1, 2… writes, then again with space. */
const launch = async () => {
  const idb = fakeIDB(), a = await app({ idb });
  a.idb = idb;
  a.DB.onFail = a.ctx.saveFailed;
  a.said = () => a.document.querySelector('#toast').textContent || '';
  a.drawn = 0;
  a.ctx.render = () => { a.drawn++; };
  return a;
};
const row = (id, extra) => ({ id, date: '2026-12-01', type: 'expense', amount: 5, note: id, categoryId: 'c1', accountId: 'a1', ...extra });

(async () => {
  console.log('importing a CSV with new categories');
  const csv = [['Date', 'What', 'Amount', 'Category'], ['01/12/2026', 'ZETA UNO', '-10,00', 'Palestra'], ['02/12/2026', 'ZETA DUE', '-20,00', 'Libri'],
    ['03/12/2026', 'PRELIEVO', '-50,00', '']];
  const names = (a) => a.txs().map((t) => t.note + '→' + ((a.DB.category(t.categoryId) || {}).name || t.type)).sort().join();
  const wrong = [];
  for (let after = 0; after < 6; after++) {
    const a = await launch();
    const st = { hasHeader: true, dateCol: 0, descCol: 1, amountCol: 2, catCol: 3, mode: 'single', accountId: a.acct('Checking').id,
      _wset: { mode: 'transfer', toAccountId: a.acct('Cash').id } };
    const cats = a.DB.state.categories.length;
    a.ctx.openImportPreview(csv, st);
    const sheet = a.last();
    a.idb.failNext('abort', 99, after);
    await outcome(a.press(sheet, 'Import 3'));
    a.idb.failNext('abort', 0);
    if (sheet.open) await outcome(a.press(sheet, 'Import 3'));
    const got = [names(a), a.DB.state.categories.length - cats];
    if (got[0] !== 'PRELIEVO→transfer,ZETA DUE→Libri,ZETA UNO→Palestra' || got[1] !== 2) wrong.push([after, ...got]);
  }
  ok('wherever it stops, importing again gives each row its category, once', !wrong.length, wrong);

  console.log('importing a yearly sheet');
  wrong.length = 0;
  const line = (name, v) => ({ name, group: 'Casa', values: [v, ...new Array(11).fill(null)] });
  for (let after = 0; after < 6; after++) {
    const a = await launch();
    const st = { year: 2025, accountId: a.acct('Checking').id, mode: 'monthly', day: 1,
      sections: [{ include: true, type: 'expense', src: { title: 'Uscite', lines: [line('Palestra', 30), line('Libri', 12)] } }] };
    const cats = a.DB.state.categories.length;
    a.ctx.openGridMapping(st, {}, new Set(), () => {});
    const sheet = a.last();
    const go = () => { const b = [...sheet.body.all('button'), sheet.footer].filter(Boolean).pop(); return (b.on.click || b.onclick)(); };
    a.idb.failNext('abort', 99, after);
    await outcome(go());
    a.idb.failNext('abort', 0);
    if (sheet.open) await outcome(go());
    const got = [names(a), a.DB.state.categories.length - cats, (a.DB.state.meta.categoryGroups || []).length];
    if (got[0] !== 'Libri→Libri,Palestra→Palestra' || got[1] !== 2 || got[2] !== 1) wrong.push([after, ...got]);
  }
  ok('the same: no category or group twice', !wrong.length, wrong);

  console.log('restoring and merging a backup');
  const theirs = { app: 'expense-tracker', version: 1, accounts: [{ id: 'a1', name: 'Theirs', type: 'checking', startingBalance: 100 }],
    categories: [{ id: 'c1', name: 'Food', icon: '🍕', color: 'green' }], rules: [], presets: [], transactions: [row('theirs')], meta: {} };
  let a = await launch();
  await a.DB.setMeta('language', 'en');
  await a.ctx.handleBackupText(JSON.stringify(theirs));
  const replacing = a.press(a.last(), 'Replace everything');
  a.idb.failNext('abort', 99, 1);                            // the restore itself, and nothing after it
  await a.press(a.last(), 'Replace all data');
  const end = await outcome(replacing);
  a.idb.failNext('abort', 0);
  ok('a restore that went in says so, and is drawn', end === 'done' && a.txs()[0].id === 'theirs' && a.drawn > 0 &&
    /restored/.test(a.said()), [end, a.drawn, a.said()]);
  ok('with this phone’s language, in the same step', a.DB.state.meta.language === 'en' &&
    (await app({ idb: a.idb })).DB.state.meta.language === 'en', a.DB.state.meta);

  a = await launch();
  await a.ctx.handleBackupText(JSON.stringify(theirs));
  a.idb.failNext('abort', 99, 2);
  const sheet = a.last(), merging = await outcome(a.press(sheet, 'Merge with current data'));
  a.idb.failNext('abort', 0);
  ok('a merge that stops halfway draws what went in', merging === 'failed' && a.drawn > 0, [merging, a.drawn]);
  ok('and doesn’t claim that nothing changed', /^Not saved/.test(a.said()) && !/Nothing was changed/.test(a.said()), a.said());
  await a.ctx.handleBackupText(JSON.stringify(theirs));
  await a.press(a.last(), 'Merge with current data');
  ok('merging again finishes it, once', a.txs().length === 1 && a.DB.state.accounts.filter((x) => x.name === 'Theirs').length === 1);

  console.log('merging two accounts');
  wrong.length = 0;
  for (let after = 0; after < 6; after++) {
    a = await launch();
    const one = a.acct('Checking'), two = a.acct('Cash');
    await a.DB.bulkPut('accounts', [{ ...one, startingBalance: 100.1 }, { ...two, startingBalance: 50.2 }]);
    await a.DB.put('transactions', row('t', { accountId: one.id }));
    const count = a.DB.state.accounts.length;
    a.idb.failNext('abort', 99, after);
    await outcome(a.ctx.mergeAccounts(one.id, two.id));
    a.idb.failNext('abort', 0);
    if (a.DB.account(one.id)) await a.ctx.mergeAccounts(one.id, two.id);
    const got = [a.DB.account(two.id).startingBalance, a.txs()[0].accountId === two.id, a.DB.state.accounts.length];
    if (got[0] !== 150.3 || !got[1] || got[2] !== count - 1) wrong.push([after, ...got]);
  }
  ok('trying again never counts a starting balance twice', !wrong.length, wrong);

  console.log('settings changed twice in a row');
  a = await launch();
  await Promise.all([a.ctx.saveNotifPair('A', 'same'), a.ctx.saveNotifPair('B', 'other')]);
  ok('both answers are kept', Object.keys(a.DB.state.meta.notifPairs).join() === 'A,B', a.DB.state.meta.notifPairs);
  await a.ctx.savePlanIncome(1500);
  const typing = a.ctx.savePlanIncome(2000);
  ok('the next screen already sees what you typed', a.ctx.incomeFor(2026, 11) === 2000, a.ctx.incomeFor(2026, 11));
  await typing;
  a.idb.failNext('abort');
  const lost = await outcome(a.ctx.savePlanIncome(3000));
  ok('a setting that can’t be saved goes back to what it was', lost === 'failed' && a.ctx.incomeFor(2026, 11) === 2000, [lost, a.ctx.incomeFor(2026, 11)]);
  a.idb.failNext('abort', 2);
  await Promise.all([outcome(a.ctx.savePlanIncome(4000)), outcome(a.ctx.savePlanIncome(5000))]);
  ok('so do two', a.ctx.incomeFor(2026, 11) === 2000 && (await app({ idb: a.idb })).ctx.incomeFor(2026, 11) === 2000, a.ctx.incomeFor(2026, 11));

  console.log('a full phone, when a backup matters most');
  a = await launch();
  await a.DB.put('transactions', row('t', { accountId: a.acct('Cash').id }));
  const files = [];
  vm.runInContext('U', a.ctx).saveFile = async (name) => { files.push(name); return 'saved'; };
  a.idb.failNext('abort', 99);
  a.ctx.askPassword = async () => 'password1';
  await a.ctx.exportEncrypted();
  ok('an encrypted file that was saved isn’t called a failure', files.length === 1 && /exported/.test(a.said()), [files, a.said()]);
  const plain = await outcome(a.ctx.exportJSON());
  ok('nor is a plain one', plain === 'done' && files.length === 2 && /exported/.test(a.said()), [plain, a.said()]);
  a.DB.state.meta.installedAt = 1; a.DB.state.meta.changesSinceBackup = 9999; a.DB.state.meta.backupSnoozeUntil = 0;
  a.DB.state.meta.lastBackup = 1;
  const find = a.document.querySelector;
  a.document.querySelector = (s) => (s === '.sheet' ? null : find(s));
  a.ctx.setTimeout = (f) => { f(); return 0; };
  const before = a.sheets.length;
  await outcome(a.ctx.maybeRemindBackup());
  ok('the reminder still opens', a.sheets.length === before + 1, a.sheets.length - before);
  a.idb.failNext('abort', 0);

  console.log('“Which account is this?”');
  a = await launch();
  let placed = 0;
  a.ctx.openSourcesSheet([{ key: 'app:zeta', name: 'Zeta' }], {}, async () => { placed++; });
  a.idb.failNext('abort', 99, 1);
  await outcome(a.press(a.last(), 'Continue'));
  a.idb.failNext('abort', 0);
  await outcome(a.press(a.last(), 'Continue'));
  ok('Continue works again after a failure', placed === 1 && a.DB.state.accounts.filter((x) => x.name === 'Zeta').length === 1, placed);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
