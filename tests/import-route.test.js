/* One "Import a file" button: what each kind of file is recognised as, from its
   contents alone. Runs the real importKind / looksLikeWalletLog / isExcelFile. */
const vm = require('vm');
const { lang } = require('./app-source');
const src = require('./app-source').src;

function extract(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('not found: ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + name);
}
/** A top-level `const name = …;` statement, as written. */
function extractConst(name) {
  const m = new RegExp('const ' + name + ' = [\\s\\S]*?;\\n').exec(src);
  if (!m) throw new Error('not found: ' + name);
  return m[0];
}

const fs = require('fs');
const path = require('path');
const ctx = vm.createContext({ ...lang, JSON, String, Uint8Array, ArrayBuffer });
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'notify.js'), 'utf8') +
  '\nglobalThis.Notify = Notify;', ctx);
vm.runInContext([
  "const ENC_MAGIC = 'expense-tracker-encrypted';",
  extractConst('OPEN_BRACE'), extractConst('looksLikeWalletLog'),
  extract('isExcelFile'), extract('importKind'),
  'globalThis.kind = importKind;'
].join('\n'), ctx);

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  \x1b[32m✓\x1b[0m ' + label);
  else { fails++; console.log('  \x1b[31m✗\x1b[0m ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const bytesOf = (arr) => new Uint8Array(arr).buffer;
const textBytes = (s) => bytesOf([...Buffer.from(s)]);
const k = (text, name, bytes) => ctx.kind(text, name, bytes || textBytes(text));

console.log('what a file is');
ok('an .xlsx, by its zip header', k('', 'Budget.xlsx', bytesOf([0x50, 0x4b, 0x03, 0x04, 0])) === 'excel');
ok('an .xlsx renamed, still by its header', k('', 'export.dat', bytesOf([0x50, 0x4b, 0x03, 0x04])) === 'excel');
ok('an old .xls, so it can say why it can\'t be read', k('', 'old.xls', bytesOf([0xd0, 0xcf, 0x11, 0xe0])) === 'excel');

const backup = JSON.stringify({ app: 'expense-tracker', version: 3, transactions: [], accounts: [] });
ok('an app backup', k(backup, 'expense-tracker-backup.json') === 'backup');
ok('an encrypted backup', k(JSON.stringify({ app: 'expense-tracker-encrypted', iv: 'x' }), 'b.json') === 'backup');
ok('a bank-sync statement', k(JSON.stringify({ kind: 'bank-sync', transactions: [] }), 'sync.json') === 'bank-sync');
ok('any other JSON goes to the mapper', k('[{"date":"2026-01-02","amount":-5}]', 'app.json') === 'json');
ok('broken JSON says so', k('{"date": ', 'x.json') === 'bad-json');

const wallet = 'Titolo: buddy\nSottotitolo: The Book Pub. Firenze, Toscana\nCorpo: 5,00 €\nData: 3 ott 2026, 01:30\n';
ok('a Wallet notification log', k(wallet, 'Notifiche.txt') === 'wallet');
ok('…in English too', k('Title: Card\nBody: €8.99\nDate: 3 Oct 2026, 10:00', 'n.txt') === 'wallet');
ok('a MacroDroid notification log', k('PayPal ~  ~ Hai inviato 1,00 € EUR a Filippo ~  ~ PayPal ~  ~ ' +
  '2026-12-19 17:05:16', 'Wallet_log.txt') === 'notify');
ok('…even after old " - " lines', k(' - da Filippo -  - Hai ricevuto 1,00 € EUR -  - 2026-12-19 16:39:35\n' +
  'PayPal ~  ~ Hai inviato 1,00 € EUR a Filippo ~  ~ PayPal ~  ~ 2026-12-19 17:05:16', 'log.txt') === 'notify');

const csv = 'Data;Descrizione;Importo\n02/01/2026;Esselunga;-42,30\n';
ok('a bank CSV', k(csv, 'movimenti.csv') === 'csv');
ok('a yearly sheet as CSV is a CSV (the grid check comes after)', k(';gen;feb\nAffitto;650;650', 'b.csv') === 'csv');
ok('a CSV with a "Data" column is not a Wallet log', k('Data: report\nfoo,bar\n1,2', 'r.csv') === 'csv');

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
