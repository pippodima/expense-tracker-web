/* JSON backup export / import (merge or replace), CSV export, file picking, and data repair. */
'use strict';

/* ======================= Export / import =======================
   Exports used to always carry the date, which on iPhone means "Save to Files"
   writes a brand-new file every single time and the folder fills up. With a
   fixed name iOS offers to replace the previous one, so there is exactly one
   always-current backup — the version history already lives in snapshots. */

const exportNaming = () => DB.state.meta.exportNaming || 'fixed';
const exportName = (base, ext) =>
  base + (exportNaming() === 'dated' ? '-' + U.todayISO() : '') + '.' + ext;

async function exportJSON() {
  const how = await U.saveFile(exportName('expense-tracker-backup', 'json'),
    JSON.stringify(buildBackupPayload(), null, 2), 'application/json');
  if (how === 'cancelled') return;
  await DB.setNote('lastBackup', Date.now());
  await DB.setNote('changesSinceBackup', 0);
  await DB.setNote('backupSnoozeUntil', 0);
  toast(tr('Backup exported ✓'));
  render();
}

function importJSON() {
  pickFile('.json,application/json', (text) => handleBackupText(text));
}

/** A backup file's text (plain or encrypted): asks to merge or replace. Also reached
    from Import a file, which recognises a backup by its contents. */
async function handleBackupText(text) {
  let data;
  try { data = JSON.parse(text); } catch { return toast(tr('Not a valid JSON file')); }
  // Encrypted backup: ask for the password, then continue as normal.
  if (data && data.app === ENC_MAGIC) {
    const pw = await askPassword(tr('Encrypted backup'),
      tr('This file is password-protected. Enter the password you used when exporting it.'),
      tr('Decrypt'), false);
    if (!pw) return;
    try {
      data = JSON.parse(await decryptPayload(data, pw));
    } catch {
      return toast(tr('Wrong password, or the file is damaged'));
    }
  }
  // A bank-sync file also has transactions[]+accounts[] but a different shape —
  // route it to the bank importer instead of storing its raw rows as a backup.
  if (data && data.kind === 'bank-sync') {
    toast(tr('That’s a bank sync file — importing it the right way'));
    return handleBankSyncData(data);
  }
  const checked = checkBackup(data);
  if (!checked.ok) {
    if (checked.why === 'shape') return toast(tr('Not an Expense Tracker backup'));
    return toast(tr('This backup comes from a newer version of the app. Update the app first.'), 5000);
  }
  data = checked.data;
  openSheet(tr('Import backup'), (body, api) => {
    body.append(
      el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:14px', text:
        tr('This file has {what}. Combine it with what’s already on this device, or replace everything?', {
          what: trn(data.transactions.length, '{n} transaction', '{n} transactions') + tr(' and ') +
            trn(data.accounts.length, '{n} account', '{n} accounts') }) }),
      ...(checked.dropped
        ? [el('p', { style: 'line-height:1.5;margin-bottom:14px', text: '⚠️ ' + droppedText(checked.dropped) })] : []),
      el('button', {
        class: 'btn block primary', text: tr('Merge with current data'),
        onclick: async () => {
          api.close();
          // If it stops halfway, show what went in; merging again adds only the rest
          const res = await mergeBackup(data).catch((e) => { render(); throw e; });
          await repairAfterwards();
          focusLatestData();
          openSheet(tr('Backup merged'), (b2, a2) => {
            b2.append(el('div', { class: 'import-summary card', html:
              '<span class="ok">' + trn(res.added, '{n} new transaction added', '{n} new transactions added') + '</span><br>' +
              '<span class="dup">' + tr('{n} already present (skipped)', { n: res.skipped }) + '</span><br>' +
              (res.newCats ? trn(res.newCats, '{n} new category', '{n} new categories') + '<br>' : '') +
              (res.newAccts ? trn(res.newAccts, '{n} new account', '{n} new accounts') + '<br>' : '') +
              (res.newRules ? trn(res.newRules, '{n} new rule', '{n} new rules') : tr('No new rules'))
            }),
            el('button', { class: 'btn block', text: tr('Done'), onclick: () => { a2.close(); render(); } }));
          });
          render();
        }
      }),
      el('p', { class: 'muted', style: 'text-align:center;margin:10px 0;font-size:0.8rem', text:
        tr('Merge keeps both sets, matches categories & accounts by name, and skips duplicate transactions.') }),
      el('hr', { class: 'sep' }),
      el('button', {
        class: 'btn block danger', text: tr('Replace everything'),
        onclick: async () => {
          api.close();
          if (!(await confirmSheet(
            tr('Replace ALL data on this device with the backup? Your current data here is lost.'),
            tr('Replace all data'), true))) return;
          await restoreAll(data, { changesSinceBackup: 0, installedAt: Date.now() });
          focusLatestData();
          toast(tr('Backup restored')); render();
        }
      })
    );
  });
}

