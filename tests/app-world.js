/* The whole app in one Node context, for tests that need more than one function.

     const { app, fakeIDB } = require('./app-world');
     const a = await app();                 // the real scripts, the real DB in memory
     const a = await app({ idb });          // …or on a fake disk that outlives the "launch"

   app()      loads every <script> of index.html, in order, as the browser does. Sheets are
              captured instead of drawn, so a test can read a select or press a button.
   fakeIDB()  a small IndexedDB. Pass the same one to two app() calls to play a relaunch.
              A transaction's writes reach the "disk" together when it completes, or not at
              all; failNext() makes the next ones fail the way a phone does.
   Node       the DOM element stand-in. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { ROOT, scripts, lang } = require('./app-source');

/* Just enough DOM for el(), append and select values */
class Node {
  constructor(tag) { this.tag = tag; this.kids = []; this.on = {}; this.style = {}; this.className = '';
    this.classList = { add() {}, remove() {}, toggle() {}, contains: () => false };
    if (tag === 'input') this.value = ''; }          // an empty field is '', not undefined
  // As in a browser, append(null) writes the word "null"
  append(...k) { this.kids.push(...k.map((x) => { if (x instanceof Node) return x;
    const n = new Node('#'); n.textContent = String(x); return n; })); }
  prepend(...k) { this.kids.unshift(...k); }
  appendChild(k) { this.kids.push(k); return k; }
  remove() {} focus() {} setAttribute(k, v) { this[k] = v; } getAttribute(k) { return this[k]; }
  addEventListener(t, f) { const was = this.on[t]; this.on[t] = was ? (...x) => { was(...x); return f(...x); } : f; }
  querySelector() { return new Node('x'); }
  set innerHTML(v) { this.kids = []; this.html = v; } get innerHTML() { return this.html || ''; }
  all(tag) { return this.kids.flatMap((k) => (k instanceof Node ? [...(k.tag === tag ? [k] : []), ...k.all(tag)] : [])); }
  get text() { return (this.textContent || '') + this.kids.map((k) => (k instanceof Node ? k.text : '')).join(' '); }
}

/* A clock a test can set. Without `now` it's the real one. */
function clock(iso) {
  let at = iso ? new Date(iso).getTime() : null;
  class Clock extends Date {
    constructor(...args) { if (args.length || at === null) super(...args); else super(at); }
    static now() { return at === null ? Date.now() : at; }
  }
  return { Clock, setNow(next) { at = new Date(next).getTime(); } };
}

/** One launch of the app. `idb`: a fakeIDB() to store on; without it the DB is in memory.
    `now`: an ISO time to fix the clock at, which setNow() can move. */
async function app({ idb, now } = {}) {
  const found = new Map();     // the same selector finds the same element, so a test can read it
  const document = { createElement: (t) => new Node(t), addEventListener() {}, body: new Node('body'), documentElement: new Node('html'),
    querySelector: (s) => { if (!found.has(s)) found.set(s, new Node('x')); return found.get(s); },
    querySelectorAll: () => [], createTextNode: (t) => { const n = new Node('#'); n.textContent = t; return n; } };
  const { Clock, setNow } = clock(now);
  const window = { matchMedia: () => ({ matches: false, addEventListener() {} }), addEventListener() {} };
  if (idb) window.indexedDB = idb;
  const ctx = vm.createContext({ ...lang, console: { ...console, warn() {} }, Intl, Date: Clock, Math, Number, String, Array, Object, JSON,
    Map, Set, Promise, setTimeout: () => 0, clearTimeout() {}, crypto: require('crypto').webcrypto, Node,
    TextEncoder, TextDecoder, btoa, atob, URLSearchParams,
    window, document, navigator: {}, location: { search: '' }, requestAnimationFrame() {}, indexedDB: idb });
  for (const s of scripts) new vm.Script(fs.readFileSync(path.join(ROOT, s), 'utf8'), { filename: s }).runInContext(ctx);
  const sheets = [];
  ctx.openSheet = (title, build) => {
    const body = new Node('div'), s = { title, body, open: true };
    const api = { body, close() { s.open = false; openSheets.delete(api); }, setTitle(t) { s.title = t; }, setFooter(n) { s.footer = n; } };
    s.api = api; openSheets.add(api);
    sheets.push(s); build(body, api); return api;
  };
  const openSheets = vm.runInContext('openSheets', ctx);
  ctx.render = () => ctx.refreshSheets(); ctx.show = () => {};       // the tabs aren't drawn, open sheets are
  ctx.toastUndo = undefined;
  const DB = vm.runInContext('DB', ctx);
  await DB.init();
  const press = async (sheet, label) => {
    const b = sheet.body.all('button').concat(sheet.footer ? [sheet.footer] : []).find((x) => x.text.trim().startsWith(label));
    if (!b) throw new Error('no button "' + label + '" in ' + sheet.title + ': ' + sheet.body.all('button').map((x) => x.text));
    await (b.on.click || b.onclick)();
  };
  const last = () => sheets[sheets.length - 1];
  return { ctx, DB, sheets, press, last, setNow, document, txs: () => DB.state.transactions,
    acct: (name) => DB.state.accounts.find((a) => a.name === name),
    /** Import a notification log, answering "Which account is this?" with the defaults (or `pick`). */
    async load(text, pick) {
      await ctx.handleNotifyText(text);
      if (last().title === 'Which account is this?' && last().open) {
        if (pick) pick(last().body.all('select'), last());
        await press(last(), 'Continue');
      }
      return last();
    } };
}

