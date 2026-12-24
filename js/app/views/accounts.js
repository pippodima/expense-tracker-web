/* Accounts tab: account types, balances, the account and reconcile sheets. */
'use strict';

// Labels in English here, translated by acctLabel() when drawn
const ACCOUNT_TYPES = [
  ['checking', 'Checking', '🏦'],
  ['savings', 'Savings', '🐖'],
  ['cash', 'Cash', '💶'],
  ['credit', 'Credit card', '💳']
];
const acctIcon = (type) => (ACCOUNT_TYPES.find(([t]) => t === type) || ACCOUNT_TYPES[0])[2];
const acctLabel = (type) => tr((ACCOUNT_TYPES.find(([t]) => t === type) || ACCOUNT_TYPES[0])[1]);

/* ======================= Accounts ======================= */

function renderAccounts() {
  const root = $('#view-accounts');
  root.innerHTML = '';
  root.append(el('div', { class: 'view-title' }, [
    el('h1', { text: tr('Accounts') }),
    el('button', { class: 'btn small', text: tr('+ Add'), onclick: () => openAccountSheet(null) })
  ]));

  const total = DB.totalBalance();
  root.append(el('div', { class: 'tiles' }, [
    el('div', { class: 'tile wide' }, [
      el('div', { class: 't-label', text: tr('Combined balance') }),
      el('div', { class: 't-value ' + (total < 0 ? 'neg' : ''), text: fmtEUR(total) })
    ])
  ]));

  if (DB.state.accounts.length === 0) {
    root.append(el('div', { class: 'empty', html: '<span class="big">🏦</span>' + tr('No accounts yet') }));
    return;
  }
  DB.state.accounts.forEach((a) => {
    const bal = DB.accountBalance(a.id);
    const n = DB.state.transactions.filter((t) => t.accountId === a.id).length;
    root.append(el('button', { class: 'acct-row', onclick: () => openAccountSheet(a) }, [
      el('span', { class: 'a-icon', text: acctIcon(a.type) }),
      el('span', { class: 'a-main' }, [
        el('div', { class: 'a-name', text: a.name }),
        el('div', { class: 'a-type', text: acctLabel(a.type) + ' · ' + trn(n, '{n} transaction', '{n} transactions') })
      ]),
      el('span', { class: 'a-bal' + (bal < 0 ? ' neg' : ''), text: fmtEUR(bal) })
    ]));
  });
}

function openAccountSheet(existing) {
  const draft = existing ? { ...existing } :
    { id: null, name: '', type: 'checking', startingBalance: 0 };
  openSheet(existing ? tr('Edit account') : tr('New account'), (body, api) => {
    const name = el('input', { type: 'text', placeholder: tr('e.g. Revolut'), value: draft.name });
    const type = el('select', {}, ACCOUNT_TYPES.map(([v, , ic]) =>
      el('option', { value: v, text: ic + ' ' + acctLabel(v) })));
    type.value = draft.type;
    const start = el('input', {
      type: 'text', inputmode: 'decimal', placeholder: '0,00',
      value: existing ? String(draft.startingBalance).replace('.', ',') : ''
    });
    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('Name') }), name]),
      el('div', { class: 'field' }, [el('label', { text: tr('Type') }), type]),
      el('div', { class: 'field' }, [el('label', { text: tr('Starting balance (€)') }), start]),
      el('button', {
        class: 'btn block primary', text: existing ? tr('Save changes') : tr('Add account'),
        onclick: async () => {
          if (!name.value.trim()) return toast(tr('Enter a name'));
          draft.name = name.value.trim();
          draft.type = type.value;
          draft.startingBalance = CSV.parseAmount(start.value) || 0;
          await DB.put('accounts', draft);
          api.close(); render();
        }
      })
    );
    if (existing) {
      body.append(
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block', text: tr('Reconcile balance'),
          onclick: () => { api.close(); openReconcileSheet(existing); } })
      );
      if (DB.state.accounts.length > 1) {
        body.append(
          el('div', { class: 'spacer' }),
          el('button', { class: 'btn block', text: tr('Merge into another account'),
            onclick: () => { api.close(); openMergeAccountsSheet(existing.id); } })
        );
      }
      const n = DB.state.transactions.filter((t) => t.accountId === existing.id).length;
      body.append(
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn block danger', text: tr('Delete account'),
          onclick: async () => {
            const msg = n > 0
              ? trn(n, 'Delete "{name}" and its {n} transaction? This cannot be undone.',
                'Delete "{name}" and its {n} transactions? This cannot be undone.', { name: existing.name })
              : tr('Delete "{name}"?', { name: existing.name });
            if (!(await confirmSheet(msg, tr('Delete'), true))) return;
            await deleteTransactions(DB.state.transactions.filter((t) => t.accountId === existing.id));
            await DB.del('accounts', existing.id);
            await bumpChanges(Math.max(1, n));
            api.close(); toast(tr('Account deleted')); render();
          }
        })
      );
    }
  });
}

