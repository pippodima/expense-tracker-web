/* Backup reminders: when one is due, and the reminder popup. */
'use strict';

/* ======================= Backup reminders ======================= */

const REMINDER_DEFAULTS = { enabled: true, days: 7, count: 25 };
let remindedThisSession = false;

function reminderCfg() {
  return Object.assign({}, REMINDER_DEFAULTS, DB.state.meta.backupReminder || {});
}

async function bumpChanges(n) {
  if (!n) return;
  await DB.setNote('changesSinceBackup', (DB.state.meta.changesSinceBackup || 0) + n);
}

/** Is a backup overdue by the user's time or change-count thresholds? */
function backupDue() {
  const cfg = reminderCfg();
  if (!cfg.enabled || DB.state.transactions.length === 0) return false;
  const now = Date.now();
  if (now < (DB.state.meta.backupSnoozeUntil || 0)) return false;
  const baseline = DB.state.meta.lastBackup || DB.state.meta.installedAt || now;
  const daysSince = (now - baseline) / 86400000;
  const changes = DB.state.meta.changesSinceBackup || 0;
  return daysSince >= cfg.days || (cfg.count > 0 && changes >= cfg.count);
}

/** True whenever there's anything worth backing up (drives the passive banner). */
function hasUnsaved() {
  return DB.state.transactions.length > 0 &&
    ((DB.state.meta.changesSinceBackup || 0) > 0 || !DB.state.meta.lastBackup);
}

async function maybeRemindBackup() {
  if (remindedThisSession || !backupDue()) return;
  // Never on the first day: an import alone is hundreds of "changes", and a popup
  // before you've even looked around asks for a backup of data you haven't checked
  const installed = DB.state.meta.installedAt;
  if (installed && Date.now() - installed < 86400000) return;
  if (document.querySelector('.sheet')) return;
  remindedThisSession = true;
  // Soft-snooze one day so dismissing doesn't re-pop on the next open today.
  await DB.setNote('backupSnoozeUntil', Date.now() + 86400000);
  setTimeout(openBackupReminder, 500);
}

function openBackupReminder() {
  if (document.querySelector('.sheet')) return;
  const last = DB.state.meta.lastBackup;
  const changes = DB.state.meta.changesSinceBackup || 0;
  const daysSince = last ? Math.floor((Date.now() - last) / 86400000) : null;

  let msg;
  if (!last) {
    msg = tr('You haven’t saved a backup yet. Your data lives only on this phone — save a copy so an app or storage reset can never wipe it.');
  } else {
    const days = daysSince >= 1 ? trn(daysSince, 'it’s been {n} day', 'it’s been {n} days') : '';
    const edits = changes > 0 ? trn(changes, '{n} change', '{n} changes') : '';
    msg = days || edits
      ? tr('Quick reminder — {what} since your last backup. Save a new copy so nothing gets lost.',
        { what: [days, edits].filter(Boolean).join(tr(' and ')) })
      : tr('Quick reminder — time for a fresh backup. Save a new copy so nothing gets lost.');
  }

  openSheet(tr('Back up your data'), (body, api) => {
    body.append(
      el('div', { class: 'reminder-hero', text: '💾' }),
      el('p', { class: 'reminder-msg', text: msg }),
      el('button', {
        class: 'btn block primary', text: tr('Export backup now'),
        onclick: async () => { await exportJSON(); api.close(); }
      }),
      el('div', { class: 'spacer' }),
      el('button', {
        class: 'btn block', text: tr('Remind me later'),
        onclick: async () => {
          await DB.setNote('backupSnoozeUntil', Date.now() + 3 * 86400000);
          api.close(); toast(tr('Okay — I’ll remind you in 3 days'));
        }
      }),
      el('button', {
        class: 'btn block ghost', text: tr('Reminder settings'),
        onclick: () => { api.close(); show('settings'); openBackupOptionsSheet(); }
      })
    );
  });
}

/** Fills a container with the backup-reminder controls (used inside the
    collapsible Backup section). Keeps the section open across re-renders. */
/** Reminder controls, appended to `card`. `onChange` redraws whatever holds them. */
function reminderSettingsBody(card, onChange) {
  const cfg = reminderCfg();
  const save = async (patch) => {
    await DB.setMeta('backupReminder', Object.assign({}, cfg, patch));
    if (onChange) onChange(); else renderSettings();
  };

  card.append(el('div', { class: 'sub-title', text: tr('Backup reminders') }));

  // Enable toggle
  const toggle = el('input', { type: 'checkbox' });
  toggle.checked = cfg.enabled;
  toggle.addEventListener('change', () => save({ enabled: toggle.checked }));
  card.append(el('label', { class: 'switch-row' }, [
    el('div', { class: 's-main' }, [
      el('div', { text: tr('Remind me to back up') }),
      el('div', { class: 's-sub', text: tr('A friendly popup when you open the app and a backup is due.') })
    ]),
    toggle
  ]));

  if (cfg.enabled) {
    // Every N days
    const daysSel = el('select', {}, [[3, tr('Every 3 days')], [7, tr('Every week')],
      [14, tr('Every 2 weeks')], [30, tr('Every month')]].map(([v, l]) =>
      el('option', { value: String(v), text: l })));
    daysSel.value = String(cfg.days);
    daysSel.addEventListener('change', () => save({ days: Number(daysSel.value) }));

    // After N changes
    const countSel = el('select', {}, [[10, tr('After 10 changes')], [25, tr('After 25 changes')],
      [50, tr('After 50 changes')], [0, tr('Ignore change count')]].map(([v, l]) =>
      el('option', { value: String(v), text: l })));
    countSel.value = String(cfg.count);
    countSel.addEventListener('change', () => save({ count: Number(countSel.value) }));

    card.append(
      el('hr', { class: 'sep' }),
      el('p', { class: 'muted', style: 'margin-bottom:10px;line-height:1.5',
        text: tr('Whichever comes first triggers the reminder.') }),
      el('div', { class: 'field' }, [el('label', { text: tr('By time') }), daysSel]),
      el('div', { class: 'field' }, [el('label', { text: tr('By activity') }), countSel])
    );

    const changes = DB.state.meta.changesSinceBackup || 0;
    const last = DB.state.meta.lastBackup;
    card.append(el('div', { class: 'muted', style: 'line-height:1.5', text:
      last ? trn(changes, '{n} change since your last backup ({date}).',
        '{n} changes since your last backup ({date}).',
        { date: new Date(last).toLocaleDateString(U.locale()) })
        : trn(changes, '{n} change since you started.', '{n} changes since you started.') }));

    card.append(
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn small ghost', text: tr('Preview reminder'), onclick: openBackupReminder })
    );
  }
}
