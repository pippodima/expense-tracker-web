/* Storage layer: IndexedDB with a transparent in-memory fallback.
   All data is loaded into DB.state at startup; writes go through put/del.

   Disk first, then DB.state: what the app shows is what is saved. A write that fails
   changes nothing, calls DB.onFail and rejects, so the caller stops there too.
   Settings differ in one point: see setMeta. */
'use strict';

const DB = (() => {
  const NAME = 'expense-tracker';
  const VERSION = 2;
  const STORES = ['transactions', 'accounts', 'categories', 'rules', 'presets', 'meta',
    'snapshots'];
  // Loaded into DB.state at startup; 'snapshots' stays on disk (read on demand).
  const LISTS = ['transactions', 'accounts', 'categories', 'rules', 'presets'];
  const STATE_STORES = [...LISTS, 'meta'];

  let idb = null;            // IDBDatabase, or null when using the memory fallback
  let memory = null;         // Map<store, Map<id, obj>> fallback
  let onWrite = null;        // optional callback fired after any mutation
  let onFail = null;         // optional callback fired when a mutation could not be saved

  const state = {
    transactions: [],
    accounts: [],
    categories: [],
    rules: [],
    presets: [],
    meta: {}                 // key -> value (lastBackup, ...)
  };

  function openIDB() {
    return new Promise((resolve, reject) => {
      if (!('indexedDB' in window)) return reject(new Error('no indexedDB'));
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        for (const s of STORES) {
          if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        const db = req.result;
        // Another tab is upgrading: let go, and the next write reopens
        db.onversionchange = () => db.close();
        resolve(db);
      };
      req.onerror = () => reject(req.error || new Error('idb open failed'));
      req.onblocked = () => reject(new Error('idb blocked'));
    });
  }

  /* Safari can drop the connection while the app is in the background. The first use
     after that throws, and opening the database again is usually enough. */
  const connectionLost = (e) => !!e && (e.name === 'InvalidStateError' || e.name === 'UnknownError');

  /** Run `fn`; if the connection turns out to be gone, reopen it and run `fn` once more. */
  async function connected(fn) {
    try {
      return await fn();
    } catch (e) {
      if (!idb || !connectionLost(e)) throw e;
      try { idb = await openIDB(); } catch { throw e; }
      return fn();
    }
  }

  const idbGetAll = (store) => connected(() => new Promise((resolve, reject) => {
    const tx = idb.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  }));

  /** Write to one or more stores in a single transaction: all of it is saved, or none.
      `fn` gets store(name), with put, delete and clear. It may run twice (see connected). */
  async function write(stores, fn) {
    if (!idb) {
      return fn((name) => {
        const rows = memory.get(name);
        return { put: (o) => rows.set(o.id, o), delete: (id) => rows.delete(id), clear: () => rows.clear() };
      });
    }
    return connected(() => new Promise((resolve, reject) => {
      const tx = idb.transaction(stores, 'readwrite');
      tx.oncomplete = () => resolve();
      // tx.error is still empty when a request's error gets here: the reason is on the request
      tx.onerror = (e) => reject((e.target && e.target.error) || new Error('write failed'));
      tx.onabort = () => reject(tx.error || new Error('write failed'));  // a full disk, at the end
      try {
        fn((name) => tx.objectStore(name));
      } catch (e) {
        reject(e);
        tx.abort();                      // or the rows before the bad one would stay
      }
    }));
  }

  /** write() for the user's data: a failure is also reported, through onFail. */
  async function save(stores, fn) {
    try {
      await write(stores, fn);
    } catch (e) {
      if (onFail) { try { onFail(e); } catch { /* the error below is the one that counts */ } }
      throw e;
    }
  }

  /* ---- Public API ---- */

  async function init() {
    try {
      idb = await openIDB();
    } catch (e) {
      console.warn('IndexedDB unavailable, falling back to in-memory storage:', e);
      idb = null;
      memory = new Map(STORES.map((s) => [s, new Map()]));
    }
    for (const s of STATE_STORES) {
      const rows = idb ? await idbGetAll(s) : [];
      if (s === 'meta') {
        state.meta = {};
        rows.forEach((r) => { state.meta[r.id] = r.value; });
      } else {
        state[s] = rows;
      }
    }
    if (state.categories.length === 0 && state.accounts.length === 0 &&
        state.transactions.length === 0) {
      await seed();
    }
    // Baseline for the "it's been N days" backup reminder.
    if (!state.meta.installedAt) await setNote('installedAt', Date.now());
    /* Defaults belong in seed() alone, never in a "one-time" block keyed on a meta flag:
       restoring a backup wipes meta, so such a block runs again on the next launch and
       brings back categories and rules the user had deleted. The old `regexRulesSeeded` /
       `starterRulesSeeded` flags may still sit in meta on older installs; nothing reads them. */
    // Best effort: ask the browser not to evict our data.
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().catch(() => {});
    }
    return !!idb;
  }

  /** Fired after any data mutation, so the app can schedule an auto-snapshot. */
  function notifyWrite() { if (onWrite) { try { onWrite(); } catch (e) { /* non-fatal */ } } }

  /** Put rows in DB.state: over the ones with the same id, or at the end. */
  function keep(store, objs) {
    const list = state[store];
    const at = new Map(list.map((o, i) => [o.id, i]));
    for (const o of objs) {
      if (at.has(o.id)) list[at.get(o.id)] = o;
      else { at.set(o.id, list.length); list.push(o); }
    }
  }

  const drop = (store, ids) => {
    const gone = new Set(ids);
    state[store] = state[store].filter((o) => !gone.has(o.id));
  };

  async function put(store, obj) {
    await bulkPut(store, [obj]);
    return obj;
  }

  const bulkPut = (store, objs) => saveAll({ put: { [store]: objs } });
  const del = (store, id) => bulkDel(store, [id]);
  const bulkDel = (store, ids) => saveAll({ del: { [store]: ids } });

  /** Several changes that only make sense together: all saved, or none.
      `del`: { store: ids }, then `put`: { store: rows }, and `meta`: { setting: value }. */
  async function saveAll({ del: gone = {}, put: rows = {}, meta = {} }) {
    // The id is given before saving: a second tap on Save writes the same row again
    for (const list of Object.values(rows)) for (const o of list) if (!o.id) o.id = U.uid();
    await putMeta(save, meta, Object.keys(gone).concat(Object.keys(rows)), (on) => {
      for (const [s, ids] of Object.entries(gone)) ids.forEach((id) => on(s).delete(id));
      for (const [s, list] of Object.entries(rows)) list.forEach((o) => on(s).put(o));
    });
    for (const [s, ids] of Object.entries(gone)) drop(s, ids);
    for (const [s, list] of Object.entries(rows)) keep(s, list);
    notifyWrite();
  }

  const settling = new Map();   // key → { saved, n }: settings on their way to the disk

  /** Save `values` ({ setting: value }) in one step, with the rows `fn` writes to `stores`. */
  async function putMeta(via, values, stores = [], fn = () => {}) {
    const going = Object.entries(values).map(([key, value]) => {
      const s = settling.get(key) || { saved: state.meta[key], n: 0 };
      settling.set(key, s);
      s.n++;
      state.meta[key] = value;
      return { key, value, s };
    });
    try {
      await via([...new Set(['meta', ...stores])], (on) => {
        going.forEach(({ key, value }) => on('meta').put({ id: key, value }));
        fn(on);
      });
      going.forEach(({ s, value }) => { s.saved = value; });
    } catch (e) {
      for (const { key, value, s } of going) {
        // Unless it has been changed again since: then that write has the last word
        if (state.meta[key] !== value) continue;
        if (s.saved === undefined) delete state.meta[key]; else state.meta[key] = s.saved;
      }
      throw e;
    } finally {
      going.forEach(({ key, s }) => { if (!--s.n) settling.delete(key); });
    }
  }

  /** Save a setting. Settings are read, changed and written back whole, so two changes in a
      row must see each other: the new value is in DB.state at once, and goes back to the
      saved one if the write fails. */
  const setMeta = (key, value) => putMeta(save, { [key]: value });

  /** The same for what the app notes down for itself (when the last backup was, how many
      changes since). Losing one is not worth a message, or stopping what you asked for. */
  const setNote = (key, value) => putMeta(write, { [key]: value }).catch(() => {});

  /* ---- Snapshots (local auto-backups, kept out of DB.state) ---- */

  /** Save a snapshot and, in the same step, the settings in `meta` that say it was taken. */
  async function saveSnapshot(snap, meta = {}) {
    await write(['snapshots', 'meta'], (on) => {
      on('snapshots').put(snap);
      for (const [id, value] of Object.entries(meta)) on('meta').put({ id, value });
    });
    Object.assign(state.meta, meta);
  }

  async function listSnapshots() {
    const rows = idb ? await idbGetAll('snapshots') : [...memory.get('snapshots').values()];
    return rows.sort((a, b) => b.at - a.at);
  }

  async function deleteSnapshot(id) {
    await write(['snapshots'], (on) => on('snapshots').delete(id));
  }

  /** Delete the snapshots whose id isn't in `keep` (a Set). */
  async function pruneSnapshots(keep) {
    for (const s of await listSnapshots()) if (!keep.has(s.id)) await deleteSnapshot(s.id);
  }

  /** Erase everything, snapshots included. */
  async function wipeAll() {
    await save(STORES, (on) => STORES.forEach((s) => on(s).clear()));
    for (const s of LISTS) state[s] = [];
    state.meta = {};
  }

  /* About this device, not about your data: a restore leaves them alone, or the file
     linked for automatic backups would quietly stop being written. */
  const KEEP_ON_RESTORE = ['autosave', 'autosaveFile', 'autosaveFileHandle'];

  /** Replace the entire database with imported backup data, or change nothing if it can't
      all be saved. Snapshots are kept — restoring shouldn't destroy the safety net. */
  async function replaceAll(data) {
    const next = {};
    for (const s of LISTS) {
      next[s] = Array.isArray(data[s]) ? data[s] : [];
      next[s].forEach((o) => { if (!o.id) o.id = U.uid(); });
    }
    const meta = { ...(data.meta && typeof data.meta === 'object' ? data.meta : {}) };
    KEEP_ON_RESTORE.forEach((k) => { if (state.meta[k] !== undefined) meta[k] = state.meta[k]; });
    await save(STATE_STORES, (on) => {
      STATE_STORES.forEach((s) => on(s).clear());
      for (const s of LISTS) next[s].forEach((o) => on(s).put(o));
      for (const [id, value] of Object.entries(meta)) on('meta').put({ id, value });
    });
    Object.assign(state, next, { meta });
    notifyWrite();
  }

  async function seed() {
    // Named once, in the language the app opens in; after that they're the user's own
    // names. `role` is how the app finds "Other" whatever it's called.
    const cats = [
      { id: U.uid(), name: tr('Groceries'), icon: '🛒', color: 'green' },
      { id: U.uid(), name: tr('Dining'), icon: '🍕', color: 'orange' },
      { id: U.uid(), name: tr('Transport'), icon: '🚌', color: 'blue' },
      { id: U.uid(), name: tr('Shopping'), icon: '🛍️', color: 'magenta' },
      { id: U.uid(), name: tr('Bills'), icon: '💡', color: 'yellow' },
      { id: U.uid(), name: tr('Health'), icon: '💊', color: 'red' },
      { id: U.uid(), name: tr('Entertainment'), icon: '🎬', color: 'violet' },
      { id: U.uid(), name: tr('Salary'), icon: '💰', color: 'aqua' },
      { id: U.uid(), name: tr('Other'), icon: '📦', color: 'blue', role: 'other' }
    ];
    const accounts = [
      { id: U.uid(), name: tr('Checking'), type: 'checking', startingBalance: 0 },
      { id: U.uid(), name: tr('Cash'), type: 'cash', startingBalance: 0 }
    ];
    const byName = (n) => cats.find((c) => c.name === n).id;
    /* Common chains and services, nothing tied to one person or city. Rules are read
       back in id order (random), not in this order, so no two of these may match the
       same text. Short or ambiguous words are regexes with word boundaries: plain
       "BAR" would catch BARCLAYS, "ALDI" GARIBALDI, and "ATM" cash withdrawals. */
    const defaults = [
      [tr('Groceries'), 'ESSELUNGA', 'CONAD', 'LIDL', 'CARREFOUR', 'EUROSPIN', 'DESPAR',
        'PENNY MARKET', /\b(ALDI|(UNI)?COOP)\b/],
      [tr('Dining'), /\b(BAR|CAFFE|PIZZERIA|RISTORANTE|TRATTORIA|OSTERIA|SUSHI)\b/, 'MCDONALD',
        'BURGER KING', 'DELIVEROO', 'JUST EAT', 'GLOVO', 'UBER EATS'],
      [tr('Transport'), 'TRENITALIA', 'FLIXBUS', 'RYANAIR', 'EASYJET', 'TELEPASS', /\bITALO/,
        /\bUBER\b(?!.*EATS)/],
      [tr('Shopping'), 'AMAZON', 'ZALANDO', 'IKEA', 'DECATHLON'],
      [tr('Bills'), 'VODAFONE', 'WINDTRE', 'ILIAD', 'FASTWEB', /\b(ENEL|TIM|A2A|HERA|IREN)\b/],
      [tr('Health'), 'FARMACIA', 'PHARMACY'],
      [tr('Entertainment'), 'NETFLIX', 'SPOTIFY', 'DISNEY', 'DAZN', 'CINEMA'],
      [tr('Salary'), 'STIPENDIO']
    ];
    const rules = defaults.flatMap(([cat, ...keys]) => keys.map((k) => (k instanceof RegExp
      ? { id: U.uid(), keyword: k.source, regex: true, categoryId: byName(cat) }
      : { id: U.uid(), keyword: k, categoryId: byName(cat) })));
    await bulkPut('categories', cats);
    await bulkPut('accounts', accounts);
    await bulkPut('rules', rules);
  }

  /* ---- Domain helpers ---- */

  /** Current balance = starting balance ± its transactions. Transfers move money
      between accounts: they leave `accountId` and land in `toAccountId`, and are
      never counted as income or expense anywhere. */
  function accountBalance(accountId) {
    let bal = 0;
    const acct = state.accounts.find((a) => a.id === accountId);
    if (acct) bal = Number(acct.startingBalance) || 0;
    for (const t of state.transactions) {
      if (t.type === 'transfer') {
        if (t.accountId === accountId) bal -= t.amount;
        else if (t.toAccountId === accountId) bal += t.amount;
        continue;
      }
      if (t.accountId !== accountId) continue;
      bal += t.type === 'income' ? t.amount : -t.amount;
    }
    return bal;
  }

  function totalBalance() {
    return state.accounts.reduce((sum, a) => sum + accountBalance(a.id), 0);
  }

  const category = (id) => state.categories.find((c) => c.id === id) || null;
  const account = (id) => state.accounts.find((a) => a.id === id) || null;

  /** First rule matching the text. Rules are case-insensitive substrings by
      default; rules with `regex: true` are tested as regular expressions. */
  function suggestCategory(text) {
    if (!text) return null;
    const up = text.toUpperCase();
    for (const r of state.rules) {
      if (!r.keyword) continue;
      let hit = false;
      if (r.regex) {
        try { hit = new RegExp(r.keyword, 'i').test(text); } catch { hit = false; }
      } else {
        hit = up.includes(r.keyword.toUpperCase());
      }
      if (hit) {
        const cat = category(r.categoryId);
        if (cat) return cat;
      }
    }
    return null;
  }

  /** Normalized duplicate key for import matching: date + amount + description. */
  function dupKey(dateISO, signedAmount, description) {
    return dateISO + '|' + signedAmount.toFixed(2) + '|' +
      String(description || '').trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function existingDupKeys() {
    const set = new Set();
    for (const t of state.transactions) {
      const signed = t.type === 'income' ? t.amount : -t.amount;
      set.add(dupKey(t.date, signed, t.note));
      if (t.importKey) set.add(t.importKey);     // as the file had it, before your edits
    }
    return set;
  }

  /** Pairs the rows of a file with the transactions already saved, one to one: with one
      coffee saved, a file with two equal ones has one to add. take(key) returns the id of a
      saved transaction with that dupKey, as it is now or as its file had it, and won't give
      it again; or null. use(id): this one has already been paired some other way. */
  function dupMatcher() {
    const byKey = new Map(), used = new Set();
    const add = (key, id) => { if (byKey.has(key)) byKey.get(key).push(id); else byKey.set(key, [id]); };
    const keyOf = (t) => dupKey(t.date, t.type === 'income' ? t.amount : -t.amount, t.note);
    // Rows you've edited answer to two keys: they go last, so others don't lose their only match
    const edited = (t) => !!t.importKey && t.importKey !== keyOf(t);
    for (const t of state.transactions) if (!edited(t)) add(keyOf(t), t.id);
    for (const t of state.transactions) if (edited(t)) { add(keyOf(t), t.id); add(t.importKey, t.id); }
    return {
      take(key) {
        const id = (byKey.get(key) || []).find((x) => !used.has(x));
        if (id === undefined) return null;
        used.add(id);
        return id;
      },
      use(id) { used.add(id); }
    };
  }

  return {
    state, init, put, bulkPut, del, bulkDel, saveAll, setMeta, setNote, wipeAll, replaceAll,
    accountBalance, totalBalance, category, account, suggestCategory,
    dupKey, dupMatcher, existingDupKeys,
    saveSnapshot, listSnapshots, deleteSnapshot, pruneSnapshots,
    connectionLost,
    set onWrite(fn) { onWrite = fn; },
    set onFail(fn) { onFail = fn; },
    get usingFallback() { return !idb; }
  };
})();