/** Replace everything with a backup or a snapshot. One from before the app had a
    language, or with none chosen, leaves this device's choice alone. `notes`: settings about
    this device to set in the same step, so there is nothing left that can fail. */
async function restoreAll(data, notes) {
  const meta = { ...data.meta, ...notes };
  if (!meta.language && DB.state.meta.language) meta.language = DB.state.meta.language;
  await DB.replaceAll({ ...data, meta });
  await repairAfterwards();
  applyLanguage(DB.state.meta.language);
}

/** Two lists of trips in one. The same trip has the same id, or the same name and dates, and
    stays as it is here. `remap`: trip id in the backup → trip id here. */
function mergeTrips(here, theirs) {
  const list = [...here], remap = new Map();
  const same = (a, b) => a.from === b.from && a.to === b.to &&
    String(a.name || '').trim().toLowerCase() === String(b.name || '').trim().toLowerCase();
  for (const t of theirs) {
    const hit = list.find((x) => x.id === t.id) || list.find((x) => same(x, t));
    if (!hit) list.push(t);
    remap.set(t.id, (hit || t).id);
  }
  return { list, remap };
}

/** Combine a backup into the current data: categories/accounts matched by name, rules
    deduped, trips joined, and each transaction paired with at most one already here: by
    externalId, then by date+amount+description. What has no pair is added. */
