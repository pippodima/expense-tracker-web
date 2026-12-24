/* Settings tab. */
'use strict';

/* ======================= Settings ======================= */

/** Collapsible Settings section. Toggling only flips a class (no re-render),
    so the scroll position and any in-section search state survive. */
function settingsSection(key, icon, title, subtitle, build) {
  const open = !!ui.settings.open[key];
  const body = el('div', { class: 'sect-body' + (open ? ' show' : '') });
  const chev = el('span', { class: 'sect-chev', text: open ? '⌄' : '›' });
  const head = el('button', { class: 'sect-head' }, [
    el('span', { class: 'sect-icon', text: icon }),
    el('span', { class: 'sect-main' }, [
      el('span', { class: 'sect-title', text: title }),
      subtitle ? el('span', { class: 'sect-sub', text: subtitle }) : null
    ]),
    chev
  ]);
  head.addEventListener('click', () => {
    const nowOpen = !body.classList.contains('show');
    body.classList.toggle('show', nowOpen);
    chev.textContent = nowOpen ? '⌄' : '›';
    ui.settings.open[key] = nowOpen;
  });
  build(body);
  return el('div', { class: 'sect' }, [head, body]);
}

/** Rows that belong together, as one rounded block with hairlines between them
    (iOS grouped list). The name above is plain sentence case. */
function settingsGroup(title, rows) {
  return el('section', { class: 'set-group' }, [
    title ? el('h2', { class: 'set-group-title', text: title }) : null,
    el('div', { class: 'group-list' }, rows.filter(Boolean))
  ].filter(Boolean));
}

/** What's picked in Settings → Language: 'auto', 'en' or 'it'. */
function languageChoice() {
  const l = DB.state.meta.language;
  return l === 'en' || l === 'it' ? l : 'auto';
}

async function setLanguage(choice) {
  await DB.setMeta('language', choice);
  applyLanguage(choice);
  ui.settings.open.language = true;
  render();
}