/* ---- A fake IndexedDB: just what db.js uses. getAll returns rows in key order,
   like the real one, which is why rule order after a reload follows the ids. ---- */
function fakeIDB() {
  const dbs = new Map();
  const fail = { abort: 0, lost: 0, request: 0 };
  let spare = 0;               // writes that still work before the failing ones
  const later = (fn) => setTimeout(fn, 0);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const error = (name, message) => Object.assign(new Error(message), { name });
  const storesOf = (name) => { if (!dbs.has(name)) dbs.set(name, new Map()); return dbs.get(name); };
  return {
    open(name) {
      const req = {};
      later(() => {
        const stores = storesOf(name);
        req.result = {
          objectStoreNames: { contains: (s) => stores.has(s) },
          createObjectStore: (s) => stores.set(s, new Map()),
          close() {},
          transaction(names, mode) {
            if (fail.lost > 0) { fail.lost--; throw error('InvalidStateError', 'The connection is closing'); }
            const tx = { error: null }, writes = [], scope = [].concat(names);
            tx.objectStore = (s) => {
              if (!scope.includes(s)) throw error('NotFoundError', s + ' is not in this transaction');
              return {
                getAll() {
                  const r = {};
                  later(() => {
                    r.result = [...stores.get(s).entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
                      .map(([, v]) => clone(v));
                    r.onsuccess();
                  });
                  return r;
                },
                put: (o) => { const row = clone(o); writes.push(() => stores.get(s).set(row.id, row)); },
                delete: (id) => writes.push(() => stores.get(s).delete(id)),
                clear: () => writes.push(() => stores.get(s).clear())
              };
            };
            tx.abort = () => { tx.aborted = true; };
            later(() => {
              if (mode === 'readwrite' && spare > 0) { spare--; writes.forEach((w) => w()); return tx.oncomplete && tx.oncomplete(); }
              if (mode === 'readwrite' && fail.request > 0) {
                fail.request--;          // tx.error is still empty when `error` fires, as in a browser
                return tx.onerror && tx.onerror({ target: { error: error('UnknownError', 'Connection to Indexed Database server lost') } });
              }
              const full = mode === 'readwrite' && fail.abort > 0;
              if (full) { fail.abort--; tx.error = error('QuotaExceededError', 'The disk is full'); }
              if (full || tx.aborted) return tx.onabort && tx.onabort();
              writes.forEach((w) => w());
              return tx.oncomplete && tx.oncomplete();
            });
            return tx;
          }
        };
        if (req.onupgradeneeded) req.onupgradeneeded();
        req.onsuccess();
      });
      return req;
    },
    /** Make the next `times` writes fail as on a phone:
        'abort' — the disk is full: found out at the end, so only `abort` fires;
        'lost'  — Safari dropped the connection while the app was in the background;
        'request' — the same, noticed only once the write has started.
        `after`: how many writes still go through first. */
    failNext(kind, times = 1, after = 0) { fail[kind] = times; spare = after; },
    /** Write rows straight to disk, as a months-old install would have them. */
    load(name, data) {
      const stores = storesOf(name);
      for (const [s, rows] of Object.entries(data)) {
        stores.set(s, new Map(rows.map((r) => [r.id, clone(r)])));
      }
    },
    dump(name) {
      const out = {};
      for (const [s, rows] of storesOf(name)) out[s] = [...rows.values()].map(clone);
      return out;
    }
  };
}

module.exports = { app, fakeIDB, Node };
