/* Autosave: on-device snapshots, the linked backup file, and restoring a snapshot. */
'use strict';

/* ======================= Autosave (snapshots + linked file) =======================
   Two layers, because no browser lets a web app silently write files on iOS:
   1) Snapshots — a full copy kept inside this device's database after every change,
      at the latest when the app is hidden/closed. Instant, automatic, restorable in-app.
      Older ones are thinned out rather than dropped (snapshotsToKeep). Protects against
      mistakes (bad import, wrong delete); NOT against losing the device or iOS clearing
      storage — that still needs an exported file.
   2) Linked file — where the browser supports the File System Access API
      (desktop Chrome/Brave/Edge), the same file is silently overwritten on every
      change. Unavailable in Safari/iOS, so the UI hides it there. */

const SNAPSHOT_RECENT = 5, SNAPSHOT_DAYS = 7, SNAPSHOT_WEEKS = 4;
const SNAPSHOT_DEBOUNCE_MS = 15000;
let snapshotTimer = null;
let savingHash = null;          // of the snapshot being saved now; the last one's is in meta
let lastFileHash = null;        // what the linked file holds, since this launch
let fileHandle = null;          // FileSystemFileHandle when a file is linked

const autosaveCfg = () =>
  Object.assign({ snapshots: true }, DB.state.meta.autosave || {});

const fsSupported = () => typeof window.showSaveFilePicker === 'function';