function renderSettings() {
  const root = $('#view-settings');
  root.innerHTML = '';
  root.append(el('div', { class: 'view-title' }, [el('h1', { text: tr('Settings') })]));

  const bud = DB.state.meta.budget;
  const last = DB.state.meta.lastBackup;
  const reviewN = reviewCount();
  const S = {};

  /* ---------- How it works ----------
     The reference a first-run flow can't be: still here in six months when
     someone wonders what a trip budget actually does. First, so it's findable. */
  S.help = (settingsSection('help', '\u2753', tr('How it works'),
    tr('Budgets, trips, gestures, privacy'), (b) => {
      const topic = (title, lines) => {
        b.append(el('h3', { class: 'help-h', text: title }));
        lines.forEach((t) => b.append(el('p', { class: 'help-p muted', text: t })));
      };
      topic(tr('The daily allowance'), [
        tr('A monthly budget can be spread per day. Whatever is left is shared across the ' +
        'days still to come, so underspending today raises tomorrow and overspending ' +
        'lowers it. The big number on Home is what is left for today.'),
        tr('Set one under Settings \u2192 Budget. "Monthly cap" is the simpler alternative: ' +
        'one flat limit, no daily maths.')
      ]);
      topic(tr('Spending that should not count'), [
        tr('A car repair would flatten the daily figure for weeks, so it can be left out of ' +
        'the allowance while still counting in your balance, Net and every stat. Toggle it ' +
        'on the transaction itself, or set whole categories and note keywords under ' +
        'Budget \u2192 What\u2019s kept out.'),
        tr('When one charge is far bigger than that category usually sees, Home offers to ' +
        'leave it out for you.')
      ]);
      topic(tr('Gestures'), [
        tr('Swipe a transaction right to edit, left to delete \u2014 a short swipe reveals the ' +
        'action, a long one fires it. Deletes can be undone from the toast.'),
        tr('Any bottom sheet can be dragged downwards to dismiss, not just closed by button.')
      ]);
      topic(tr('Trips'), [
        tr('A trip is a named date range. Give it a budget and its spending comes out of that ' +
        'pot instead of your monthly one, with its own daily allowance while you are away.'),
        tr('A trip can carry a foreign currency and a rate you enter yourself: prices are typed ' +
        'in the local currency and shown back in it, while euro stays the stored amount. ' +
        'The app makes no network calls, so it cannot fetch rates for you.')
      ]);
      topic(tr('Importing'), [
        tr('Settings \u2192 Import \u2192 Import a file takes an Excel, CSV or JSON export from ' +
        'almost any bank or money app, your Wallet notifications, a yearly budget sheet or a ' +
        'backup, and works out which it is. Columns are detected from their names and their ' +
        'contents, so unnamed or unusual files usually still work \u2014 you confirm before ' +
        'anything is added.'),
        tr('If the file has its own category column, matching names are reused and the rest can ' +
        'be created in one step. Re-importing the same file is safe: duplicates are skipped, ' +
        'what you changed stays as you left it, and what you deleted stays deleted.')
      ]);
      topic(tr('Private mode'), [
        tr('The eye in the Home header blurs your balances, or every amount if you set level 2 ' +
        'in Settings. Tap a blurred figure to peek at it for a few seconds.'),
        tr('This hides numbers from someone glancing at your screen. It is not encryption.')
      ]);
      topic(tr('Your data'), [
        tr('Everything is stored on this phone and the app never makes a network request. Data ' +
        'leaves only as a file you export yourself.'),
        tr('That also means nobody else has a copy. iOS can clear website storage, so export a ' +
        'JSON backup now and then \u2014 the app will remind you.')
      ]);
      topic(tr('Adding from the Home Screen'), [
        tr('Settings \u2192 Home / Lock Screen quick-add explains how to place a button that ' +
        'opens the app straight into a new transaction.')
      ]);
    }));

  /* ---------- Budget ---------- */
  S.budget = (settingsSection('budget', '💰', tr('Budget'), budgetSummary() || tr('Not set'),
    (b) => {
      b.append(
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text: bud
          ? tr('Home shows what you can still spend today. Whatever is left is spread over ' +
            'the days remaining and rebalances as you spend.')
          : tr('Set what you can spend a day (or a month), and Home shows what\u2019s left to spend today.') }),
        el('button', { class: 'btn block primary', text: bud ? tr('Edit budget') : tr('Set a budget'),
          onclick: openBudgetSheet }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('Plan by month') +
          (plannedMonthsAhead() ? ' (' + plannedMonthsAhead() + ')' : ''), onclick: () => openPlanSheet() }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('Category limits') +
          (Object.keys(catBudgets()).length ? ' (' + Object.keys(catBudgets()).length + ')' : ''),
          onclick: openCategoryBudgetsSheet }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('What\u2019s kept out') +
          (budgetSkipCfg().categories.length + budgetSkipCfg().keywords.length
            ? ' (' + (budgetSkipCfg().categories.length + budgetSkipCfg().keywords.length) + ')'
            : ''),
          onclick: openBudgetSkipSheet })
      );
    }));

  /* ---------- Accounts: merging, and where imports go ---------- */
  const nAcct = DB.state.accounts.length;
  S.accounts = (settingsSection('accounts', '🏦', tr('Accounts'),
    trn(nAcct, '{n} account · merge, cards and apps', '{n} accounts · merge, cards and apps'), (b) => {
      b.append(
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
          tr('Two cards can share one account: send both to it, and their payments land together.') }),
        el('button', { class: 'btn block', text: tr('Where imported payments go'), onclick: openImportSourcesSheet }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('Merge two accounts'), onclick: () => openMergeAccountsSheet() }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block ghost', text: tr('See all accounts'), onclick: () => show('accounts') })
      );
    }));

  /* ---------- Categories (compact grid) ---------- */
  const nGroups = categoryGroups().length;
  S.categories = (settingsSection('categories', '🏷', tr('Categories'),
    tr('{n} total', { n: DB.state.categories.length }) +
      (nGroups ? ' · ' + trn(nGroups, '{n} group', '{n} groups') : '') +
      ' · ' + trn(DB.state.rules.length, '{n} rule', '{n} rules'), (b) => {
      const counts = new Map();
      DB.state.transactions.forEach((t) =>
        counts.set(t.categoryId, (counts.get(t.categoryId) || 0) + 1));
      const cell = (c) => el('button', { class: 'cat-cell', onclick: () => openCategorySheet(c) }, [
        el('span', { class: 'cat-cell-icon', text: c.icon,
          style: 'background:' + U.tintOf(c.color) }),
        el('span', { class: 'cat-cell-main' }, [
          el('span', { class: 'cat-cell-name', text: c.name }),
          el('span', { class: 'cat-cell-count', text: tr('{n} tx', { n: counts.get(c.id) || 0 }) })
        ])
      ]);
      const byUse = (a, b2) => (counts.get(b2.id) || 0) - (counts.get(a.id) || 0);
      if (hasGroups()) {
        // One heading per group, ungrouped last; most used first inside each
        groupSections(DB.state.categories).forEach(({ group, cats }) => {
          b.append(el('div', { class: 'group-head' }, [
            el('span', { text: group ? group.icon + ' ' + group.name : tr('Not grouped') }),
            el('span', { class: 'muted', text: String(cats.length) })
          ]), el('div', { class: 'cat-grid' }, [...cats].sort(byUse).map(cell)));
        });
      } else {
        b.append(el('div', { class: 'cat-grid' }, [...DB.state.categories].sort(byUse).map(cell)));
      }
      b.append(el('div', { class: 'spacer' }),
        el('div', { class: 'field-row' }, [
          el('button', { class: 'btn', style: 'flex:1', text: tr('+ Add category'),
            onclick: () => openCategorySheet(null) }),
          el('button', { class: 'btn', style: 'flex:1', text: nGroups ? tr('Groups ({n})', { n: nGroups }) : tr('Groups…'),
            onclick: openGroupsSheet })
        ]),
        el('button', { class: 'set-link', onclick: openRulesSheet }, [
          el('span', { class: 's-main' }, [
            el('span', { text: tr('Category rules') }),
            el('span', { class: 's-sub', text: tr('A note or imported description that matches ' +
              'gets its category automatically.') })
          ]),
          el('span', { class: 's-val', text: String(DB.state.rules.length) }),
          el('span', { class: 's-chev', text: '›' })
        ]));
    }));

  /* ---------- Import (bank sync + CSV) ---------- */
  S.import = (settingsSection('import', '📥', tr('Import'),
    reviewN > 0 ? tr('{n} waiting in Review', { n: reviewN }) : tr('Bank exports · Wallet · Excel · CSV'), (b) => {
      const walletAt = DB.state.meta.walletImportedAt;
      // Native append() prints a null as the text "null", so absent parts are filtered
      b.append(...[
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
          tr('A bank or card export, your Wallet notifications, a yearly budget sheet or a ' +
          'backup, as Excel, CSV or JSON. The app works out what the file is, and ' +
          'importing the same file again never makes duplicates.') }),
        el('button', { class: 'btn block primary', text: tr('Import a file'), onclick: importAnyFile }),
        walletAt ? el('p', { class: 'muted', style: 'margin-top:8px', text:
          tr('Wallet notifications last imported {date}. The sync button on Home does it in one tap.',
            { date: new Date(walletAt).toLocaleDateString(U.locale(), { day: 'numeric', month: 'short' }) }) }) : null,
        el('button', { class: 'btn block ghost', text: tr('What can I import?'), onclick: openImportHelp })
      ].filter(Boolean));
      if (reviewN > 0) {
        b.append(el('div', { class: 'spacer' }),
          el('button', { class: 'btn block', text: tr('Review queue ({n})', { n: reviewN }),
            onclick: openReviewSheet }));
      }
      if (DB.state.presets.length) {
        b.append(el('div', { class: 'muted', style: 'margin-top:10px', text: tr('Saved presets:') }));
        DB.state.presets.forEach((p) => {
          b.append(el('div', { class: 'set-row' }, [
            el('span', { class: 's-main', text: p.name }),
            el('button', { class: 'btn small ghost', text: tr('Delete'),
              onclick: async () => { await DB.del('presets', p.id); renderSettings(); } })
          ]));
        });
      }
    }));

  /* ---------- Backup ----------
     The two things people come here for, export and restore, are up front. Snapshots,
     encryption, file naming, reminders and file auto-save sit behind More options. */
  const snapAt = DB.state.meta.lastSnapshotAt;
  const stamp = (t) => new Date(t).toLocaleString(U.locale(), {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  S.backup = (settingsSection('backup', '💾', tr('Backup'),
    snapAt ? tr('Auto-saved {date}', { date: stamp(snapAt) })
      : (last ? tr('Last export: {date}', { date: new Date(last).toLocaleDateString(U.locale()) })
        : tr('No backup yet')),
    (b) => {
      b.append(
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
          (snapAt ? tr('Saved on this phone {date}.', { date: stamp(snapAt) }) + ' ' : '') +
          (last ? tr('Last file exported {date}.', { date: new Date(last).toLocaleDateString(U.locale()) })
            : tr('No file exported yet.')) + ' ' +
          tr('Copies on this phone can\u2019t survive losing it, so export a file now and then.') }),
        el('button', { class: 'btn block primary', text: tr('Export backup'), onclick: exportJSON }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('Restore a backup'), onclick: importJSON }),
        el('button', { class: 'btn block ghost', style: 'margin-top:6px', text: tr('More options'),
          onclick: openBackupOptionsSheet })
      );
    }));

  /* ---------- Trips ---------- */
  const ts = tripSettings();
  const tripCount = (DB.state.meta.trips || []).length;
  S.trips = (settingsSection('trips', '✈️', tr('Trips'),
    trn(tripCount, '{n} saved|trip', '{n} saved|trips'), (b) => {
      const tg = el('input', { type: 'checkbox' });
      tg.checked = ts.excludeFromStats;
      tg.addEventListener('change', async () => {
        await DB.setMeta('tripSettings', Object.assign({}, ts, { excludeFromStats: tg.checked }));
        ui.settings.open.trips = true; render();
      });
      b.append(
        el('label', { class: 'switch-row' }, [
          el('div', { class: 's-main' }, [
            el('div', { text: tr('Keep trips out of monthly stats') }),
            el('div', { class: 's-sub', text:
              tr('Charts and averages ignore trip spending, so a holiday doesn’t skew your baseline.') })
          ]),
          tg
        ]),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-top:10px', text:
          tr('Confirmed subscriptions charged during a trip always count as normal spending. ' +
          'Give a trip its own budget (in the Trips tab) and its spending also leaves your ' +
          'monthly budget — otherwise the money still comes out of it.') }),
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('Open trips'),
          onclick: () => { ui.stats.view = 'trips'; show('stats'); } })
      );
    }));

  /* ---------- Language ---------- */
  const lang = languageChoice();
  const LANGS = [['auto', tr('Automatic|language')], ['en', 'English'], ['it', 'Italiano']];
  S.language = (settingsSection('language', '🌐', tr('Language'),
    LANGS.find(([k]) => k === lang)[1], (b) => {
      b.append(
        el('div', { class: 'seg' }, LANGS.map(([k, label]) => el('button', {
          class: k === lang ? 'active' : '', text: label, onclick: () => setLanguage(k) }))),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-top:10px', text:
          tr('Automatic follows your phone. Your categories, accounts and notes keep the names you gave them.') })
      );
    }));

  /* ---------- Private mode ---------- */
  const pv = privacyCfg();
  S.privacy = (settingsSection('privacy', '👁', tr('Private mode'),
    pv.on ? (pv.level === 'all' ? tr('All amounts hidden') : tr('Balances hidden')) : tr('Off'), (b) => {
      b.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
        tr('Blurs the figures that reveal how much money you have, so a glance over your ' +
        'shoulder shows nothing. Tap any blurred number to peek at it for a few seconds.') }));

      const onToggle = el('input', { type: 'checkbox' });
      onToggle.checked = pv.on;
      onToggle.addEventListener('change', async () => {
        await setPrivacy({ on: onToggle.checked });
        ui.settings.open.privacy = true; render();
      });
      b.append(el('label', { class: 'switch-row' }, [
        el('div', { class: 's-main' }, [
          el('div', { text: tr('Hide amounts') }),
          el('div', { class: 's-sub', text: tr('Also toggleable from the eye button on Home.') })
        ]),
        onToggle
      ]));

      const lvl = el('select', {}, [
        el('option', { value: 'balances', text: tr('Balances, income and net') }),
        el('option', { value: 'all', text: tr('Every amount, including transactions') })
      ]);
      lvl.value = pv.level;
      lvl.addEventListener('change', async () => {
        await setPrivacy({ level: lvl.value });
        ui.settings.open.privacy = true; render();
      });

      const autoToggle = el('input', { type: 'checkbox' });
      autoToggle.checked = pv.auto;
      autoToggle.addEventListener('change', async () => {
        await setPrivacy({ auto: autoToggle.checked });
        ui.settings.open.privacy = true; render();
      });

      b.append(
        el('hr', { class: 'sep' }),
        el('div', { class: 'field' }, [el('label', { text: tr('What to hide') }), lvl]),
        el('label', { class: 'switch-row' }, [
          el('div', { class: 's-main' }, [
            el('div', { text: tr('Re-hide when I close the app') }),
            el('div', { class: 's-sub', text: tr('Turns hiding back on every time you leave.') })
          ]),
          autoToggle
        ]),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-top:10px', text:
          tr('Your daily allowance stays visible either way — it says nothing about your ' +
          'balance. This hides figures on screen; it is not encryption.') })
      );
    }));

  /* ---------- Quick-add ---------- */
  const stepList = (items) =>
    el('ol', { class: 'howto-steps' }, items.map((t) => el('li', { html: t })));
  S.quickadd = (settingsSection('quickadd', '📲', tr('Home / Lock Screen quick-add'),
    tr('One-tap “Add expense” button'), (b) => {
      b.append(
        el('p', { class: 'muted', style: 'line-height:1.5', text:
          tr('Opens straight into a new transaction. iOS can’t set this up automatically, so pick the spot you want:') }),
        el('button', { class: 'btn block', style: 'margin-top:12px', text: tr('Copy quick-add link'),
          onclick: copyAddLink }),
        el('hr', { class: 'sep' }),
        el('div', { class: 'howto' }, [
          el('div', { class: 'howto-title', text: tr('🏠 Home Screen — no Shortcut needed') }),
          stepList([
            tr('Copy the link above, then open <strong>Safari</strong> and paste it into the address bar and go.'),
            tr('Tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>.'),
            tr('Name it “Add expense” and tap <strong>Add</strong>.')
          ]),
          el('div', { class: 'muted', style: 'line-height:1.5', text:
            tr('That icon opens the app right on the new-transaction form — and shares the same data as your main icon. (Do this in Safari, not inside the installed app.)') })
        ]),
        el('hr', { class: 'sep' }),
        el('div', { class: 'howto' }, [
          el('div', { class: 'howto-title', text: tr('🔒 Lock Screen — needs a Shortcut') }),
          stepList([
            tr('Open the <strong>Shortcuts</strong> app → tap <strong>+</strong> → <strong>Add Action</strong> → search <strong>“Open URLs”</strong>.'),
            tr('Paste the quick-add link into it, then name the shortcut “Add expense”.'),
            tr('Touch and hold your Lock Screen → <strong>Customise</strong> → add a <strong>Shortcuts</strong> widget → pick “Add expense”.')
          ]),
          el('div', { class: 'muted', style: 'line-height:1.5', text:
            tr('The Lock Screen only accepts widgets, so this one spot needs a Shortcut wrapping the link. A website can’t create the Shortcut for you — this is the one-time manual setup.') })
        ])
      );
    }));

  /* ---------- Delete all data: a red row on its own, no "Danger zone" card ---------- */
  const wipe = el('button', { class: 'set-danger', text: tr('Delete all data'),
    onclick: async () => {
      const n = DB.state.transactions.length;
      if (!(await confirmSheet(
        trn(n, 'Permanently delete everything on this device ({n} transaction, all accounts, categories and rules)? ' +
          'Automatic snapshots are deleted too, so export a backup first if you might need it.',
        'Permanently delete everything on this device ({n} transactions, all accounts, categories and rules)? ' +
          'Automatic snapshots are deleted too, so export a backup first if you might need it.'),
        tr('Delete everything'), true))) return;
      if (!(await confirmSheet(tr('Really delete all data? There is no undo.'), tr('Yes, delete it all'), true))) return;
      DB.onWrite = null;          // don't re-snapshot the wiped state
      await DB.wipeAll();
      location.reload();
    } });

  root.append(
    settingsGroup(tr('Money'), [S.budget, S.accounts, S.categories, S.trips]),
    settingsGroup(tr('Data'), [S.import, S.backup]),
    settingsGroup(tr('App'), [S.language, S.privacy, S.quickadd, S.help]),
    settingsGroup(null, [wipe])
  );

  /* Which build is actually running. Without this there is no way to tell a missing
     feature from a stale cached copy — the question that costs the most time. The
     name comes from the service worker's own cache, so it reflects what is really
     installed rather than what this file claims. */
  const foot = el('p', {
    class: 'muted', style: 'text-align:center;padding:8px 0 20px',
    text: tr('Expense Tracker · offline PWA · data stays on your device')
  });
  root.append(foot);
  if (redrawRulesSheet) redrawRulesSheet();
  if (window.caches && caches.keys) {
    caches.keys().then((keys) => {
      const mine = keys.filter((k) => k.startsWith('expense-tracker-v')).sort();
      if (mine.length) foot.textContent += ' · ' + mine[mine.length - 1].replace('expense-tracker-', '');
    }).catch(() => {});
  }
}

