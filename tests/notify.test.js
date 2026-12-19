/* MacroDroid notification log: the real Notify.parse from js/notify.js on the shapes the
   phone writes, and the real applyBankSync deciding what lands in the app. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const { src } = require('./app-source');

const nctx = vm.createContext({});
vm.runInContext(fs.readFileSync(ROOT + '/js/notify.js', 'utf8') + '\nglobalThis.Notify = Notify;', nctx);
const Notify = nctx.Notify;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const line = (app, text, title, when, sub = '', lines = '') =>
  [app, '', text, sub, title, lines, when].join(' ~ ');

// The real log: older " - " lines first (no app name), then the "~" format
const OLD = [
  'PayPal2026-12-19 16:25:29 - Hai inviato 1,00 € EUR a Filippo Di martino -  - PayPal -  - 2026-12-19 16:29:36',
  ' - Hai pagato 1,06 € (1,12 USD) presso Paypal *pippodima99 💳',
  'Saldo EUR: 153,63 € -  - Paypal *pippodima99 -  - 2026-12-19 16:33:13',
  ' - da Filippo Di martino -  - Hai ricevuto 1,00 € EUR -  - 2026-12-19 16:39:35'
].join('\n');
const REAL = 'PayPal ~  ~ Hai inviato 1,00 € EUR a Filippo Di martino ~  ~ PayPal ~  ~ 2026-12-19 17:05:16';
const PAID = 'PayPal ~  ~ Hai pagato 1,06 € (1,12 USD) presso Paypal *pippodima99 💳\n' +
  'Saldo EUR: 153,63 € ~  ~ Paypal *pippodima99 ~  ~ 2026-12-19 16:33:13';
const GOT1 = line('PayPal', 'da Filippo Di martino', 'Hai ricevuto 1,00 € EUR', '2026-12-19 16:39:35');
const GOT2 = line('PayPal', 'da Filippo Di martino', 'Hai ricevuto 1,00 € EUR', '2026-12-19 16:40:18');

console.log('reading the file');
ok('recognised as a notification log', Notify.looksLikeLog(OLD + '\n' + REAL));
ok('a Wallet iOS log is not', !Notify.looksLikeLog('Titolo: buddy\nCorpo: 5,00 €\nData: 3 ott 2026, 01:30'));
let r = Notify.parse(OLD + '\n' + REAL);
ok('old " - " lines skipped and counted', r.old === 3 && r.rows.length === 1, r);
ok('sent money: an expense of 1 €', r.rows[0].amount === -1 && r.rows[0].date === '2026-12-19' &&
  r.rows[0].time === '17:05', r.rows[0]);
ok('person as the note', r.rows[0].note === 'Filippo Di martino', r.rows[0].note);
ok('app name is the account', r.rows[0].accountUuid === 'app:paypal' && r.rows[0].card === 'PayPal', r.rows[0]);

r = Notify.parse(PAID);
ok('a text on two lines is one record', r.rows.length === 1, r);
ok('euro wins over USD, and the balance is not the amount', r.rows[0].amount === -1.06, r.rows[0].amount);
ok('foreign amount remembered', r.rows[0].origCurrency === 'USD' && r.rows[0].origAmount === 1.12, r.rows[0]);
ok('merchant after "presso", no emoji', r.rows[0].note === 'Paypal *pippodima99', r.rows[0].note);

r = Notify.parse([GOT1, GOT2].join('\n'));
ok('title and text swapped: still money in', r.rows.length === 2 && r.rows.every((x) => x.amount === 1), r.rows);
ok('same app, 40 s apart: two payments', r.rows[0].externalId !== r.rows[1].externalId && !r.merged, r);
ok('money from a person asks for a refund link', r.rows.every((x) => x.askRefund && x.note === 'Filippo Di martino'), r.rows);

r = Notify.parse([GOT1, GOT1].join('\n'));
ok('the same record written twice counts once', r.rows.length === 1 && r.merged === 1, r);

r = Notify.parse(REAL + '\n' + REAL.replace('17:05:16', '17:06:00'));
ok('ids are stable and different per second', r.rows[0].externalId === 'ntf-PAYPAL-2026-12-19-170516--100' &&
  r.rows[1].externalId === 'ntf-PAYPAL-2026-12-19-170600--100', r.rows.map((x) => x.externalId));

console.log('what is not a payment');
r = Notify.parse([
  line('PayPal', 'Filippo ti ha richiesto 5,00 € EUR', 'PayPal', '2026-12-19 18:00:00'),
  line('Revolut', 'Il tuo codice è 123456', 'Revolut', '2026-12-19 18:01:00'),
  line('PayPal', 'Hai trasferito 50,00 € sul tuo conto bancario', 'PayPal', '2026-12-19 18:02:00'),
  line('Revolut', 'Ricarica di 20,00 € completata', 'Revolut', '2026-12-19 18:03:00'),
  line('Revolut', 'Il tuo pagamento di 9,99 € è in sospeso', 'Revolut', '2026-12-19 18:04:00'),
  line('Banca', 'Saldo disponibile: 1.234,56 €', 'Banca', '2026-12-19 18:05:00')
].join('\n'));
ok('requests, codes, pending, balances: not payments', r.notPayment === 4 && !r.rows.length, r);
ok('transfers and top-ups counted apart', r.transfers === 2, r);

r = Notify.parse(line('Revolut', 'Hai pagato 1.234,50 € a Esselunga con Visa •• 1234', 'Esselunga', '2026-12-19 18:10:00'));
ok('Italian thousands, merchant before "con"', r.rows[0].amount === -1234.5 && r.rows[0].note === 'Esselunga', r.rows[0]);
r = Notify.parse(line('Wallet', '€12.50 with Revolut', 'Bar Roma', '2026-12-19 18:11:00'));
ok('a bare amount is spending, merchant from the title', r.rows[0].amount === -12.5 && r.rows[0].note === 'Bar Roma', r.rows[0]);
r = Notify.parse(line('Revolut', 'Hai ricevuto un rimborso di 8,00 € da Amazon', 'Revolut', '2026-12-19 18:12:00'));
ok('refund from a shop: money in', r.rows[0].amount === 8, r.rows[0]);
r = Notify.parse(line('Revolut', 'Hai pagato 1,12 $ a Steam', 'Steam', '2026-12-19 18:13:00'));
ok('only a foreign amount, nothing to pair with: skipped', !r.rows.length && r.foreign === 1, r);

console.log('one payment, several apps');
const REV = line('Revolut', 'Hai pagato 1,06 € a PayPal *pippodima99', 'PayPal *pippodima99', '2026-12-19 16:33:20');
r = Notify.parse(PAID + '\n' + REV);
ok('PayPal + Revolut naming PayPal: merged', r.rows.length === 1 && r.merged === 1 && !r.doubts.length, r);
ok('kept on the paying account (Revolut)', r.rows[0].accountUuid === 'app:revolut', r.rows[0]);
ok('merchant from PayPal', r.rows[0].note === 'Paypal *pippodima99', r.rows[0].note);
ok('both ids, the first one in the file as main', r.rows[0].externalId.startsWith('ntf-PAYPAL') &&
  r.rows[0].altIds[0].startsWith('ntf-REVOLUT'), r.rows[0]);
ok('earliest time', r.rows[0].time === '16:33', r.rows[0].time);

const REV_USD = line('Revolut', 'Hai pagato 1,12 $ a PayPal', 'PayPal', '2026-12-19 16:34:00');
r = Notify.parse(PAID + '\n' + REV_USD);
ok('Revolut only in USD matches PayPal\'s USD: merged, in euro', r.rows.length === 1 &&
  r.rows[0].amount === -1.06 && r.rows[0].accountUuid === 'app:revolut' && !r.foreign, r);

const COFFEE = line('Revolut', 'Hai pagato 1,00 € a Bar Centrale', 'Bar Centrale', '2026-12-19 17:08:00');
r = Notify.parse(REAL + '\n' + COFFEE);
ok('same amount, no app named: two rows and a doubt', r.rows.length === 2 && r.doubts.length === 1, r);
const key = Notify.pairKey(r.doubts[0].a, r.doubts[0].b);
let r2 = Notify.parse(REAL + '\n' + COFFEE, { [key]: { same: false } });
ok('"different" remembered: no doubt again', r2.rows.length === 2 && !r2.doubts.length, r2);
const revId = r.rows.find((x) => x.app === 'Revolut').externalId;
r2 = Notify.parse(REAL + '\n' + COFFEE, { [key]: { same: true, keep: revId } });
ok('"merge" remembered: one row on the account you kept', r2.rows.length === 1 && !r2.doubts.length &&
  r2.rows[0].accountUuid === 'app:revolut', r2);

const LATE = line('Revolut', 'Hai pagato 1,00 € a PayPal', 'PayPal', '2026-12-19 17:30:00');
r = Notify.parse(REAL + '\n' + LATE);
ok('more than 10 minutes apart: two payments, no question', r.rows.length === 2 && !r.doubts.length, r);

// ---- Into the app: the real applyBankSync ----
function extract(sig) {
  const start = src.indexOf(sig);
  if (start < 0) throw new Error('not found: ' + sig);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + sig);
}
const syncDB = () => {
  let n = 0;
  const DB = {
    state: { transactions: [], meta: {} },
    bulkPut: async (store, recs) => recs.forEach((rec) => {
      const t = rec.id ? rec : { ...rec, id: 't' + (++n) };
      const i = DB.state.transactions.findIndex((x) => x.id === t.id);
      if (i >= 0) DB.state.transactions[i] = t; else DB.state.transactions.push(t);
    }),
    setMeta: async (k, v) => { DB.state.meta[k] = v; },
    suggestCategory: () => ({ id: 'c1' })
  };
  const ctx = vm.createContext({ DB, ui: { stats: {} }, ensureCategory: async () => ({ id: 'uc' }),
    bumpChanges: async () => {}, openSheet: () => {}, render: () => {}, el: () => ({}) });
  vm.runInContext(extract('async function applyBankSync(') + '\nglobalThis.f = applyBankSync;', ctx);
  const map = { 'app:paypal': 'pp', 'app:revolut': 'rv' };
  const sync = (text, dec) => ctx.f({ transactions: Notify.parse(text, dec).rows }, map);
  return { DB, sync };
};

(async () => {
  console.log('into the app');
  let s = syncDB();
  await s.sync(PAID + '\n' + GOT1);
  const t = s.DB.state.transactions;
  ok('rows land on the app\'s account', t.length === 2 && t[0].accountId === 'pp', t);
  ok('foreign amount and refund question kept', t[0].origCurrency === 'USD' && t[1].askRefund === true, t);

  // PayPal first; Revolut's twin only shows up in a later import of the grown file
  s = syncDB();
  await s.sync(PAID);
  await s.sync(PAID + '\n' + REV);
  ok('the twin arriving later: still one row, moved to Revolut', s.DB.state.transactions.length === 1 &&
    s.DB.state.transactions[0].accountId === 'rv', s.DB.state.transactions);

  // …unless you had moved it yourself
  s = syncDB();
  await s.sync(PAID);
  Object.assign(s.DB.state.transactions[0], { accountId: 'cash', userEdited: true });
  await s.sync(PAID + '\n' + REV);
  ok('your own edit wins over the merge', s.DB.state.transactions.length === 1 &&
    s.DB.state.transactions[0].accountId === 'cash', s.DB.state.transactions);

  // A Review merge deletes one row and keeps its id; re-importing doesn't bring it back
  s = syncDB();
  await s.sync(REAL + '\n' + COFFEE);
  const [pp, rv] = s.DB.state.transactions;
  s.DB.state.transactions = [{ ...rv, altIds: [pp.externalId] }];
  const k = Notify.pairKey(pp.externalId, rv.externalId);
  await s.sync(REAL + '\n' + COFFEE, { [k]: { same: true, keep: rv.externalId } });
  ok('merged in Review: the removed row stays gone', s.DB.state.transactions.length === 1, s.DB.state.transactions);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
})();
