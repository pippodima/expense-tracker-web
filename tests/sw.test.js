/* Updates. The service worker asks the network first, so a new version always arrives, but
   doesn't keep you waiting on a slow one; and the page reloads into the new version only
   when that takes nothing away from you.
   Runs the real sw.js with a fake network, cache and clock, then the real app's side. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { ROOT } = require('./app-source');
const { app } = require('./app-world');

let fails = 0;
const ok = (n, c, got) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const HOST = 'https://example.test/app/';

/** The worker, installed on a phone that already has `files` ({ path: text }) in its cache. */
function worker(files = {}) {
  const on = {}, stores = new Map(), asked = [];
  let time = 0, timers = [];
  const abs = (r) => new URL(typeof r === 'string' ? r : r.url, HOST).href;
  const response = (text, status = 200) => ({ ok: status < 400, status, text, clone() { return { ...this }; } });
  const cache = (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const s = stores.get(name);
    const match = async (r, o) => s.get(abs(r)) || (o && o.ignoreSearch
      ? s.get(abs(r).split('?')[0]) : undefined);
    return { match, put: async (r, res) => { s.set(abs(r), res); },
      addAll: async (list) => { for (const r of list) s.set(abs(r), await ctx.fetch(r)); } };
  };
  const ctx = vm.createContext({ URL, Promise, Math, console,
    Date: { now: () => time },
    setTimeout: (fn, ms, ...a) => { timers.push({ at: time + (ms || 0), fn: () => fn(...a) }); return timers.length; }, clearTimeout() {},
    location: { origin: new URL(HOST).origin },
    Request: class { constructor(url, o) { this.url = abs(url); Object.assign(this, { method: 'GET', mode: 'cors' }, o); } },
    Response: { error: () => ({ ok: false, status: 0, text: 'error' }) },
    caches: { open: async (n) => cache(n), keys: async () => [...stores.keys()], delete: async (n) => stores.delete(n),
      match: async (r, o) => { for (const n of stores.keys()) { const hit = await cache(n).match(r, o); if (hit) return hit; } } },
    fetch: (r, o) => new Promise((yes, no) => asked.push({ url: abs(r), cache: (o || r).cache,
      arrive: (text, status) => yes(response(text, status)), fail: () => no(new TypeError('no network')) })),
    self: { addEventListener: (t, f) => { on[t] = f; }, skipWaiting: async () => {}, clients: { claim: async () => {} } } });
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8') + '\nglobalThis.its = { CACHE, ASSETS };', ctx);
  for (const [p, text] of Object.entries(files)) cache(ctx.its.CACHE).put(p, response(text));
  return { on, asked, stores, its: ctx.its,
    async pass(ms) { time += ms; const due = timers.filter((t) => t.at <= time); timers = timers.filter((t) => t.at > time); due.forEach((t) => t.fn()); await settle(); },
    /** Ask for a file, as the page does. `text`: what the page has got so far. */
    async get(p, mode = 'no-cors') {
      const got = { text: null, waits: [] };
      on.fetch({ request: new ctx.Request(p, { mode }), waitUntil: (w) => got.waits.push(w),
        respondWith: (r) => { Promise.resolve(r).then((res) => { got.text = res.text; }); } });
      await settle();
      return got;
    },
    saved: async (p) => { const hit = await cache(ctx.its.CACHE).match(p); return hit && hit.text; } };
}