function hash32(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = ((h << 5) - h + str.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** The payload used by manual export, snapshots and the linked file alike. */
function buildBackupPayload() {
  const m = DB.state.meta;
  return {
    app: 'expense-tracker', version: 1, exportedAt: new Date().toISOString(),
    accounts: DB.state.accounts,
    categories: DB.state.categories,
    transactions: DB.state.transactions,
    rules: DB.state.rules,
    presets: DB.state.presets,
    /* Everything the user configured, and nothing about *this device*.
       `lastBackup`, `changesSinceBackup`, `backupSnoozeUntil` and `installedAt`
       are local bookkeeping: carrying them over would tell a restored device it
       had just backed up. Everything else here is work the user did by hand and
       would otherwise be silently lost on a restore or a device transfer. */
    meta: {
      budget: m.budget || null,
      backupReminder: m.backupReminder || null,
      bankAccountMap: m.bankAccountMap || null,
      // Which app a Wallet card belongs to, source names, answers in Review, and what
      // you deleted: without them a restored phone would ask, and add, it all again
      notifCards: m.notifCards || null,
      importNames: m.importNames || null,
      notifPairs: m.notifPairs || null,
      deletedImports: m.deletedImports || null,
      budgetSkip: m.budgetSkip || null,
      categoryBudgets: m.categoryBudgets || null,
      plan: m.plan || null,
      categoryGroups: m.categoryGroups || null,
      trips: m.trips || null,
      tripSettings: m.tripSettings || null,
      subscriptions: m.subscriptions || null,
      blocks: m.blocks || null,
      withdrawalSettings: m.withdrawalSettings || null,
      privacy: m.privacy || null,
      exportNaming: m.exportNaming || null,
      language: m.language || null
    }
  };
}

/** The same for the same data. Not counted: when the payload was built, whether amounts are
    hidden, and the order of the rows, which changes when they're read back from the disk. */
function backupHash(payload) {
  const same = { ...payload, meta: { ...payload.meta } };
  delete same.exportedAt;
  delete same.meta.privacy;
  for (const [k, v] of Object.entries(same)) {
    if (Array.isArray(v)) same[k] = [...v].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  return hash32(JSON.stringify(same));
}

/** Which snapshots to keep: the newest few, then the last one of each day, then of each
    week. Days and weeks without any don't count, so a phone left alone for a month loses
    nothing. Returns a Set of ids. */
function snapshotsToKeep(snaps) {
  const newestFirst = [...snaps].sort((a, b) => b.at - a.at);
  const dayOf = (s, back = 0) => {
    const d = new Date(s.at);
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime();
  };
  const mondayOf = (s) => dayOf(s, (new Date(s.at).getDay() + 6) % 7);
  const lastOfEach = (list, periodOf, n) => {
    const seen = new Map();
    for (const s of list) if (!seen.has(periodOf(s))) seen.set(periodOf(s), s);
    return [...seen.values()].slice(0, n);
  };
  const daily = lastOfEach(newestFirst, (s) => dayOf(s), SNAPSHOT_DAYS);
  const older = newestFirst.filter((s) => dayOf(s) < dayOf(daily[daily.length - 1]));
  return new Set([...newestFirst.slice(0, SNAPSHOT_RECENT), ...daily,
    ...lastOfEach(older, mondayOf, SNAPSHOT_WEEKS)].map((s) => s.id));
}

function scheduleAutosave() {
  clearTimeout(snapshotTimer);
  snapshotTimer = setTimeout(() => runAutosave('change'), SNAPSHOT_DEBOUNCE_MS);
}

/** Write a snapshot (and the linked file) if the data actually changed. */
async function runAutosave(reason) {
  clearTimeout(snapshotTimer);
  if (!DB.state.transactions.length && !DB.state.accounts.length) return;
  let json, h;
  try {
    const payload = buildBackupPayload();
    json = JSON.stringify(payload);
    h = backupHash(payload);
  } catch { return; }

  if (autosaveCfg().snapshots && h !== savingHash && h !== DB.state.meta.snapshotHash) {
    savingHash = h;            // closing the app gets here twice in a row
    try {
      await DB.saveSnapshot({
        id: 'snap-' + Date.now().toString(36),
        at: Date.now(),
        reason,
        hash: h,
        size: json.length,
        counts: {
          transactions: DB.state.transactions.length,
          accounts: DB.state.accounts.length,
          categories: DB.state.categories.length,
          rules: DB.state.rules.length
        },
        data: json
      });
      await DB.pruneSnapshots(snapshotsToKeep(await DB.listSnapshots()));
      await DB.setMeta('snapshotHash', h);
      await DB.setMeta('lastSnapshotAt', Date.now());
    } catch (e) {
      console.warn('snapshot failed', e);            // tried again at the next change or close
    }
    savingHash = null;
  }
  if (h !== lastFileHash && await writeLinkedFile(json)) lastFileHash = h;
}

/* ---- Linked file (File System Access API — desktop Chromium only) ---- */

/** Returns whether the file now holds `json`. */
async function writeLinkedFile(json) {
  if (!fileHandle) return false;
  try {
    const perm = await fileHandle.queryPermission({ mode: 'readwrite' });
    if (perm !== 'granted') return false;  // needs a user gesture to re-grant
    const w = await fileHandle.createWritable();
    await w.write(json);
    await w.close();
    await DB.setMeta('lastBackup', Date.now());
    await DB.setMeta('changesSinceBackup', 0);
    return true;
  } catch (e) {
    console.warn('linked-file write failed', e);
    return false;
  }
}

async function linkBackupFile() {
  if (!fsSupported()) return toast(tr('This browser can’t write files automatically'));
  try {
    const handle = await window.showSaveFilePicker({
      suggestedName: 'expense-tracker-backup.json',
      types: [{ description: tr('JSON backup'), accept: { 'application/json': ['.json'] } }]
    });
    fileHandle = handle;
    await DB.setMeta('autosaveFile', { name: handle.name, linkedAt: Date.now() });
    await DB.setMeta('autosaveFileHandle', handle);   // structured-cloneable in IDB
    lastFileHash = null;                              // a new file: write it now
    await runAutosave('link');
    toast(tr('Auto-saving to {file}', { file: handle.name }));
    renderSettings();
  } catch (e) {
    if (e && e.name !== 'AbortError') toast(tr('Could not link that file'));
  }
}

async function unlinkBackupFile() {
  fileHandle = null;
  await DB.setMeta('autosaveFile', null);
  await DB.setMeta('autosaveFileHandle', null);
  toast(tr('Auto-save file unlinked'));
  renderSettings();
}

/** Re-attach the stored handle at startup (permission may need a gesture). */
async function restoreFileHandle() {
  const stored = DB.state.meta.autosaveFileHandle;
  if (!stored || !fsSupported()) return;
  fileHandle = stored;
  try {
    const perm = await fileHandle.queryPermission({ mode: 'readwrite' });
    if (perm === 'granted') return;
  } catch { fileHandle = null; }
}

async function reauthorizeFile() {
  const stored = DB.state.meta.autosaveFileHandle;
  if (!stored) return;
  try {
    const perm = await stored.requestPermission({ mode: 'readwrite' });
    if (perm === 'granted') {
      fileHandle = stored;
      lastFileHash = null;
      await runAutosave('reauth');
      toast(tr('Auto-save re-enabled'));
      renderSettings();
    } else {
      toast(tr('Permission denied'));
    }
  } catch { toast(tr('Could not re-enable auto-save')); }
}

/* ---- Restore ---- */

function openSnapshotsSheet() {
  openSheet(tr('Automatic snapshots'), async (body, api) => {
    body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
      tr('Saved automatically on this device after changes and when you close the app. ' +
      'They protect against mistakes — but not against losing the phone, so keep exporting files too.') }));
    const list = el('div');
    body.append(list);
    const draw = async () => {
      const snaps = await DB.listSnapshots();
      list.innerHTML = '';
      if (!snaps.length) {
        list.append(el('div', { class: 'empty', html: '<span class="big">🕘</span>' + tr('No snapshots yet') }));
        return;
      }
      snaps.forEach((s) => {
        const when = new Date(s.at);
        list.append(el('div', { class: 'snap-row' }, [
          el('div', { class: 'snap-main' }, [
            el('div', { class: 'snap-when', text:
              when.toLocaleDateString('it-IT') + ' ' +
              when.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }) }),
            el('div', { class: 'snap-sub', text:
              trn(s.counts.transactions, '{n} transaction', '{n} transactions') +
              ' · ' + Math.round(s.size / 1024) + ' KB' })
          ]),
          el('button', { class: 'btn small ghost', text: tr('Save'), onclick: () => {
            U.download('expense-tracker-' +
              new Date(s.at).toISOString().slice(0, 10) + '.json', s.data, 'application/json');
          } }),
          el('button', { class: 'btn small', text: tr('Restore'), onclick: async () => {
            let data;
            try { data = JSON.parse(s.data); } catch { return toast(tr('Snapshot unreadable')); }
            if (!(await confirmSheet(
              tr('Restore the snapshot from {date}? It replaces the current data ({now} transactions) ' +
                'with {then}. A new snapshot of the current state is taken first.',
                { date: when.toLocaleString('it-IT'), now: DB.state.transactions.length, then: s.counts.transactions }),
              tr('Restore'), true))) return;
            await runAutosave('pre-restore');     // safety net before overwriting
            await restoreAll(data);
            focusLatestData();
            api.close();
            toast(tr('Snapshot restored'));
            render();
          } })
        ]));
      });
    };
    await draw();
  }, { tall: true });
}