async function mergeBackup(data) {
  const catRemap = new Map();
  const acctRemap = new Map();
  let newCats = 0, newAccts = 0, newRules = 0;

  /* Category groups, matched by name like categories. A category joins the
     backup's group when it has none here; one already grouped on this device
     keeps its grouping, the same "this device wins" rule as every other setting. */
  const groupRemap = new Map();
  const groupsHere = [...(DB.state.meta.categoryGroups || [])];
  for (const g of ((data.meta || {}).categoryGroups || [])) {
    const hit = groupsHere.find((x) => x.name.toLowerCase() === (g.name || '').toLowerCase());
    if (hit) { groupRemap.set(g.id, hit.id); continue; }
    const added = { id: U.uid(), name: g.name, icon: g.icon, color: g.color };
    groupsHere.push(added); groupRemap.set(g.id, added.id);
  }
  if (groupRemap.size) await DB.setMeta('categoryGroups', groupsHere);

  for (const c of (data.categories || [])) {
    // The two the app itself uses match across languages: "Other" there, "Altro" here
    const role = c.role || builtinRole(c.name);
    const hit = DB.state.categories.find((x) => x.name.toLowerCase() === (c.name || '').toLowerCase()) ||
      (role && roleCat(role));
    if (hit) {
      catRemap.set(c.id, hit.id);
      const gid = c.groupId && groupRemap.get(c.groupId);
      if (gid && !groupsHere.some((g) => g.id === hit.groupId)) {
        await DB.put('categories', { ...hit, groupId: gid });
      }
      continue;
    }
    const cat = { name: c.name, icon: c.icon, color: c.color };
    if (role) cat.role = role;
    if (c.groupId && groupRemap.has(c.groupId)) cat.groupId = groupRemap.get(c.groupId);
    const added = await DB.put('categories', cat);
    catRemap.set(c.id, added.id); newCats++;
  }
  for (const a of (data.accounts || [])) {
    const hit = DB.state.accounts.find((x) => x.name.toLowerCase() === (a.name || '').toLowerCase());
    if (hit) { acctRemap.set(a.id, hit.id); continue; }
    const added = await DB.put('accounts',
      { name: a.name, type: a.type, startingBalance: a.startingBalance || 0 });
    acctRemap.set(a.id, added.id); newAccts++;
  }
  for (const r of (data.rules || [])) {
    const dup = DB.state.rules.some((x) =>
      (x.keyword || '').toUpperCase() === (r.keyword || '').toUpperCase() && !!x.regex === !!r.regex);
    if (dup) continue;
    await DB.put('rules', { keyword: r.keyword, regex: r.regex, categoryId: catRemap.get(r.categoryId) || r.categoryId });
    newRules++;
  }
  for (const p of (data.presets || [])) {
    if (DB.state.presets.some((x) => x.name === p.name)) continue;
    await DB.put('presets', { name: p.name, mapping: p.mapping });
  }

  /* Every merged transaction gets a new id, so a refund's `refundOf` must follow
     its expense: to the expense's new id, or to the row already here when the
     expense was skipped as a duplicate. txRemap is backup id → id on this device. */
  const byExt = new Map(DB.state.transactions
    .flatMap((t) => [t.externalId, ...(t.altIds || [])].filter(Boolean).map((x) => [x, t.id])));
  const match = DB.dupMatcher();
  const txRemap = new Map();
  const theirs = data.transactions || [];
  // The sure pairs first, so a look-alike can't take their place
  for (const t of theirs) {
    const id = t.externalId && byExt.get(t.externalId);
    if (id) { txRemap.set(t.id, id); match.use(id); }
  }
  // Before the transactions that belong to them, or an import stopped halfway would leave
  // them attached to a trip that isn't there
  const tripsHere = DB.state.meta.trips || [], trips = mergeTrips(tripsHere, (data.meta || {}).trips || []);
  if (trips.list.length > tripsHere.length) await DB.setMeta('trips', trips.list);

  const toAdd = [];
  let added = 0, skipped = 0;
  for (const t of theirs) {
    if (txRemap.has(t.id)) { skipped++; continue; }
    if (t.externalId && byExt.has(t.externalId)) {       // twice in the backup itself
      txRemap.set(t.id, byExt.get(t.externalId)); skipped++; continue;
    }
    const twin = match.take(DB.dupKey(t.date, t.type === 'income' ? t.amount : -t.amount, t.note));
    if (twin) { txRemap.set(t.id, twin); skipped++; continue; }
    const id = U.uid();
    txRemap.set(t.id, id);
    toAdd.push({
      id, refundOf: t.refundOf,
      externalId: t.externalId, date: t.date, amount: t.amount, type: t.type,
      categoryId: catRemap.get(t.categoryId) || t.categoryId,
      accountId: acctRemap.get(t.accountId) || t.accountId,
      toAccountId: acctRemap.get(t.toAccountId) || t.toAccountId,
      note: t.note || '', needsReview: t.needsReview,
      excludeFromBudget: t.excludeFromBudget, tripId: trips.remap.get(t.tripId),
      // Rebuilt field by field, so anything omitted here is dropped on merge:
      // without these a merged trip loses the amounts as they were actually paid.
      origAmount: t.origAmount, origCurrency: t.origCurrency, rate: t.rate,
      // …and without these the next import would duplicate or overwrite the row
      altIds: t.altIds, importKey: t.importKey, monthly: t.monthly, askRefund: t.askRefund,
      userEdited: t.userEdited, userFields: t.userFields
    });
    if (t.externalId) byExt.set(t.externalId, id);
    added++;
  }
  // A refund whose expense can't be found is merged as plain income, not left
  // pointing at nothing.
  for (const o of toAdd) {
    if (!o.refundOf) { delete o.refundOf; continue; }
    const to = txRemap.get(o.refundOf);
    if (to) o.refundOf = to; else delete o.refundOf;
  }
  if (toAdd.length) await DB.bulkPut('transactions', toAdd);

  // Bring settings only where this device has none, remapping account references.
  const m = data.meta || {};
  if (m.budget && !DB.state.meta.budget) await DB.setMeta('budget', m.budget);
  // Settings that name categories have to travel through the same id remap the
  // transactions did, or they end up pointing at categories that don't exist here.
  if (m.categoryBudgets && !DB.state.meta.categoryBudgets) {
    const next = {};
    for (const [catId, limit] of Object.entries(m.categoryBudgets)) {
      next[catRemap.get(catId) || catId] = limit;
    }
    await DB.setMeta('categoryBudgets', next);
  }
  // The plan merges per month: months planned only in the backup come in, months
  // planned here stay as they are
  if (m.plan) await DB.setMeta('plan', mergePlans(DB.state.meta.plan, m.plan, catRemap));
  if (m.budgetSkip && !DB.state.meta.budgetSkip) {
    await DB.setMeta('budgetSkip', {
      categories: (m.budgetSkip.categories || []).map((id) => catRemap.get(id) || id),
      keywords: m.budgetSkip.keywords || []
    });
  }
  for (const k of ['tripSettings', 'subscriptions', 'blocks', 'exportNaming', 'language']) {
    if (m[k] && !DB.state.meta[k]) await DB.setMeta(k, m[k]);
  }
  if (m.withdrawalSettings && !DB.state.meta.withdrawalSettings) {
    const cash = { ...m.withdrawalSettings };
    if (cash.toAccountId) cash.toAccountId = acctRemap.get(cash.toAccountId) || cash.toAccountId;
    await DB.setMeta('withdrawalSettings', cash);
  }
  if (m.tripsDismissed) {
    await DB.setMeta('tripsDismissed', [...new Set((DB.state.meta.tripsDismissed || []).concat(m.tripsDismissed))]);
  }
  applyLanguage(DB.state.meta.language);
  if (m.bankAccountMap) {
    const map = Object.assign({}, DB.state.meta.bankAccountMap || {});
    for (const [uuid, acctId] of Object.entries(m.bankAccountMap)) {
      if (!map[uuid]) map[uuid] = acctRemap.get(acctId) || acctId;
    }
    await DB.setMeta('bankAccountMap', map);
  }
  // What imports remember: both sides' answers count, this device's first
  for (const k of ['notifCards', 'importNames', 'notifPairs', 'deletedImports']) {
    if (m[k]) await DB.setMeta(k, Object.assign({}, m[k], DB.state.meta[k] || {}));
  }
  await bumpChanges(added);
  return { added, skipped, newCats, newAccts, newRules };
}

