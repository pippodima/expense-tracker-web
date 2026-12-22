/* Renders the real budgetBlock (the top of Home) and budgetWhyText (the sentence
   behind "Why this amount"), so both are exercised, not just type-checked. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const src = require('./app-source').src;

const baseCtx = vm.createContext({ ...lang, console, Intl, Date, Math, Number, String, Array,
  Object, JSON, setTimeout, clearTimeout, isFinite, crypto: { randomUUID: () => 'x' },
  window: { matchMedia: () => ({ matches: false }) },
  document: { createElement: () => ({ style: {}, setAttribute() {}, appendChild() {},
    addEventListener() {}, classList: { add() {}, remove() {} } }),
    body: { appendChild() {} }, querySelector: () => null },
  navigator: {}, URL: {}, Blob: class {} });
vm.runInContext(fs.readFileSync(ROOT + '/js/util.js', 'utf8') + '\nglobalThis.U = U;', baseCtx);
const U = baseCtx.U;

function extract(name) {
  const start = src.indexOf('function ' + name + '(');
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
}
function node(tag) {
  const n = { tag, children: [], className: '', _text: '', style: {},
    setAttribute() {}, appendChild(c) { this.children.push(c); return c; },
    append(...cs) { cs.forEach((c) => c && this.children.push(c)); },
    addEventListener() {}, querySelector: () => null };
  Object.defineProperty(n, 'textContent',
    { get() { return this._text; }, set(v) { this._text = String(v); } });
  return n;
}
const el = (tag, attrs, children) => {
  const n = node(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
  }
  (children || []).forEach((c) => c && n.appendChild(c));
  return n;
};
const texts = (n, out = []) => {
  if (n._text) out.push(n._text);
  (n.children || []).forEach((c) => texts(c, out));
  return out;
};
const ctx = vm.createContext({ ...lang, console, Math, Number, String, Object, el,
  U: Object.assign({}, U, { todayISO: () => '2026-08-03' }),
  fmtEUR: U.fmtEUR, meter: () => el('div', { class: 'meter' }),
  openBudgetWhySheet: () => {},
  /* The block offers to exclude one-off spikes; that has its own tests, so the
     rows come back empty here. */
  budgetOutlierRows: () => [] });
vm.runInContext([extract('budgetWhyText'), extract('budgetBlock'),
  'globalThis.__b = budgetBlock; globalThis.__why = budgetWhyText;'].join('\n'), ctx);

let fails = 0;
const ok = (n, c, extra) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (extra ? ' — ' + extra : '')); }
};
// Intl puts a no-break space before €; plain spaces keep the patterns readable
const sp = (x) => (x == null ? x : x.replace(/\u00a0/g, ' '));
const show = (bs, opts) => sp(texts(ctx.__b(bs, opts)).join(' | '));

// August, day 3 of 31, 600 € budget, 50 € spent on the 2nd (the reported action)
const bs = { amount: 600, mode: 'daily', D: 31, d: 3, dailyBase: 600 / 31,
  spentMonth: 50, monthRemaining: 550, isCurrent: true,
  spentBefore: 50, spentToday: 0, committedAhead: 0,
  todayBudget: 550 / 29, todayRemaining: 550 / 29,
  tomorrowBudget: 550 / 28, daysLeftAfter: 28 };

console.log('the block on Home:');
const t = show(bs);
console.log('   ' + t);
ok('leads with what is left today', /^Left to spend today \| 18,97/.test(t), t);
ok('today: spent of allowance', /0,00 € spent of 18,97 €/.test(t), t);
ok('tomorrow, as plain text', /Tomorrow 19,64 €/.test(t), t);
ok('the month underneath', /This month \| 50,00 € of 600,00 €/.test(t), t);
ok('month left and days left', /550,00 € left · 29 days left/.test(t), t);
ok('the explanation is one tap away, not on the card', !/spent earlier/.test(t) && /Why this amount/.test(t), t);

const over = show(Object.assign({}, bs, { spentToday: 30, todayRemaining: 550 / 29 - 30 }));
ok('over today says so, without a minus', /^Over budget today \| 11,03 €/.test(over), over);

const last = show(Object.assign({}, bs, { d: 31, tomorrowBudget: null }));
ok('the last day has no tomorrow', /Last day of the month/.test(last), last);

const monthly = show({ amount: 600, mode: 'monthly', D: 31, spentMonth: 50, monthRemaining: 550,
  isCurrent: true, dailyBase: 600 / 31 });
console.log('   monthly cap: ' + monthly);
ok('a monthly cap leads with the month', /^Left this month \| 550,00 €/.test(monthly), monthly);
ok('…with no daily lines', !/today|Tomorrow/.test(monthly), monthly);
ok('…and days left', /29 days left/.test(monthly), monthly);

console.log('\nwhy this amount:');
const w1 = sp(ctx.__why(bs));
console.log('   ' + w1);
ok('explains the shift away from base', /below the 19,35 € base/.test(w1), w1);
ok('names the cause', /50,00 € spent earlier/.test(w1), w1);
ok('names the days it was spread over', /29 days left/.test(w1), w1);

const w2 = sp(ctx.__why(Object.assign({}, bs, { spentBefore: 0, committedAhead: 300,
  todayBudget: 300 / 29, todayRemaining: 300 / 29, tomorrowBudget: 300 / 28 })));
console.log('   ' + w2);
ok('explains reserved money', /300,00 € booked ahead/.test(w2), w2);

ok('quiet when today is exactly the base', ctx.__why(Object.assign({}, bs,
  { spentBefore: 600 / 31 * 2, todayBudget: 600 / 31, todayRemaining: 600 / 31 })) === null);
ok('nothing to explain for a monthly cap', ctx.__why({ mode: 'monthly', isCurrent: true }) === null);

console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
process.exit(fails ? 1 : 0);
