/* What an import does to an app that's already in use, end to end: the real scripts, all
   loaded together, with the real DB on its in-memory fallback. Sheets are captured instead
   of drawn, so a test can read a select or press a button.
     · the first-time question about an app or a Wallet card;
     · edits and deletions surviving the next import of the same file;
     · merging accounts, and sending two cards to one. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const { ROOT, scripts } = require('./app-source');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

/* Just enough DOM for el(), append and select values */
class Node {
  constructor(tag) { this.tag = tag; this.kids = []; this.on = {}; this.style = {}; this.className = '';
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false }; }
  append(...k) { this.kids.push(...k.filter((x) => x != null)); }
  appendChild(k) { this.kids.push(k); return k; }
  remove() {} focus() {} setAttribute(k, v) { this[k] = v; }
  addEventListener(t, f) { this.on[t] = f; }
  querySelector() { return new Node('x'); }
  set innerHTML(v) { this.kids = []; this.html = v; } get innerHTML() { return this.html || ''; }
  all(tag) { return this.kids.flatMap((k) => (k instanceof Node ? [...(k.tag === tag ? [k] : []), ...k.all(tag)] : [])); }
  get text() { return (this.textContent || '') + this.kids.map((k) => (k instanceof Node ? k.text : '')).join(' '); }
}

async function app() {
  const document = { createElement: (t) => new Node(t), addEventListener() {}, body: new Node('body'),
    querySelector: () => new Node('x'), querySelectorAll: () => [], createTextNode: (t) => { const n = new Node('#'); n.textContent = t; return n; } };
  const ctx = vm.createContext({ ...lang, console: { ...console, warn() {} }, Intl, Date, Math, Number, String, Array, Object, JSON,
    Map, Set, Promise, setTimeout: () => 0, clearTimeout() {}, crypto: require('crypto').webcrypto, Node,
    window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
    document, navigator: {}, location: { search: '' }, requestAnimationFrame() {} });
  for (const s of scripts) new vm.Script(fs.readFileSync(path.join(ROOT, s), 'utf8'), { filename: s }).runInContext(ctx);
  const sheets = [];
  ctx.openSheet = (title, build) => {
    const body = new Node('div'), s = { title, body, open: true };
    const api = { body, close() { s.open = false; }, setTitle() {}, setFooter(n) { s.footer = n; } };
    sheets.push(s); build(body, api); return api;
  };
  ctx.render = () => {}; ctx.show = () => {};
  ctx.toastUndo = undefined;
  const DB = vm.runInContext('DB', ctx);
  await DB.init();
  const press = async (sheet, label) => {
    const b = sheet.body.all('button').concat(sheet.footer ? [sheet.footer] : []).find((x) => x.text.trim().startsWith(label));
    if (!b) throw new Error('no button "' + label + '" in ' + sheet.title + ': ' + sheet.body.all('button').map((x) => x.text));
    await (b.on.click || b.onclick)();
  };
  const last = () => sheets[sheets.length - 1];
  return { ctx, DB, sheets, press, last, txs: () => DB.state.transactions,
    acct: (name) => DB.state.accounts.find((a) => a.name === name),
    /** Import, answering "Which account is this?" with the defaults (or `pick`). */
    async load(text, pick) {
      await ctx.handleNotifyText(text);
      if (last().title === 'Which account is this?' && last().open) {
        if (pick) pick(last().body.all('select'), last());
        await press(last(), 'Continue');
      }
      return last();
    } };
}

const line = (a, text, title, when) => [a, '', text, '', title, '', when].join(' ~ ');
const wal = (text, title, when) => line('Google Wallet', text, title, when);
const REV = 'Revolut ~  ~ 🍽️ Hai speso 34 €\nSaldo di EUR: 119,63 € ~  ~ Il Ritrovo ~  ~ 2026-12-19 20:21:43';
const REVW = wal('34,00 € con Revolut', 'IL RITROVO', '2026-12-19 20:21:59');
const INT = line('Intesa Sanpaolo Mobile', '💸 Hai pagato 0,99 € con la carta *6181 da Prime Video', 'Prime Video', '2026-12-20 09:41:49');
const INTW = wal('0,99 € con Visa •••• 6181', 'PRIME VIDEO', '2026-12-20 09:41:55');
const PP = line('PayPal', 'Hai inviato 1,00 € EUR a Filippo', 'PayPal', '2026-12-19 17:05:16');
const LOG = [PP, REV, REVW, INT, INTW].join('\n');

