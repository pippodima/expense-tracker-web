/* What a backup holds, and the check every backup and snapshot passes before it replaces
   or joins your data. */
'use strict';

const BACKUP_VERSION = 1;

/* Every setting saved with DB.setMeta is in one of these two lists (backup.test.js reads the
   code to make sure). BACKUP_META is work done by hand, which a restore must bring back, with
   the kind of value it has. */
const BACKUP_META = {
  budget: 'object', backupReminder: 'object', bankAccountMap: 'object',
  // Which app a Wallet card belongs to, source names, answers in Review, and what
  // you deleted: without them a restored phone would ask, and add, it all again
  notifCards: 'object', importNames: 'object', notifPairs: 'object', deletedImports: 'object',
  budgetSkip: 'object', categoryBudgets: 'object', plan: 'object', categoryGroups: 'array',
  trips: 'array', tripsDismissed: 'array', tripSettings: 'object', subscriptions: 'object',
  blocks: 'object', withdrawalSettings: 'object', privacy: 'object',
  exportNaming: 'string', language: 'string'
};

/* About this device. In a backup they would tell a restored phone it had just backed up. */
const LOCAL_META = ['autosave', 'autosaveFile', 'autosaveFileHandle', 'lastSnapshotAt', 'snapshotHash',
  'lastBackup', 'changesSinceBackup', 'backupSnoozeUntil', 'installedAt', 'everImported',
  'walletImportedAt', 'tutorial', 'recentCategories', 'budgetSetupSnooze'];

const isRow = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

/** 12.5 and '12.5' → 12.5; anything else → null. */
function numberIn(v) {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

/** 'YYYY-MM-DD', with or without a time after it → the date; not a day that exists → null. */
function dayIn(v) {
  const day = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}(T|$)/.test(v) ? v.slice(0, 10) : null;
  const d = day && new Date(day + 'T00:00:00Z');
  return d && !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day ? day : null;
}

/** Check a backup's content before using it. Rows that can't be read are left out and
    counted in `dropped`; what repairData() fixes on its own (types, signs, accounts that
    don't exist) is left to it. Returns a new object and doesn't touch `data`.
    @returns {{ok: boolean, why?: 'shape'|'newer', data?: object, dropped?: number}} */
function checkBackup(data) {
  if (!isRow(data) || !Array.isArray(data.transactions) || !Array.isArray(data.accounts)) {
    return { ok: false, why: 'shape' };
  }
  if (Number(data.version) > BACKUP_VERSION) return { ok: false, why: 'newer' };

  let dropped = 0;
  /** The readable rows of a list, each with an id of its own. `read` returns null for the others. */
  const rows = (list, read) => {
    const seen = new Set(), out = [];
    for (const o of Array.isArray(list) ? list : []) {
      const r = isRow(o) ? read({ ...o }) : null;
      if (!r) { dropped++; continue; }
      const usable = (typeof r.id === 'string' && r.id) || typeof r.id === 'number';
      if (!usable || seen.has(r.id)) r.id = U.uid();
      seen.add(r.id);
      out.push(r);
    }
    return out;
  };
  const named = (o) => {
    if (typeof o.name !== 'string') o.name = o.name == null ? '?' : String(o.name);
    return o;
  };
  // Colours end up in a style attribute
  const coloured = (o) => {
    if (o.color && !U.PALETTE_ORDER.includes(o.color) && !/^#[0-9a-f]{6}$/i.test(o.color)) o.color = 'blue';
    return named(o);
  };

  const next = { ...data };
  next.accounts = rows(data.accounts, (a) => {
    const n = numberIn(a.startingBalance);
    if (n !== null) a.startingBalance = n;
    return named(a);
  });
  next.categories = rows(data.categories, coloured);
  next.rules = rows(data.rules, (r) => (typeof r.keyword === 'string' && r.keyword ? r : null));
  next.presets = rows(data.presets, (p) => (isRow(p.mapping) ? named(p) : null));
  next.transactions = rows(data.transactions, (t) => {
    const day = dayIn(t.date), n = numberIn(t.amount);
    if (!day || n === null) return null;
    t.date = day;
    t.amount = n;
    if (t.note != null && typeof t.note !== 'string') t.note = String(t.note);
    return t;
  });
  // A refund whose expense was left out stays, as plain income
  const ids = new Set(next.transactions.map((t) => t.id));
  for (const t of next.transactions) if (t.refundOf && !ids.has(t.refundOf)) delete t.refundOf;

  next.meta = {};
  for (const [k, v] of Object.entries(isRow(data.meta) ? data.meta : {})) {
    const kind = BACKUP_META[k];
    if (!kind) continue;
    if (v === null || (kind === 'array' ? Array.isArray(v) : kind === 'object' ? isRow(v) : typeof v === kind)) {
      next.meta[k] = v;
    }
  }
  if (next.meta.categoryGroups) next.meta.categoryGroups = rows(next.meta.categoryGroups, coloured);
  if (next.meta.trips) {
    next.meta.trips = rows(next.meta.trips, (t) => (dayIn(t.from) && dayIn(t.to) ? named(t) : null));
  }
  return { ok: true, data: next, dropped };
}

/** '' or a sentence saying how many rows checkBackup left out. */
const droppedText = (n) => (n ? trn(n, '{n} row can’t be read and will be left out.',
  '{n} rows can’t be read and will be left out.') : '');