// Stays in English in both languages: it's how the importer knows the file is the app's own
const CSV_HEADER = ['Date', 'Type', 'Amount', 'Category', 'Account', 'Note'];

/** Save rows as a CSV. The mark at the start is for Excel, or it reads "Caffè" as "CaffÃ¨". */
function saveCSV(name, rows) {
  U.saveFile(exportName(name, 'csv'), '\uFEFF' + CSV.serialize(rows, ';'), 'text/csv');
}

function exportCSV(list) {
  if (!list.length) return toast(tr('Nothing to export'));
  const rows = [CSV_HEADER];
  for (const t of list) {
    const [y, m, d] = t.date.split('-');
    const signed = (t.type === 'income' ? t.amount : -t.amount);
    rows.push([
      `${d}/${m}/${y}`, t.type, signed.toFixed(2).replace('.', ','),
      (DB.category(t.categoryId) || {}).name || '',
      (DB.account(t.accountId) || {}).name || '',
      t.note || ''
    ]);
  }
  saveCSV('transactions', rows);
  toast(trn(list.length, '{n} transaction exported', '{n} transactions exported'));
}

function copyAddLink() {
  const link = location.origin + location.pathname + '?action=add';
  const done = () => toast(tr('Quick-add link copied'));
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(link).then(done, () => prompt(tr('Copy this link:'), link));
  } else {
    prompt(tr('Copy this link:'), link);
  }
}

/** Bytes → text, without assuming UTF-8. readAsText() always decoded UTF-8, so a CSV
    saved by Excel on Windows (Windows-1252) arrived with every € and accented letter
    as �: "CAFFÈ" became "CAFF�". A byte-order mark decides when there is one;
    otherwise strict UTF-8, and Windows-1252 when the bytes aren't valid UTF-8. A file
    that is valid UTF-8 can't be mistaken: 1252 text with accents is never valid UTF-8. */
function decodeFileBytes(buf) {
  const b = new Uint8Array(buf);
  if (b[0] === 0xEF && b[1] === 0xBB && b[2] === 0xBF) return new TextDecoder('utf-8').decode(b.subarray(3));
  if (b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder('utf-16be').decode(b.subarray(2));
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b);
  } catch {
    // 0x80–0x9F are where 1252 differs from Latin-1 (€ is 0x80). Some engines (Node 20)
    // decode those as control characters, so they're mapped by hand.
    const high = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
    return new TextDecoder('windows-1252').decode(b)
      .replace(/[\u0080-\u009f]/g, (c) => high[c.charCodeAt(0) - 0x80]);
  }
}