/** Move everything from one account into another and remove the first. What's imported for
    it from now on follows, whichever app or card it comes from. Returns an undo. */
async function mergeAccounts(fromId, toId) {
  const from = DB.account(fromId), to = DB.account(toId);
  if (!from || !to || from === to) return null;
  const mine = DB.state.transactions.filter((t) => t.accountId === fromId || t.toAccountId === fromId);
  const swap = (id) => (id === fromId ? toId : id);
  const moved = [], inside = [];
  for (const t of mine) {
    const o = { ...t, accountId: swap(t.accountId) };
    if (t.toAccountId) o.toAccountId = swap(t.toAccountId);
    // A transfer between the two moves nothing once they're one account
    if (t.type === 'transfer' && o.accountId === o.toAccountId) inside.push(t); else moved.push(o);
  }
  const meta = DB.state.meta;
  const before = { map: meta.bankAccountMap || {}, cash: meta.withdrawalSettings };
  const cents = (n) => Math.round((Number(n) || 0) * 100);
  if (moved.length) await DB.bulkPut('transactions', moved);
  if (inside.length) await deleteTransactions(inside);
  // Together, so that stopping after this and trying again doesn't add the balance twice
  await DB.bulkPut('accounts', [
    { ...to, startingBalance: (cents(to.startingBalance) + cents(from.startingBalance)) / 100 },
    { ...from, startingBalance: 0 }]);
  await DB.setMeta('bankAccountMap', Object.fromEntries(
    Object.entries(before.map).map(([k, id]) => [k, swap(id)])));
  if (before.cash && before.cash.toAccountId === fromId) {
    await DB.setMeta('withdrawalSettings', { ...before.cash, toAccountId: toId });
  }
  if (ui.tx.accountId === fromId) ui.tx.accountId = toId;
  await DB.del('accounts', fromId);
  await bumpChanges(Math.max(1, mine.length));
  return async () => {
    await DB.bulkPut('accounts', [from, to]);
    await restoreTransactions(mine);
    await DB.setMeta('bankAccountMap', before.map);
    if (before.cash) await DB.setMeta('withdrawalSettings', before.cash);
    await bumpChanges(Math.max(1, mine.length));
  };
}

function openMergeAccountsSheet(fromId) {
  if (DB.state.accounts.length < 2) return toast(tr('You need two accounts to merge'));
  openSheet(tr('Merge accounts'), (body, api) => {
    const pick = (id) => {
      const sel = el('select', {}, DB.state.accounts.map((a) =>
        el('option', { value: a.id, text: acctIcon(a.type) + ' ' + a.name })));
      sel.value = id;
      sel.addEventListener('change', sync);
      return sel;
    };
    const what = el('p', { class: 'muted', style: 'line-height:1.5;margin:4px 0 14px' });
    const from = pick(fromId || DB.state.accounts[1].id);
    const to = pick((DB.state.accounts.find((a) => a.id !== from.value) || {}).id);
    const go = el('button', { class: 'btn block primary', text: tr('Merge'), onclick: async () => {
      const a = DB.account(from.value), b = DB.account(to.value);
      if (a === b) return toast(tr('Pick two different accounts'));
      const undo = await mergeAccounts(a.id, b.id);
      api.close(); render();
      toastUndo(tr('Merged into {name}', { name: b.name }), async () => { await undo(); render(); });
    } });
    function sync() {
      const a = DB.account(from.value), b = DB.account(to.value);
      go.disabled = a === b;
      if (a === b) { what.textContent = tr('Pick two different accounts.'); return; }
      const txs = DB.state.transactions.filter((t) => t.accountId === a.id || t.toAccountId === a.id);
      const inside = txs.filter((t) => t.type === 'transfer' && [t.accountId, t.toAccountId].includes(b.id)).length;
      const names = { from: a.name, to: b.name };
      what.textContent = [
        trn(txs.length - inside,
          'Moves {n} transaction and the starting balance to {to}, and removes {from}.',
          'Moves {n} transactions and the starting balance to {to}, and removes {from}.', names),
        inside ? trn(inside, '{n} transfer between the two is removed: it’s one account now.',
          '{n} transfers between the two are removed: it’s one account now.') : null,
        tr('What you import for {from} goes to {to} from now on.', names)
      ].filter(Boolean).join(' ');
    }
    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('Move everything from') }), from]),
      el('div', { class: 'field' }, [el('label', { text: tr('Into') }), to]),
      what, go);
    sync();
  });
}

/** Every app, card and bank that has been imported, and the account its payments go to.
    Two cards on the same account is just two rows with the same choice. */