(async () => {
  console.log('the first time an app or a card shows up');
  let a = await app();
  await a.ctx.handleNotifyText(LOG);
  let ask = a.last();
  ok('asks which accounts they are', ask.title === 'Which account is this?' && !a.txs().length, ask.title);
  const labels = ask.body.all('label').map((l) => l.text);
  ok('one question per app and per unknown card; Google Wallet is none of them', labels.length === 4 &&
    labels[3].includes('Visa •••• 6181') && !labels.some((l) => /Google Wallet”/.test(l)), labels);
  ok('the card is suggested as the bank app that announced the same payment',
    ask.body.all('select')[3].value === 'app:intesa sanpaolo mobile', ask.body.all('select')[3].value);
  await a.press(ask, 'Continue');
  ok('each payment is in once', a.txs().length === 3, a.txs());
  ok('on the account that paid', a.txs().find((t) => t.amount === 34).accountId === a.acct('Revolut').id &&
    a.txs().find((t) => t.amount === 0.99).accountId === a.acct('Intesa Sanpaolo Mobile').id, a.txs());
  ok('no Google Wallet account', !a.acct('Google Wallet'), a.DB.state.accounts.map((x) => x.name));
  const n = a.sheets.length;
  await a.ctx.handleNotifyText(LOG);
  ok('the second import asks nothing and adds nothing', a.sheets.length === n + 1 &&
    a.last().title === 'Notifications imported' && a.txs().length === 3, a.last().title);

  a = await app();
  const checking = a.acct('Checking').id;
  await a.load(LOG, (sel) => { sel[1].value = checking; sel[2].value = checking; });
  ok('two apps sent to one account land together', a.txs().filter((t) => t.accountId === checking).length === 2, a.txs());

  console.log('coming from the version that had a Google Wallet account');
  a = await app();
  const gw = await a.DB.put('accounts', { id: null, name: 'Google Wallet', type: 'checking', startingBalance: 0 });
  const rv = await a.DB.put('accounts', { id: null, name: 'Revolut', type: 'checking', startingBalance: 0 });
  await a.DB.setMeta('bankAccountMap', { 'app:google wallet': gw.id, 'app:revolut': rv.id });
  const cat = a.DB.state.categories[0].id;
  await a.DB.put('transactions', { id: 'm', externalId: 'ntf-REVOLUT-2026-12-19-202143--3400', altIds: ['ntf-GOOGLEWALLET-2026-12-19-202159--3400'],
    date: '2026-12-19', amount: 34, type: 'expense', categoryId: cat, accountId: gw.id, note: 'Il Ritrovo' });
  let done = await a.load([REV, REVW].join('\n'));
  ok('its payments move to the card that paid', a.txs().length === 1 && a.txs()[0].accountId === rv.id, a.txs());
  ok('and it says the account can go', /can delete it/.test(done.body.text), done.body.text);

  console.log('a Wallet notification that arrives late');
  a = await app();
  await a.load(REV);
  await a.load(REV + '\n' + REVW.replace('2026-12-19 20:21:59', '2026-12-20 21:00:00'));
  ok('the next day: still one payment, on its own day', a.txs().length === 1 && a.txs()[0].date === '2026-12-19', a.txs());
  const farW = REVW.replace('2026-12-19 20:21:59', '2026-12-22 21:00:00');
  a = await app();
  await a.load(REV + '\n' + farW);
  let q = a.ctx.notifQuestions();
  ok('three days later: both in, and Review asks', a.txs().length === 2 && q.pairs.length === 1, a.txs());
  await a.ctx.mergeNotifPair(q.pairs[0], a.ctx.notifPayer(q.pairs[0].a, q.pairs[0].b));
  await a.load(REV + '\n' + farW);
  ok('"one payment" holds on the next import, with the bank\'s name', a.txs().length === 1 && a.txs()[0].note === 'Il Ritrovo' && !a.ctx.notifQuestions().pairs.length, a.txs());

  // Monday's coffee: Revolut only. Tuesday's same coffee: Wallet is in the file before
  // Revolut's own notification, so for one import it looks like Monday's, late.
  const cof = (d) => line('Revolut', 'Hai speso 1,30 €', 'Bar', d), cofW = wal('1,30 € con Revolut', 'BAR', '2026-12-15 08:00:02');
  a = await app();
  await a.load(cof('2026-12-14 08:00:00') + '\n' + cofW);
  ok('for now, one', a.txs().length === 1, a.txs());
  await a.load([cof('2026-12-14 08:00:00'), cofW, cof('2026-12-15 08:00:01')].join('\n'));
  await a.load([cof('2026-12-14 08:00:00'), cofW, cof('2026-12-15 08:00:01')].join('\n'));
  ok('its real twin arrives: two coffees, one per day', a.txs().map((t) => t.date).sort().join() === '2026-12-14,2026-12-15', a.txs());

  console.log('a payment that got in twice before it was known to be one');
  a = await app();
  const visa = (sel) => { sel[1].value = '__new'; };
  await a.load(INT + '\n' + INTW, visa);
  q = a.ctx.notifQuestions();
  ok('a card kept apart: two rows and a question', a.txs().length === 2 && q.pairs.length === 1, a.txs());
  const spent = a.txs().find((t) => t.accountId === a.acct('Visa •••• 6181').id);
  await a.DB.put('transactions', { ...spent, tripId: 'trip1' });
  await a.ctx.placeSource('card:visa 6181', 'Visa', 'app:intesa sanpaolo mobile');
  await a.load(INT + '\n' + INTW);
  ok('tied to its app in Settings: folded into one on the next import', a.txs().length === 1 &&
    a.txs()[0].accountId === a.acct('Intesa Sanpaolo Mobile').id, a.txs());
  ok('nothing on either row is lost', a.txs()[0].tripId === 'trip1', a.txs()[0]);
  ok('the question goes with it', !a.ctx.notifQuestions().pairs.length);

  a = await app();
  const DAY2 = (INT + '\n' + INTW).replace(/2026-12-20/g, '2026-12-21');
  await a.load([INT, INTW, DAY2].join('\n'), visa);
  q = a.ctx.notifQuestions();
  ok('two days, two questions', q.pairs.length === 2, q.pairs.length);
  const bank = a.acct('Intesa Sanpaolo Mobile').id;
  const keep = [q.pairs[0].a, q.pairs[0].b].find((t) => t.accountId === bank);
  await a.ctx.mergeNotifPair(q.pairs[0], keep);
  ok('answering one answers both: now it knows whose card it is', a.txs().length === 2 &&
    a.txs().every((t) => t.accountId === bank) && !a.ctx.notifQuestions().pairs.length, a.txs());
  await a.load([INT, INTW, DAY2, (INT + '\n' + INTW).replace(/2026-12-20/g, '2026-12-22')].join('\n'));
  ok('and the third day needs no question', a.txs().length === 3 && !a.ctx.notifQuestions().pairs.length, a.txs());

  console.log('your changes against the next import');
  a = await app();
  await a.load(LOG);
  const cash = a.acct('Cash').id;
  const edit = async (amount, change) => {
    const old = a.txs().find((t) => t.amount === amount), next = { ...old, ...change };
    a.ctx.markEdits(old, next);
    await a.DB.put('transactions', next);
    return old.id;
  };
  const id34 = await edit(34, { amount: 17, note: 'Dinner, my half', accountId: cash });
  const id99 = await edit(0.99, { accountId: cash, categoryId: cat });
  await a.load(LOG);
  const e34 = a.txs().find((t) => t.id === id34), e99 = a.txs().find((t) => t.id === id99);
  ok('amount, note and account stay as you left them', a.txs().length === 3 && e34.amount === 17 &&
    e34.note === 'Dinner, my half' && e34.accountId === cash, e34);
  ok('an account changed on its own stays too', e99.accountId === cash && !e99.userEdited, e99);
  await a.ctx.deleteTransactions(a.txs().slice());
  done = await a.load(LOG);
  ok('deleted payments stay deleted', !a.txs().length && /3 payments you had deleted/.test(done.body.text), done.body.text);
  await a.press(done, 'Add them back');
  ok('unless you ask for them', a.txs().length === 3, a.txs());

  a = await app();
  await a.load(REV);
  await a.ctx.deleteTransactions(a.txs().slice());
  await a.load(REV + '\n' + REVW);
  ok('deleted before its Wallet twin arrived: the twin doesn\'t bring it back', !a.txs().length, a.txs());
  a = await app();
  await a.load(REV);
  const gone = a.txs().slice();
  await a.ctx.deleteTransactions(gone);
  await a.ctx.restoreTransactions(gone);
  await a.load(REV);
  ok('undoing the deletion leaves no trace', a.txs().length === 1 && !Object.keys(a.DB.state.meta.deletedImports).length);
  a = await app();
  await a.load(LOG);
  const back = JSON.parse(JSON.stringify(a.ctx.buildBackupPayload()));
  ok('a backup carries what imports remember', back.meta.notifCards && back.meta.notifPairs && back.meta.importNames, back.meta);

  console.log('a CSV');
  a = await app();
  const st = { hasHeader: true, dateCol: 0, descCol: 1, amountCol: 2, catCol: null, mode: 'single', accountId: a.acct('Checking').id };
  const csv = [['Date', 'What', 'Amount'], ['01/12/2026', 'CONAD', '-10,00'], ['02/12/2026', 'LIDL', '-20,00'], ['03/12/2026', 'IKEA', '-30,00']];
  a.ctx.openImportPreview(csv, st);
  await a.press(a.last(), 'Import 3');
  const conad = a.txs().find((t) => t.note === 'CONAD');
  await a.DB.put('transactions', { ...conad, amount: 8, note: 'Spesa' });
  await a.ctx.deleteTransactions([a.txs().find((t) => t.note === 'LIDL')]);
  a.ctx.openImportPreview(csv, st);
  ok('edited and deleted rows aren\'t offered again', /Nothing to import/.test(a.last().body.text) &&
    /1 you had deleted/.test(a.last().body.text), a.last().body.text);
  await a.press(a.last(), 'Include it');
  await a.press(a.last(), 'Import 1');
  ok('the deleted one comes back if you ask', a.txs().length === 3 && a.txs().some((t) => t.note === 'LIDL'), a.txs());

  console.log('a yearly sheet');
  const G = { year: 2026, types: ['expense'], skip: new Set() };
  const row = (m, amount) => ({ id: null, externalId: 'grid:2026-0' + m + ':expense:casa/affitto', date: '2026-0' + m + '-28',
    amount, type: 'expense', categoryId: 'c', accountId: 'x', note: 'Affitto' });
  const old = [{ ...row(1, 600), id: '1', categoryId: 'mine', userFields: ['categoryId'] }];
  const d = a.ctx.gridDiff([row(1, 650), row(2, 600)], old, { ...G, gone: { [row(2, 1).externalId]: 1 } });
  ok('your category stays, the amount follows the sheet', d.update.length === 1 && d.update[0].categoryId === 'mine' &&
    d.update[0].amount === 650, d);
  ok('a deleted month stays out', !d.add.length && d.out.length === 1, d);

  console.log('merging accounts');
  a = await app();
  await a.load(LOG);
  const from = a.acct('Intesa Sanpaolo Mobile'), to = a.acct('Revolut');
  await a.DB.put('accounts', { ...from, startingBalance: 100.1 });
  await a.DB.put('accounts', { ...to, startingBalance: 50.2 });
  await a.DB.put('transactions', { id: 'tr', type: 'transfer', amount: 25, date: '2026-12-01', accountId: from.id, toAccountId: to.id });
  await a.DB.put('transactions', { id: 'tc', type: 'transfer', amount: 5, date: '2026-12-01', accountId: from.id, toAccountId: a.acct('Cash').id });
  const total = a.DB.totalBalance(), before = JSON.stringify([a.txs().length, a.DB.state.meta.bankAccountMap]);
  const undo = await a.ctx.mergeAccounts(from.id, to.id);
  ok('the total balance doesn\'t move', Math.abs(a.DB.totalBalance() - total) < 0.001, [total, a.DB.totalBalance()]);
  ok('the account is gone, its transactions moved', !a.DB.account(from.id) && !a.txs().some((t) => t.accountId === from.id));
  ok('a transfer between the two is gone, one to Cash isn\'t', !a.txs().some((t) => t.id === 'tr') &&
    a.txs().find((t) => t.id === 'tc').accountId === to.id);
  await a.load(LOG + '\n' + (INT + '\n' + INTW).replace(/2026-12-20/g, '2026-12-22'));
  ok('new payments from it follow, without asking', a.txs().filter((t) => t.amount === 0.99 && t.accountId === to.id).length === 2 &&
    !a.acct('Intesa Sanpaolo Mobile'), a.txs());
  a.DB.state.transactions = a.txs().filter((t) => t.date !== '2026-12-22');
  await undo();
  ok('undo puts it all back', JSON.stringify([a.txs().length, a.DB.state.meta.bankAccountMap]) === before &&
    a.DB.account(from.id).startingBalance === 100.1 && Math.abs(a.DB.totalBalance() - total) < 0.001);

  a.ctx.openImportSourcesSheet();
  const src = a.ctx.importSources();
  ok('Settings lists every app and card, and no wallet app', src.length === 4 && !src.some((s) => /google/i.test(s.key)), src);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
