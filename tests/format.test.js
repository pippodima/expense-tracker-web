/* How amounts look: the thousands dot on every size of number, a real minus sign,
   and the parsers reading that minus back. Runs the real U formatters, CSV.parseAmount
   and Detect.parseAmountSmart. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');

const ctx = vm.createContext({ ...lang, console, Intl, Date, Math, Number, String, Array, Object, JSON,
  isFinite, RegExp, Map, Set, crypto: {}, window: { matchMedia: () => ({ matches: false }) },
  document: {}, navigator: {} });
vm.runInContext(['js/util.js', 'js/csv.js', 'js/detect.js']
  .map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n') +
  '\nglobalThis.U = U; globalThis.CSV = CSV; globalThis.Detect = Detect;', ctx);
const { U, CSV, Detect } = ctx;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  \x1b[32m✓\x1b[0m ' + label);
  else { fails++; console.log('  \x1b[31m✗\x1b[0m ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const sp = (s) => s.replace(/ /g, ' ');

console.log('grouping');
ok('4 digits get the dot too', sp(U.fmtEUR(2278.69)) === '2.278,69 €', U.fmtEUR(2278.69));
ok('5 digits as before', sp(U.fmtEUR(14055.16)) === '14.055,16 €', U.fmtEUR(14055.16));
ok('3 digits untouched', sp(U.fmtEUR(650.42)) === '650,42 €');
ok('whole numbers (year table, chart axes)', U.fmtNum(3192) === '3.192', U.fmtNum(3192));
ok('short form drops cents from 1.000', sp(U.fmtEURShort(1234.5)) === '1.235 €', U.fmtEURShort(1234.5));

console.log('minus sign');
ok('a real minus, not a hyphen', sp(U.fmtEUR(-6588)) === '−6.588,00 €', U.fmtEUR(-6588));
ok('in whole numbers too', U.fmtNum(-6588) === '−6.588', U.fmtNum(-6588));
ok('and the short form', sp(U.fmtEURShort(-2500)) === '−2.500 €', U.fmtEURShort(-2500));
ok('and other currencies', U.fmtCur(-12, 'USD').startsWith('−'), U.fmtCur(-12, 'USD'));
ok('no hyphen anywhere', !/-/.test(U.fmtEUR(-1) + U.fmtNum(-1) + U.fmtEURShort(-5000)));
ok('zero and missing are 0,00 €', sp(U.fmtEUR(0)) === '0,00 €' && sp(U.fmtEUR(undefined)) === '0,00 €');

console.log('reading it back');
ok('CSV.parseAmount reads the app\'s own minus', CSV.parseAmount('−6.588,00 €') === -6588,
  CSV.parseAmount('−6.588,00 €'));
ok('…and its own grouping', CSV.parseAmount('2.278,69') === 2278.69, CSV.parseAmount('2.278,69'));
ok('parseAmountSmart reads it too', Detect.parseAmountSmart('−12,50', { decimal: ',' }) === -12.5,
  Detect.parseAmountSmart('−12,50', { decimal: ',' }));

console.log('dates in the language on screen, amounts always the Italian way');
const { I18N } = ctx;
for (const [code, month, dayName] of [['en', 'December 2026', 'Tuesday'], ['it', 'Dicembre 2026', 'martedì']]) {
  I18N.use(code);
  ok(code + ': the month', U.monthLabel(2026, 11) === month, U.monthLabel(2026, 11));
  ok(code + ': the day', U.fmtDate('2026-12-15', { weekday: 'long' }) === dayName, U.fmtDate('2026-12-15', { weekday: 'long' }));
  ok(code + ': the day comes before the month', /^15\/12\/2026$/.test(U.fmtDate('2026-12-15', { day: '2-digit', month: '2-digit', year: 'numeric' })),
    U.fmtDate('2026-12-15', { day: '2-digit', month: '2-digit', year: 'numeric' }));
  ok(code + ': 1.234,56 €', sp(U.fmtEUR(1234.56)) === '1.234,56 €' && U.fmtNum(3192) === '3.192', U.fmtEUR(1234.56));
}
I18N.use('en');
const left = require('./app-source').scripts.filter((f) => !/i18n-it/.test(f))
  .flatMap((f) => (fs.readFileSync(path.join(ROOT, f), 'utf8').match(/toLocale\w*\([^)]*'it-IT'/g) || []).map((x) => f + ' ' + x));
ok('no date is left in Italian for everyone', !left.length, left);

(async () => {
  const { app, Node } = require('./app-world');
  const a = await app({ now: '2026-12-15T12:00:00' });
  for (const [code, days] of [['en', 'M T W T F S S'], ['it', 'L M M G V S D']]) {
    require('vm').runInContext('I18N', a.ctx).use(code);
    const root = new Node('div');
    a.ctx.statsCalendar(root);
    const got = root.all('div').find((d) => d.className === 'cal-grid cal-dow').text.trim();
    ok(code + ': the calendar’s week', got === days, got);
  }
  console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