/** Opens the file chooser and hands back (text, filename, bytes). The raw bytes are
    there for formats that aren't text at all (an .xlsx is a zip). */
function pickFile(accept, onText) {
  const input = el('input', { type: 'file', accept, style: 'display:none' });
  document.body.appendChild(input);
  input.addEventListener('change', () => {
    const f = input.files && input.files[0];
    input.remove();
    if (!f) return;
    const reader = new FileReader();
    reader.onload = () => onText(decodeFileBytes(reader.result), f.name, reader.result);
    reader.readAsArrayBuffer(f);
  });
  input.click();
}

/** repairData() when the data is already in: if the repair can't be saved (a full phone), it
    is still there to see and to export, and the next launch tries again. */
async function repairAfterwards() {
  try { await repairData(); } catch (e) { console.warn('repair not saved', e); }
}

/** Repair transactions/accounts that got stored in a raw shape — e.g. a bank-sync
    file imported through the backup importer, which leaves rows with a signed
    `amount`, no `type`, and `accountUuid` instead of a real `accountId`. Idempotent:
    once fixed, nothing matches the broken conditions on later loads. */
async function repairData() {
  await tagBuiltinCategories();
  if (!DB.state.accounts.length || !DB.state.transactions.length) return 0;

  // Normalize accounts first (bank-sync accounts arrive without type/startingBalance).
  const acctFixes = [];
  for (const a of DB.state.accounts) {
    if (a.type && typeof a.startingBalance === 'number') continue;
    acctFixes.push({ ...a, type: a.type || 'checking',
      startingBalance: typeof a.startingBalance === 'number' ? a.startingBalance : 0 });
  }
  if (acctFixes.length) await DB.bulkPut('accounts', acctFixes);

  const validAcct = new Set(DB.state.accounts.map((a) => a.id));
  // uuid → accountId, from account.uuid (kept on bank-sync accounts) and the saved map.
  const uuidToId = new Map();
  DB.state.accounts.forEach((a) => { if (a.uuid) uuidToId.set(a.uuid, a.id); });
  Object.entries(DB.state.meta.bankAccountMap || {}).forEach(([u, id]) => {
    if (validAcct.has(id)) uuidToId.set(u, id);
  });
  const fallbackAcct = DB.state.accounts[0].id;

  let uncat = null;
  const needUncat = DB.state.transactions.some(
    (t) => !t.categoryId || !DB.category(t.categoryId));
  if (needUncat) uncat = await ensureUncategorized();

  const tripIds = new Set((DB.state.meta.trips || []).map((t) => t.id));
  const fixes = [];
  for (const t of DB.state.transactions) {
    const o = { ...t };
    let changed = false;
    // Deleting a trip used to leave its bookings tied to it, and no other trip could take them
    if (o.tripId && !tripIds.has(o.tripId)) { delete o.tripId; changed = true; }
    if (o.type === 'transfer') {
      // Transfers legitimately have no category; just ensure both ends exist.
      if (!validAcct.has(o.accountId)) { o.accountId = fallbackAcct; changed = true; }
      if (!validAcct.has(o.toAccountId)) {
        const other = DB.state.accounts.find((a) => a.id !== o.accountId);
        o.toAccountId = other ? other.id : fallbackAcct; changed = true;
      }
      if (changed) fixes.push(o);
      continue;
    }
    if (o.type !== 'income' && o.type !== 'expense') {
      o.type = Number(o.amount) < 0 ? 'expense' : 'income'; changed = true;
    }
    if (typeof o.amount === 'number' && o.amount < 0) {
      o.amount = Math.round(Math.abs(o.amount) * 100) / 100; changed = true;
    }
    if (!validAcct.has(o.accountId)) {
      o.accountId = (o.accountUuid && uuidToId.get(o.accountUuid)) || fallbackAcct;
      changed = true;
    }
    if ('accountUuid' in o) { delete o.accountUuid; changed = true; }
    if (!o.categoryId || !DB.category(o.categoryId)) {
      o.categoryId = uncat.id; o.needsReview = true; changed = true;
    }
    if (changed) fixes.push(o);
  }
  if (fixes.length) await DB.bulkPut('transactions', fixes);
  return fixes.length;
}