/* ---------- Category rules (a sheet opened from Categories) ---------- */
let redrawRulesSheet = null;

/** Searchable rules, grouped by category, biggest group first. */
function openRulesSheet() {
  openSheet(tr('Category rules'), (b) => {
    b.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
      tr('When a note or imported description matches, the category is applied automatically.') }));

    const search = el('input', { class: 'searchbox', type: 'search',
      placeholder: tr('Search rules or categories…'), value: ui.settings.ruleQuery });
    const listWrap = el('div');

    const drawRules = () => {
      const q = ui.settings.ruleQuery.trim().toLowerCase();
      listWrap.innerHTML = '';
      const matches = DB.state.rules.filter((r) => {
        if (!q) return true;
        const cat = DB.category(r.categoryId);
        return (r.keyword || '').toLowerCase().includes(q) ||
          (cat ? cat.name.toLowerCase().includes(q) : false);
      });
      if (!matches.length) {
        listWrap.append(el('div', { class: 'empty', html: DB.state.rules.length
          ? '<span class="big">🔍</span>' + tr('No rules match')
          : '<span class="big">⚡</span>' + tr('No rules yet') }));
        return;
      }
      // Group by category, biggest group first
      const groups = new Map();
      matches.forEach((r) => {
        if (!groups.has(r.categoryId)) groups.set(r.categoryId, []);
        groups.get(r.categoryId).push(r);
      });
      [...groups.entries()]
        .sort((a, b2) => b2[1].length - a[1].length)
        .forEach(([catId, rules]) => {
          const cat = DB.category(catId);
          // Searching auto-expands so matches are visible without extra taps.
          const open = !!q || !!ui.settings.ruleGroups[catId];
          const sub = el('div', { class: 'rule-sub' + (open ? ' show' : '') });
          const chev = el('span', { class: 'place-chev', text: open ? '⌄' : '›' });
          const head = el('button', { class: 'rule-group-head' }, [
            el('span', { class: 'cat-cell-icon', text: cat ? cat.icon : '❓',
              style: 'background:' + U.tintOf(cat ? cat.color : 'blue') }),
            el('span', { class: 'rule-group-name', text: cat ? cat.name : tr('Unknown category') }),
            el('span', { class: 'rule-group-count', text: String(rules.length) }),
            chev
          ]);
          head.addEventListener('click', () => {
            const nowOpen = !sub.classList.contains('show');
            sub.classList.toggle('show', nowOpen);
            chev.textContent = nowOpen ? '⌄' : '›';
            ui.settings.ruleGroups[catId] = nowOpen;
          });
          rules.forEach((r) => {
            sub.append(el('button', { class: 'rule-row', onclick: () => openRuleSheet(r) }, [
              el('span', { class: 'rule-kw', text: r.keyword }),
              r.regex ? el('span', { class: 'rule-badge', text: 'regex' }) : null,
              el('span', { class: 's-chev', text: '›' })
            ]));
          });
          listWrap.append(el('div', { class: 'rule-group' }, [head, sub]));
        });
    };

    let deb;
    search.addEventListener('input', () => {
      clearTimeout(deb);
      deb = setTimeout(() => { ui.settings.ruleQuery = search.value; drawRules(); }, 120);
    });
    drawRules();
    // Saving or deleting a rule re-renders Settings; this keeps the open list in step
    redrawRulesSheet = () => {
      if (!document.body.contains(listWrap)) { redrawRulesSheet = null; return; }
      drawRules();
    };
    b.append(search, listWrap, el('div', { class: 'spacer' }),
      el('button', { class: 'btn block', text: tr('+ Add rule'), onclick: () => openRuleSheet(null) }));
  }, { tall: true });
}

