/* MacroDroid notification log: the real Notify.parse from js/notify.js on the shapes the
   phone writes, and the real applyBankSync deciding what lands in the app. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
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
  'PayPal2026-12-19 16:25:29 - Hai inviato 1,00 € EUR a Marco De santis -  - PayPal -  - 2026-12-19 16:29:36',
  ' - Hai pagato 1,06 € (1,12 USD) presso Paypal *marcods99 💳',
  'Saldo EUR: 153,63 € -  - Paypal *marcods99 -  - 2026-12-19 16:33:13',
  ' - da Marco De santis -  - Hai ricevuto 1,00 € EUR -  - 2026-12-19 16:39:35'
].join('\n');
const REAL = 'PayPal ~  ~ Hai inviato 1,00 € EUR a Marco De santis ~  ~ PayPal ~  ~ 2026-12-19 17:05:16';
const PAID = 'PayPal ~  ~ Hai pagato 1,06 € (1,12 USD) presso Paypal *marcods99 💳\n' +
  'Saldo EUR: 153,63 € ~  ~ Paypal *marcods99 ~  ~ 2026-12-19 16:33:13';
const GOT1 = line('PayPal', 'da Marco De santis', 'Hai ricevuto 1,00 € EUR', '2026-12-19 16:39:35');
const GOT2 = line('PayPal', 'da Marco De santis', 'Hai ricevuto 1,00 € EUR', '2026-12-19 16:40:18');

console.log('reading the file');
ok('recognised as a notification log', Notify.looksLikeLog(OLD + '\n' + REAL));
ok('a Wallet iOS log is not', !Notify.looksLikeLog('Titolo: buddy\nCorpo: 5,00 €\nData: 3 ott 2026, 01:30'));
let r = Notify.parse(OLD + '\n' + REAL);
ok('old " - " lines skipped without a word', r.rows.length === 1 && !r.notPayment && !('old' in r), r);
ok('sent money: an expense of 1 €', r.rows[0].amount === -1 && r.rows[0].date === '2026-12-19' &&
  r.rows[0].time === '17:05', r.rows[0]);
ok('person as the note', r.rows[0].note === 'Marco De santis', r.rows[0].note);
ok('app name is the account', r.rows[0].accountUuid === 'app:paypal' && r.rows[0].card === 'PayPal', r.rows[0]);

r = Notify.parse(PAID);
ok('a text on two lines is one record', r.rows.length === 1, r);
ok('euro wins over USD, and the balance is not the amount', r.rows[0].amount === -1.06, r.rows[0].amount);
ok('foreign amount remembered', r.rows[0].origCurrency === 'USD' && r.rows[0].origAmount === 1.12, r.rows[0]);
ok('merchant after "presso", no emoji', r.rows[0].note === 'Paypal *marcods99', r.rows[0].note);

r = Notify.parse([GOT1, GOT2].join('\n'));
ok('title and text swapped: still money in', r.rows.length === 2 && r.rows.every((x) => x.amount === 1), r.rows);
ok('same app, 40 s apart: two payments', r.rows[0].externalId !== r.rows[1].externalId && !r.merged, r);
ok('money from a person asks for a refund link', r.rows.every((x) => x.askRefund && x.note === 'Marco De santis'), r.rows);

r = Notify.parse([GOT1, GOT1].join('\n'));
ok('the same record written twice counts once', r.rows.length === 1 && r.merged === 1, r);

r = Notify.parse(REAL + '\n' + REAL.replace('17:05:16', '17:06:00'));
ok('ids are stable and different per second', r.rows[0].externalId === 'ntf-PAYPAL-2026-12-19-170516--100' &&
  r.rows[1].externalId === 'ntf-PAYPAL-2026-12-19-170600--100', r.rows.map((x) => x.externalId));

console.log('what is not a payment');
r = Notify.parse([
  line('PayPal', 'Marco ti ha richiesto 5,00 € EUR', 'PayPal', '2026-12-19 18:00:00'),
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
const REV = line('Revolut', 'Hai pagato 1,06 € a PayPal *marcods99', 'PayPal *marcods99', '2026-12-19 16:33:20');
r = Notify.parse(PAID + '\n' + REV);
ok('PayPal + Revolut naming PayPal: merged', r.rows.length === 1 && r.merged === 1 && !r.doubts.length, r);
ok('kept on the paying account (Revolut)', r.rows[0].accountUuid === 'app:revolut', r.rows[0]);
ok('merchant from PayPal', r.rows[0].note === 'Paypal *marcods99', r.rows[0].note);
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

console.log('Google Wallet is a channel, not an account');
const wal = (text, title, when) => ['Google Wallet', 'Visualizza il tuo acquisto', text, '', title, '', when].join(' ~ ');
const SPENT = 'Revolut ~  ~ 🍽️ Hai speso 21,20 €\nSaldo di EUR: 87,03 € ~  ~ Wiener Haus ~  ~ 2026-12-20 19:10:56';
const W = (when) => wal('21,20 € con Revolut', 'WIENER HAUS CALENZANO', when);
r = Notify.parse(SPENT + '\n' + W('2026-12-20 19:10:58'));
ok('Wallet + Revolut: one payment, on Revolut, with Revolut\'s name for the place', r.rows.length === 1 &&
  r.rows[0].amount === -21.2 && r.rows[0].accountUuid === 'app:revolut' && r.rows[0].note === 'Wiener Haus', r.rows);
r = Notify.parse(W('2026-12-20 19:10:58'), {}, { accounts: { 'app:revolut': 'rv' } });
ok('Wallet alone: still on the card that paid', r.rows[0].accountUuid === 'app:revolut' &&
  r.rows[0].note === 'WIENER HAUS CALENZANO', r.rows);
r = Notify.parse(W('2026-12-20 19:10:58'));
ok('a card no app is known for is its own source', r.rows[0].accountUuid === 'card:revolut' && r.rows[0].card === 'Revolut', r.rows);
r = Notify.parse(wal('5,00 €', 'BAR', '2026-12-20 19:10:58'));
ok('no card named: a source that has to be asked about, never "app:google wallet"', r.rows[0].accountUuid === 'card:google wallet', r.rows);
r = Notify.parse(SPENT + '\n' + W('2026-12-20 19:40:00'));
ok('Wallet half an hour late: the same payment', r.rows.length === 1 && r.rows[0].time === '19:10', r.rows);
r = Notify.parse(SPENT + '\n' + W('2026-12-22 19:00:00'));
ok('…and just under 48 hours', r.rows.length === 1 && r.rows[0].date === '2026-12-20', r.rows);
r = Notify.parse(SPENT + '\n' + W('2026-12-22 20:00:00'));
ok('past 48 hours: two rows, and Review asks', r.rows.length === 2 && r.doubts.length === 1 && !r.doubts[0].card, r);
ok('both are "Revolut", as the app writes it', r.rows.every((x) => x.card === 'Revolut'), r.rows.map((x) => x.card));
const lateKey = Notify.pairKey(r.doubts[0].a, r.doubts[0].b);
ok('"two payments": not asked again', !Notify.parse(SPENT + '\n' + W('2026-12-22 20:00:00'), { [lateKey]: { same: false } }).doubts.length);
ok('past a week: two payments, no question', !Notify.parse(SPENT + '\n' + W('2026-12-28 20:00:00')).doubts.length);
r = Notify.parse([SPENT, W('2026-12-20 19:10:58'), SPENT.replace('2026-12-20', '2026-12-21'), W('2026-12-21 19:10:58')].join('\n'));
ok('the same dinner two nights running: two payments', r.rows.length === 2 && r.merged === 2 &&
  r.rows[0].date === '2026-12-20' && r.rows[1].date === '2026-12-21', r.rows);
r = Notify.parse(line('PayPal', 'Hai inviato 21,20 € EUR a Marco', 'PayPal', '2026-12-20 19:12:00') + '\n' + W('2026-12-20 19:10:58'),
  {}, { accounts: { 'app:revolut': 'rv' } });
ok('a card known to be Revolut\'s is never paired with PayPal', r.rows.length === 2 && !r.doubts.length, r);

const INTESA = ['Intesa Sanpaolo Mobile', '💸 Hai pagato 0,99 € con la carta *1234 il 20.12 alle ore 09:41 da Negozio Prime Vi.',
  '💸 Hai pagato 0,99 € con la carta *1234 il 20.12 alle ore 09:41 da Negozio Prime Vi.', '', 'Negozio Prime Vi', '', '2026-12-20 09:41:49'].join(' ~ ');
const WI = wal('0,99 € con Visa •••• 1234', 'NEGOZIO PRIME VI', '2026-12-20 09:41:55');
r = Notify.parse(INTESA + '\n' + WI);
ok('a card named differently from its app: a question that says whose it might be', r.rows.length === 2 && r.doubts.length === 1 &&
  r.doubts[0].card === 'card:visa 1234' && r.hints['card:visa 1234'] === 'app:intesa sanpaolo mobile', r);
r = Notify.parse(INTESA + '\n' + WI, {}, { links: { 'card:visa 1234': 'app:intesa sanpaolo mobile' } });
ok('once told, it merges on its own', r.rows.length === 1 && r.rows[0].accountUuid === 'app:intesa sanpaolo mobile' &&
  r.rows[0].note === 'Negozio Prime Vi', r.rows);
const shared = { 'app:revolut': 'a', 'app:intesa sanpaolo mobile': 'a' };
r = Notify.parse([SPENT, INTESA.replace(/0,99/g, '21,20').replace('09:41:49', '19:20:49')].join('\n'), {}, { accounts: shared });
ok('two cards grouped in one account: two bank apps are still two payments', r.rows.length === 2, r.rows);

console.log('readings that used to go wrong');
r = Notify.parse('Revolut ~  ~ Ha aggiunto una spesa di 50 € al tuo gruppo 💰 ~  ~ Amici🎈 ~  ~ 2026-12-19 18:20:46');
ok('someone\'s expense in a shared group is not yours', !r.rows.length && r.notPayment === 1, r);
const SOON = line('Revolut', 'Farera ha inviato il tuo rimborso di 138,46 €. Dovresti riceverlo entro 5 giorni', 'Stai per ricevere un rimborso', '2026-12-20 08:05:26');
r = Notify.parse(SOON);
ok('an announced refund: money in, from the shop, to link', r.rows[0].amount === 138.46 && r.rows[0].note === 'Farera' && r.rows[0].askRefund, r.rows);
const LANDED = line('Revolut', 'Hai ricevuto un rimborso di 138,46 € da Farera', 'Farera', '2026-12-23 10:00:00');
r = Notify.parse(SOON + '\n' + LANDED);
ok('…and when it lands it\'s the same one', r.rows.length === 1 && r.merged === 1, r.rows);
ok('two refunds that both landed are two', Notify.parse(LANDED + '\n' + LANDED.replace('10:00:00', '10:05:00')).rows.length === 2);
r = Notify.parse(line('Revolut', 'Marco ti ha inviato 5,00 €', 'Revolut', '2026-12-20 10:00:00'));
ok('"ti ha inviato" is money in, not spending', r.rows[0].amount === 5 && r.rows[0].note === 'Marco' && r.rows[0].askRefund, r.rows);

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
    setNote: async (k, v) => { DB.state.meta[k] = v; },
    suggestCategory: () => ({ id: 'c1' })
  };
  const ctx = vm.createContext({ ...lang, DB, U: { uid: () => 't' + (++n) }, ui: { stats: {} }, ensureUncategorized: async () => ({ id: 'uc' }),
    bumpChanges: async () => {}, openSheet: () => {}, render: () => {}, el: () => ({}) });
  vm.runInContext(fs.readFileSync(ROOT + '/js/app/data/import-memory.js', 'utf8') + '\n' + extract('async function applyBankSync(') + '\nglobalThis.f = applyBankSync;', ctx);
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