function importSources() {
  const map = DB.state.meta.bankAccountMap || {}, cards = DB.state.meta.notifCards || {};
  const names = DB.state.meta.importNames || {};
  const kinds = { app: tr('App notifications'), card: tr('Card in Wallet'), wallet: tr('Apple Wallet card') };
  return [...new Set(Object.keys(map).concat(Object.keys(cards)))]
    .filter((k) => cards[k] || DB.account(map[k]))
    .filter((k) => !(k.startsWith('app:') && Notify.isWalletApp(k.slice(4))))
    .map((key) => {
      const [kind, rest] = kinds[key.split(':')[0]] ? [key.split(':')[0], key.slice(key.indexOf(':') + 1)] : [];
      return { key, value: cards[key] || map[key], kind: kinds[kind] || tr('Bank statement'),
        name: names[key] || (rest ? rest.charAt(0).toUpperCase() + rest.slice(1) : tr('Bank …{digits}', { digits: key.slice(-4) })) };
    });
}

function openImportSourcesSheet() {
  openSheet(tr('Where imported payments go'), (body) => {
    const draw = () => {
      body.innerHTML = '';
      const list = importSources();
      if (!list.length) {
        body.append(el('p', { class: 'muted', style: 'line-height:1.5', text:
          tr('Nothing yet. Once you import your notifications or a statement, each app and card ' +
          'shows up here, and you choose the account it goes to.') }));
        return;
      }
      body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
        tr('Pick the same account for two cards to keep them together. This is for what you import ' +
        'from now on; to move what’s already here too, merge the accounts.') }));
      const apps = knownApps();
      list.forEach((s) => {
        const sel = el('select', {}, sourceOptions(s.key, s.name, apps));
        sel.value = s.value;
        sel.addEventListener('change', async () => {
          await placeSource(s.key, s.name, sel.value);
          await bumpChanges(1);
          draw(); render();
          toast(tr('{name}: saved', { name: s.name }));
        });
        body.append(el('div', { class: 'field' }, [
          el('label', { text: s.name + ' · ' + s.kind }), sel]));
      });
    };
    draw();
  });
}

/** Cash drifts when you don't log every small purchase. Enter what you really
    have and the difference is booked as one adjustment, so the account stops
    lying without you having to remember each coffee. */
function openReconcileSheet(acct) {
  const current = DB.accountBalance(acct.id);
  openSheet(tr('Reconcile {name}', { name: acct.name }), (body, api) => {
    const actual = el('input', { type: 'text', inputmode: 'decimal',
      placeholder: current.toFixed(2).replace('.', ',') });
    const diffLine = el('p', { class: 'muted', style: 'line-height:1.5;margin:10px 0' });
    const catSel = el('select', {}, orderedCategories().map((c) =>
      el('option', { value: c.id, text: c.icon + ' ' + c.name })));
    const catField = el('div', { class: 'field' },
      [el('label', { text: tr('Book the difference as') }), catSel]);

    const update = () => {
      const v = CSV.parseAmount(actual.value);
      if (v == null) { diffLine.textContent = ''; catField.style.display = 'none'; return; }
      const diff = Math.round((current - v) * 100) / 100;
      catField.style.display = diff > 0 ? '' : 'none';
      diffLine.textContent = diff > 0
        ? tr('You have {amount} less than recorded — that becomes one expense.', { amount: fmtEUR(diff) })
        : diff < 0
          ? tr('You have {amount} more than recorded — that becomes income.', { amount: fmtEUR(-diff) })
          : tr('Everything already matches.');
    };
    actual.addEventListener('input', update);

    body.append(
      el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
        tr('Recorded balance is {amount}. Enter what you actually have and ' +
        'the gap (untracked spending) is recorded in one go.', { amount: fmtEUR(current) }) }),
      el('div', { class: 'field' }, [el('label', { text: tr('Actual balance (€)') }), actual]),
      diffLine, catField,
      el('button', { class: 'btn block primary', text: tr('Adjust'), onclick: async () => {
        const v = CSV.parseAmount(actual.value);
        if (v == null) return toast(tr('Enter the actual balance'));
        const diff = Math.round((current - v) * 100) / 100;
        if (diff === 0) { api.close(); return toast(tr('Already up to date')); }
        await DB.put('transactions', {
          id: null, date: U.todayISO(), amount: Math.abs(diff),
          type: diff > 0 ? 'expense' : 'income',
          categoryId: diff > 0 ? catSel.value
            : (roleCat('other') || DB.state.categories[0]).id,
          accountId: acct.id,
          note: diff > 0 ? tr('Cash spending (reconciled)') : tr('Cash adjustment (reconciled)')
        });
        await bumpChanges(1);
        api.close(); toast(tr('Balance reconciled')); render();
      } })
    );
    update();
    setTimeout(() => actual.focus(), 320);
  });
}