/* ---------- Backup → More options ---------- */
function openBackupOptionsSheet() {
  openSheet(tr('Backup options'), (b) => {
    const draw = () => {
      b.innerHTML = '';
      const last = DB.state.meta.lastBackup;
      const snapAt = DB.state.meta.lastSnapshotAt;
      const after = () => { draw(); renderSettings(); };

      /* --- snapshots on this phone --- */
      b.append(el('div', { class: 'sub-title', text: tr('Snapshots on this phone') }));
      const auto = autosaveCfg();
      const snapToggle = el('input', { type: 'checkbox' });
      snapToggle.checked = auto.snapshots;
      snapToggle.addEventListener('change', async () => {
        await DB.setMeta('autosave', Object.assign({}, auto, { snapshots: snapToggle.checked }));
        if (snapToggle.checked) await runAutosave('enable');
        after();
      });
      b.append(el('label', { class: 'switch-row' }, [
        el('div', { class: 's-main' }, [
          el('div', { text: tr('Save a snapshot automatically') }),
          el('div', { class: 's-sub', text:
            tr('A full copy after every change and when you close the app.') })
        ]),
        snapToggle
      ]));
      b.append(el('p', { class: 'muted', style: 'line-height:1.5;margin:6px 0 10px', text:
        snapAt ? tr('Last snapshot: {date} · keeping the latest, one a day for a week and one a week for a month.',
          { date: new Date(snapAt).toLocaleString(U.locale()) })
          : tr('No snapshot yet — one is taken shortly after your next change.') }));
      b.append(el('button', { class: 'btn block', text: tr('Restore a snapshot'),
        onclick: openSnapshotsSheet }));

      /* --- encrypted export --- */
      b.append(el('hr', { class: 'sep' }),
        el('div', { class: 'sub-title', text: tr('Encrypted export') }),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
          tr('Safe to keep in iCloud or email, but the password is never stored: forget it and ' +
          'the backup is gone for good.') }),
        el('button', { class: 'btn block', text: tr('Export encrypted'), onclick: exportEncrypted }));

      /* --- file naming --- */
      const dated = el('input', { type: 'checkbox' });
      dated.checked = exportNaming() === 'dated';
      dated.addEventListener('change', async () => {
        await DB.setMeta('exportNaming', dated.checked ? 'dated' : 'fixed');
        after();
      });
      b.append(el('hr', { class: 'sep' }),
        el('div', { class: 'sub-title', text: tr('File name') }),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
          tr('Exports are called “{file}”.', { file: exportName('expense-tracker-backup', 'json') }) + ' ' +
          (U.wantsShare()
            ? tr('Choose Save to Files and pick the same folder every time — because the name ' +
              'never changes, iOS offers Replace instead of leaving you another copy.')
            : tr('Keeping the name fixed means each export overwrites the last one instead of ' +
              'piling up a new file.')) }),
        el('label', { class: 'switch-row' }, [
          el('div', { class: 's-main' }, [
            el('div', { text: tr('Add the date to the file name') }),
            el('div', { class: 's-sub', text:
              tr('On: every export is a separate, dated file. Off: one file you keep replacing.') })
          ]),
          dated
        ]),
        el('hr', { class: 'sep' })
      );

      /* --- reminders --- */
      reminderSettingsBody(b, after);

      /* --- linked file: desktop Chrome/Edge only, so not shown at all on iPhone --- */
      if (fsSupported()) {
        const linked = DB.state.meta.autosaveFile;
        b.append(el('hr', { class: 'sep' }),
          el('div', { class: 'sub-title', text: tr('Auto-save to a file') }));
        if (linked) {
          b.append(
            el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
              tr('Every change is written to “{file}” automatically.', { file: linked.name }) }),
            el('button', { class: 'btn block', text: tr('Re-enable after restart'),
              onclick: reauthorizeFile }),
            el('div', { class: 'spacer' }),
            el('button', { class: 'btn block ghost', text: tr('Unlink file'),
              onclick: async () => { await unlinkBackupFile(); after(); } })
          );
        } else {
          b.append(
            el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
              tr('Pick a file once — the app then overwrites it silently on every change.') }),
            el('button', { class: 'btn block primary', text: tr('Link a backup file'),
              onclick: async () => { await linkBackupFile(); after(); } })
          );
        }
      }
      if (last) b.append(el('p', { class: 'muted', style: 'margin-top:14px', text:
        tr('Last file exported {date}.', { date: new Date(last).toLocaleDateString(U.locale()) }) }));
    };
    draw();
  }, { tall: true });
}