(async () => {
  console.log('installing a version');
  let w = worker();
  let installed = false;
  w.on.install({ waitUntil: (p) => p.then(() => { installed = true; }) });
  while (!installed) { await settle(); w.asked.forEach((a) => a.arrive('new')); }
  ok('takes every file', w.asked.length === w.its.ASSETS.length, w.asked.length);
  ok('from the network, not from an old copy the browser kept', w.asked.every((a) => a.cache === 'reload'), w.asked.find((a) => a.cache !== 'reload'));

  console.log('opening the app');
  w = worker({ 'js/db.js': 'old' });
  let got = await w.get('js/db.js');
  w.asked[0].arrive('new'); await settle();
  ok('a good network: the new file', got.text === 'new', got.text);
  ok('kept for the next time', await w.saved('js/db.js') === 'new');
  ok('asked past the browser’s own cache', w.asked[0].cache === 'reload');

  w = worker({ 'js/db.js': 'old', 'js/csv.js': 'old' });
  got = await w.get('js/db.js');
  await w.pass(2900);
  ok('a slow one: it has three seconds', got.text === null, got.text);
  await w.pass(200);
  ok('then the copy on the phone', got.text === 'old', got.text);
  const next = await w.get('js/csv.js'); await w.pass(0);
  ok('the files after it don’t wait again', next.text === 'old', next.text);
  let kept = false; Promise.all(got.waits).then(() => { kept = true; });
  await settle();
  ok('the worker stays up for the late answer', !kept && got.waits.length > 0);
  w.asked[0].arrive('new'); await settle();
  ok('which is kept for the next time', kept && await w.saved('js/db.js') === 'new', await w.saved('js/db.js'));
  await w.pass(60000);
  got = await w.get('js/db.js'); w.asked[2].arrive('newer'); await settle();
  ok('a minute later the network has its three seconds again', got.text === 'newer', got.text);

  w = worker();
  got = await w.get('js/db.js'); await w.pass(9000);
  ok('nothing on the phone: it waits', got.text === null, got.text);
  w.asked[0].arrive('new'); await settle();
  ok('as long as it takes', got.text === 'new', got.text);

  w = worker({ 'index.html': 'page', './': 'page', 'js/db.js': 'old' });
  got = await w.get('js/db.js'); w.asked[0].fail(); await settle();
  ok('no network: the copy, at once', got.text === 'old', got.text);
  got = await w.get('./?action=add', 'navigate'); w.asked[1].fail(); await settle();
  ok('also for the shortcut that opens a new expense', got.text === 'page', got.text);
  got = await w.get('some/page', 'navigate'); w.asked[2].fail(); await settle();
  ok('and for any page of the app', got.text === 'page', got.text);
  got = await w.get('icons/none.png'); w.asked[3].fail(); await settle();
  ok('nothing anywhere: an error, not a page', got.text === 'error', got.text);
  got = await w.get('js/db.js'); w.asked[4].arrive('Not found', 404); await settle();
  ok('an error page isn’t kept', await w.saved('js/db.js') === 'old', await w.saved('js/db.js'));

  ok('and isn’t shown either: the site is down, the app opens', got.text === 'old', got.text);
  got = await w.get('js/none.js'); w.asked[5].arrive('Not found', 404); await settle();
  ok('unless there’s nothing else', got.text === 'Not found', got.text);

  console.log('moving to a new version');
  /** An app whose worker can be replaced. `first`: nothing had been installed before. */
  const running = async (first) => {
    const a = await app({ now: '2026-12-15T12:00:00' });
    const seen = [], timers = [];
    a.reloads = 0;
    a.ctx.setTimeout = (fn) => { timers.push(fn); return timers.length; };
    Object.assign(a.ctx.location, { protocol: 'https:', hostname: 'example.test', reload: () => { a.reloads++; } });
    a.ctx.navigator.serviceWorker = { controller: first ? null : {}, register: async () => ({ update: async () => {} }),
      addEventListener: (t, f) => { if (t === 'controllerchange') seen.push(f); } };
    a.ctx.watchForUpdates();
    await settle();
    let at = Date.parse('2026-12-15T12:00:10');
    a.replaced = () => { a.setNow(at); seen.forEach((f) => f()); };
    a.second = async (n = 1) => { for (; n > 0; n--) { a.setNow(at += 1000); timers.splice(0).forEach((f) => f()); await settle(); } };
    a.document.activeElement = a.document.body;
    a.document.body.contains = () => true;
    a.shown = null;
    const find = a.document.querySelector;
    a.document.querySelector = (s) => (s === '#toast-action' ? a.shown : find(s));
    return a;
  };
  let a = await running(true);
  a.replaced(); await a.second(3);
  ok('the first installation doesn’t reload', a.reloads === 0, a.reloads);
  a.replaced(); await a.second(3);
  ok('an update after it does', a.reloads === 1, a.reloads);
  a = await running();
  a.replaced(); await a.second(5); a.replaced(); await a.second(5);
  ok('nothing going on: it reloads, once', a.reloads === 1, a.reloads);

  a = await running();
  a.ctx.openTxSheet(null);
  a.replaced(); await a.second(30);
  ok('a sheet is open: it waits', a.reloads === 0, a.reloads);
  a.last().api.close(); await a.second(3);
  ok('until you close it', a.reloads === 1, a.reloads);

  a = await running();
  a.shown = {};
  a.replaced(); await a.second(4);
  ok('Undo is on screen: it waits', a.reloads === 0, a.reloads);
  a.shown = null; await a.second(3);
  ok('until it’s gone', a.reloads === 1, a.reloads);

  a = await running();
  a.document.activeElement = { tagName: 'INPUT', type: 'text' };
  a.replaced(); await a.second(4);
  ok('you’re typing on the page itself: it waits', a.reloads === 0, a.reloads);
  a.document.activeElement = a.document.body; await a.second(3);
  ok('until you’re done', a.reloads === 1, a.reloads);

  a = await running();
  a.replaced = ((go) => () => go())(a.replaced);
  await a.second(1);
  for (let i = 0; i < 4; i++) { await a.DB.setMeta('x', i); if (!i) a.replaced(); await a.second(1); }
  ok('an import is writing: it waits for the last row', a.reloads === 0, a.reloads);
  await a.second(4);
  ok('and then goes', a.reloads === 1, a.reloads);

  a = await running();
  let asked = 0;
  a.ctx.navigator.serviceWorker.register = async () => { asked++; return { update: async () => {} }; };
  a.ctx.console.error = () => {};
  a.ctx.start = async () => { throw new Error('half a new version'); };
  await a.ctx.boot();
  ok('an app that can’t start still gets the version that fixes it', asked === 1, asked);

  if (fails) { console.log('\n' + fails + ' failing'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
