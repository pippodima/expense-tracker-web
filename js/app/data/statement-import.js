/* Statement file import: Wallet / bank notification logs and bank-sync files. */
'use strict';

/* ======================= Statement file import ======================= */

/** The Wallet notification log (see js/wallet.js). The file only grows, so the whole
    thing is re-read every time and the externalId upsert keeps it idempotent. */
function importWalletNotifications() {
  pickFile('.txt,text/plain', (text) =>
    Notify.looksLikeLog(text) ? handleNotifyText(text) : handleWalletText(text));
}

async function handleWalletText(text) {
  const { rows, foreign, broken, ignored, merged } = Wallet.parse(text);
  if (!rows.length) {
    return toast(foreign ? tr('Only foreign-currency payments in this file')
      : tr('No Wallet payments found in this file'));
  }
  const { map, created } = await walletAccountMap(rows);
  const notes = [];
  if (created.length) {
    notes.push(trn(created.length, 'New account: {names} — created for a card seen for the first time.',
      'New accounts: {names} — created for a card seen for the first time.', { names: created.join(', ') }));
  }
  if (foreign) {
    notes.push(trn(foreign, '{n} payment in another currency skipped — add it by hand.',
      '{n} payments in another currency skipped — add them by hand.'));
  }
  if (broken) notes.push(trn(broken, '{n} incomplete notification ignored.', '{n} incomplete notifications ignored.'));
  if (ignored) {
    notes.push(trn(ignored,
      "{n} notification that wasn't a payment skipped (stamps, passes, payment approval requests…).",
      "{n} notifications that weren't payments skipped (stamps, passes, payment approval requests…)."));
  }
  if (merged) {
    notes.push(trn(merged,
      '{n} repeat notification for a payment already counted (Wallet + bank app) merged into one.',
      '{n} repeat notifications for a payment already counted (Wallet + bank app) merged into one.'));
  }
  await DB.setNote('walletImportedAt', Date.now());
  await applyBankSync({ kind: 'bank-sync', title: tr('Wallet payments imported'),
    transactions: rows, summaryNotes: notes, again: () => handleWalletText(text) }, map);
}

/** A MacroDroid notification log (see js/notify.js). Like the Wallet log it only grows,
    so it's re-read whole; your answers in Review (meta.notifPairs) and about whose card is
    whose (meta.notifCards) steer the merging. */
async function handleNotifyText(text) {
  const read = () => {
    // An account that's gone no longer places anything: it's asked about again
    const accounts = {};
    for (const [k, id] of Object.entries(DB.state.meta.bankAccountMap || {})) {
      if (DB.account(id)) accounts[k] = id;
    }
    return Notify.parse(text, DB.state.meta.notifPairs || {},
      { links: DB.state.meta.notifCards || {}, accounts });
  };
  const first = read();
  if (!first.rows.length) return toast(tr('No payments found in this file'));
  const unknown = await matchSourcesByName(first.rows);
  const finish = () => finishNotifyImport(read(), () => handleNotifyText(text));
  if (unknown.length) return openSourcesSheet(unknown, first.hints, finish);
  await finish();
}

/** Everything in the log now has an account: add the payments, queue the questions. */
async function finishNotifyImport(parsed, again) {
  const { rows, doubts, foreign, notPayment, transfers, merged } = parsed;
  // New doubtful pairs wait in Review; an answered one is never asked again
  const pairs = Object.assign({}, DB.state.meta.notifPairs || {});
  const settled = new Set(rows.flatMap((r) => (r.altIds ? [r.externalId, ...r.altIds] : [])));
  for (const [key, d] of Object.entries(pairs)) {
    // A question about a payment that has since found its real twin
    if (d && d.ask && key.split('|').some((id) => settled.has(id))) delete pairs[key];
  }
  for (const d of doubts) {
    const key = Notify.pairKey(d.a, d.b);
    if (pairs[key] && !pairs[key].ask) continue;
    pairs[key] = d.card ? { ask: true, card: d.card, app: d.app } : { ask: true };
  }
  await DB.setMeta('notifPairs', pairs);
  const notes = [];
  if (merged) {
    notes.push(trn(merged,
      '{n} notification for a payment already counted (the same payment from two apps, or written twice) merged into one.',
      '{n} notifications for a payment already counted (the same payment from two apps, or written twice) merged into one.'));
  }
  if (doubts.length) {
    notes.push(trn(doubts.length, '{n} pair that might be one payment announced twice — Review asks you.',
      '{n} pairs that might be one payment announced twice — Review asks you.'));
  }
  if (transfers) {
    notes.push(trn(transfers,
      '{n} move between your own accounts (top-ups, to the bank) skipped — add it by hand.',
      '{n} moves between your own accounts (top-ups, to the bank) skipped — add them by hand.'));
  }
  if (foreign) {
    notes.push(trn(foreign, '{n} payment with no euro amount skipped — add it by hand.',
      '{n} payments with no euro amount skipped — add them by hand.'));
  }
  if (notPayment) {
    notes.push(trn(notPayment,
      "{n} notification that wasn't a payment skipped (requests, codes, pending, shared group expenses…).",
      "{n} notifications that weren't payments skipped (requests, codes, pending, shared group expenses…)."));
  }
  await DB.setNote('walletImportedAt', Date.now());
  const map = Object.assign({}, DB.state.meta.bankAccountMap || {});
  // Wallet apps used to get an account of their own. Rows still there move to the card's
  // account (applyBankSync), once; an account left empty is pointed out.
  const channels = Object.keys(map).filter((k) => k.startsWith('app:') && Notify.isWalletApp(k.slice(4)));
  await applyBankSync({ kind: 'bank-sync', title: tr('Notifications imported'),
    transactions: rows, summaryNotes: notes, again,
    afterwards: () => {
      for (const k of channels) {
        const a = DB.account(map[k]);
        if (a && Notify.isWalletApp(a.name) && !Number(a.startingBalance) &&
            !DB.state.transactions.some((t) => t.accountId === a.id || t.toAccountId === a.id)) {
          notes.push(tr('“{name}” isn’t a real account and is empty now: you can delete it in Accounts.', { name: a.name }));
        }
      }
    } }, map);
  if (channels.length) {
    const rest = Object.assign({}, DB.state.meta.bankAccountMap || {});
    channels.forEach((k) => delete rest[k]);
    await DB.setMeta('bankAccountMap', rest);
  }
}

/** Rows you haven't deleted: only these need an account to go to. */
const stillWanted = (rows) => rows.filter((r) => !wasDeleted([r.externalId].concat(r.altIds || [])));

/** Places every app or card that shares its name with an account ("Revolut" → Revolut).
    Returns the ones that don't: [{ key, name }]. Names are remembered for Settings. */
async function matchSourcesByName(rows) {
  const map = Object.assign({}, DB.state.meta.bankAccountMap || {});
  const names = Object.assign({}, DB.state.meta.importNames || {});
  const unknown = [];
  for (const [key, label] of new Map(stillWanted(rows).map((r) => [r.accountUuid, r.card]))) {
    names[key] = names[key] || label.trim();
    if (map[key] && DB.account(map[key])) continue;
    const want = names[key].toLowerCase();
    const acct = DB.state.accounts.find((a) => (a.name || '').trim().toLowerCase() === want &&
      !Notify.isWalletApp(a.name));
    if (acct) map[key] = acct.id;
    else unknown.push({ key, name: names[key] });
  }
  await DB.setMeta('importNames', names);
  await DB.setMeta('bankAccountMap', map);
  return unknown;
}

/** The choices for where a source's payments go: the bank app a Wallet card belongs to
    ('app:…'), an account you have (its id), or '__new'. */
function sourceOptions(key, name, apps) {
  const opts = [];
  if (key.startsWith('card:')) {
    apps.forEach((a) => opts.push(el('option', { value: a.key, text: tr('🔗 Same as {name}', { name: a.name }) })));
  }
  DB.state.accounts.filter((a) => !Notify.isWalletApp(a.name)).forEach((a) =>
    opts.push(el('option', { value: a.id, text: acctIcon(a.type) + ' ' + a.name })));
  opts.push(el('option', { value: '__new', text: tr('➕ New account “{name}”', { name }) }));
  return opts;
}

/** Apps whose notifications have been imported (or are about to be): [{ key, name }]. */
function knownApps(extra) {
  const names = DB.state.meta.importNames || {};
  const out = new Map();
  for (const [k, id] of Object.entries(DB.state.meta.bankAccountMap || {})) {
    const a = DB.account(id);
    if (k.startsWith('app:') && !Notify.isWalletApp(k.slice(4)) && a) out.set(k, names[k] || a.name);
  }
  (extra || []).filter((s) => s.key.startsWith('app:')).forEach((s) => out.set(s.key, s.name));
  return [...out].map(([key, name]) => ({ key, name }));
}

/** Save where a source goes. A card tied to an app follows it, whatever its account. */
async function placeSource(key, name, choice) {
  const map = Object.assign({}, DB.state.meta.bankAccountMap || {});
  const cards = Object.assign({}, DB.state.meta.notifCards || {});
  delete cards[key];
  if (choice.startsWith('app:')) {
    cards[key] = choice;
    delete map[key];
  } else if (choice === '__new') {
    const same = DB.state.accounts.find((a) => (a.name || '').trim().toLowerCase() === name.trim().toLowerCase());
    const acct = same || await DB.put('accounts', { id: null, name, type: 'checking', startingBalance: 0 });
    map[key] = acct.id;
  } else {
    map[key] = choice;
  }
  await DB.setMeta('notifCards', cards);
  await DB.setMeta('bankAccountMap', map);
}

/** Two names that share a word: "Intesa" and "Intesa Sanpaolo Mobile". */
const nameWords = (s) => s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 3);
const alike = (a, b) => nameWords(a).some((w) => nameWords(b).includes(w));

/** First time an app or a Wallet card shows up under a name no account has: is it one you
    already have? Asked once; Settings → Accounts changes it later. */
function openSourcesSheet(unknown, hints, onDone) {
  openSheet(tr('Which account is this?'), (body, api) => {
    const apps = knownApps(unknown);
    body.append(el('p', { class: 'muted', style: 'margin-bottom:12px;line-height:1.5', text:
      tr('New in this file. If it’s an account you already have, pick it and the payments go ' +
      'there. You’re asked once; change it any time in Settings → Accounts.') }));
    // Apps first: a card can then be "the same as" one of them
    const list = [...unknown].sort((a, b) => a.key.startsWith('card:') - b.key.startsWith('card:'));
    const picks = list.map((s) => {
      const isCard = s.key.startsWith('card:');
      const sel = el('select', {}, sourceOptions(s.key, s.name, apps));
      const app = isCard && ((hints || {})[s.key] || (apps.find((a) => alike(a.name, s.name)) || {}).key);
      const acct = DB.state.accounts.find((a) => alike(a.name || '', s.name) && !Notify.isWalletApp(a.name));
      sel.value = app && apps.some((a) => a.key === app) ? app : acct ? acct.id : '__new';
      body.append(el('div', { class: 'field' }, [
        el('label', { text: '“' + s.name + '” · ' + (isCard ? tr('card in Wallet') : tr('app')) }), sel,
        isCard && hints && hints[s.key] ? el('div', { class: 'note-suggest', text:
          tr('It paid the same amount at the same time as {name}.',
            { name: (apps.find((a) => a.key === hints[s.key]) || { name: tr('that app') }).name }) }) : null
      ].filter(Boolean)));
      return { ...s, sel };
    });
    let busy = false;
    body.append(el('button', { class: 'btn block primary', text: tr('Continue'), onclick: async () => {
      if (busy) return;
      busy = true;
      try {
        for (const { key, name, sel } of picks) await placeSource(key, name, sel.value);
      } finally { busy = false; }
      api.close();
      await onDone();
    } }));
  });
}

/** Each card title is its own account: the one it was matched to before, else an
    account with the same name (any case), else a new one named after the card.
    Remembered by card, so renaming the account later doesn't spawn a twin. */
async function walletAccountMap(rows) {
  const map = Object.assign({}, DB.state.meta.bankAccountMap || {});
  const created = [];
  let changed = false;
  const cards = new Map(stillWanted(rows).map((r) => [r.accountUuid, r.card]));
  for (const [key, card] of cards) {
    if (map[key] && DB.account(map[key])) continue;
    const want = card.trim().toLowerCase();
    let acct = DB.state.accounts.find((a) => (a.name || '').trim().toLowerCase() === want);
    if (!acct) {
      acct = await DB.put('accounts', { id: null, name: card.trim(), type: 'checking', startingBalance: 0 });
      created.push(acct.name);
    }
    map[key] = acct.id;
    changed = true;
  }
  if (changed) await DB.setMeta('bankAccountMap', map);
  return { map, created };
}

async function handleBankSyncData(data) {
  if (!data || data.kind !== 'bank-sync' || !Array.isArray(data.transactions)) {
    return toast(tr('Not a statement file — create one with sync/paste_to_sync.py'));
  }
  const uuids = [...new Set(data.transactions.map((t) => t.accountUuid).filter(Boolean))];
  const map = Object.assign({}, DB.state.meta.bankAccountMap || {});
  const unmapped = uuids.filter((u) => !map[u] || !DB.account(map[u]));
  if (unmapped.length) return openBankMapSheet(unmapped, data, map);
  await applyBankSync(data, map);
}

/** First import from a new bank account: ask which app account it belongs to. */
function openBankMapSheet(unmapped, data, map) {
  openSheet(tr('Match bank accounts'), (body, api) => {
    body.append(el('p', { class: 'muted', style: 'margin-bottom:12px;line-height:1.5', text:
      tr('Pick which account in this app each bank account belongs to. Saved once, reused on every sync.') }));
    const selects = unmapped.map((uuid) => {
      const info = (data.accounts || []).find((a) => a.uuid === uuid) || {};
      const label = info.iban ? '…' + info.iban.slice(-6) : uuid.slice(0, 8) + '…';
      const sel = el('select', {},
        DB.state.accounts.map((a) => el('option', { value: a.id, text: acctIcon(a.type) + ' ' + a.name }))
          .concat([el('option', { value: '__new', text: tr('➕ Create a new account') })]));
      body.append(el('div', { class: 'field' }, [
        el('label', { text: tr('Bank account {number}', { number: label }) }), sel
      ]));
      return { uuid, sel, info };
    });
    body.append(el('button', {
      class: 'btn block primary', text: tr('Continue'),
      onclick: async () => {
        for (const { uuid, sel, info } of selects) {
          if (sel.value === '__new') {
            const acct = await DB.put('accounts', {
              id: null,
              name: 'buddybank' + (info.iban ? ' …' + info.iban.slice(-4) : ''),
              type: 'checking', startingBalance: 0
            });
            map[uuid] = acct.id;
          } else {
            map[uuid] = sel.value;
          }
        }
        await DB.setMeta('bankAccountMap', map);
        api.close();
        await applyBankSync(data, map);
      }
    }));
  });
}

/** Upsert by externalId (the app-side "unique index"): re-imports are idempotent.
    Rows with no externalId match are also reconciled against existing manual/CSV
    transactions (same date + amount) so a bank sync merges with — instead of
    duplicating — a purchase you already logged by hand. */
async function applyBankSync(data, map) {
  const byExternal = new Map(), byAlt = new Map();
  // Manual/CSV transactions (no externalId) indexed by date+signed-amount for adoption.
  const adoptable = new Map();
  DB.state.transactions.forEach((t) => {
    if (t.externalId) {
      byExternal.set(t.externalId, t);
      // A row merged from two notifications also answers to its twin's id
      (t.altIds || []).forEach((id) => byAlt.set(id, t));
      return;
    }
    if (t.type === 'transfer') return;      // never adopt a transfer as a bank row
    const signed = t.type === 'income' ? t.amount : -t.amount;
    const k = t.date + '|' + signed.toFixed(2);
    if (!adoptable.has(k)) adoptable.set(k, []);
    adoptable.get(k).push(t);
  });
  const inFile = new Set(data.transactions.flatMap((r) => [r.externalId].concat(r.altIds || [])));
  const uncat = await ensureUncategorized();

  let added = 0, updated = 0, unchanged = 0, skipped = 0, review = 0, merged = 0, folded = 0;
  const toPut = new Map(), toDrop = [], stayedOut = [];
  const save = (t) => { toPut.set(t.id || t, t); return t; };
  // Rows changed earlier in this same import, not the copies the maps started with
  const fresh = (t) => (t && toPut.get(t.id)) || t;
  for (const r of data.transactions) {
    const amount = Math.round(Math.abs(Number(r.amount)) * 100) / 100;
    if (!r.externalId || !r.date || !isFinite(Number(r.amount)) || amount === 0) { skipped++; continue; }
    const type = Number(r.amount) < 0 ? 'expense' : 'income';
    // A row merged from two notifications is known by either id (see js/wallet.js).
    const ids = [r.externalId].concat(r.altIds || []);
    const owners = [...new Set(ids.map((id) => byExternal.get(id)).filter(Boolean))];
    let existing = fresh(owners[0]);
    if (!existing) {
      const alt = fresh(ids.map((id) => byAlt.get(id)).find(Boolean));
      /* This notification was first folded into another payment, and now that its real
         twin is in the file it isn't that one's any more: the other row is still in the
         file on its own, and this pair is a payment the app has never seen. */
      if (alt && inFile.has(alt.externalId) && ids.length > 1 &&
          ids.some((id) => !byExternal.has(id) && !byAlt.has(id))) {
        save({ ...alt, altIds: alt.altIds.filter((id) => !ids.includes(id)) });
      } else existing = alt;
    }
    if (existing) {
      // Both notifications got in as rows of their own before being known as one payment.
      // The one you edited stays; if you changed what both were for, both do.
      const twins = owners.map(fresh);
      if (twins.length > 1 && twins.filter((t) => t.userEdited).length < 2) {
        const keep = twins.find((t) => t.userEdited) || twins.find(isEdited) || twins[0];
        existing = keep;
        for (const drop of twins) {
          if (drop === keep) continue;
          const { kept, relink } = foldTx(existing, drop);
          existing = kept;
          relink.forEach((t) => save({ ...fresh(t), refundOf: kept.id }));
          toDrop.push(drop.id);
          toPut.delete(drop.id);
          folded++;
        }
      }
      const knew = new Set([existing.externalId].concat(existing.altIds || []));
      const newTwin = !!r.altIds && (twins.length > 1 || ids.some((id) => !knew.has(id)));
      // The file wins for date/amount/type, unless you changed one of those yourself
      // (a late notification's date, say); your category, note and account always stay.
      const next = existing.userEdited ? { ...existing } : { ...existing, date: r.date, amount, type };
      // The payment's other notification just showed up, so now it's known which account
      // paid; or the row was filed under Google Wallet, which isn't one
      if ((newTwin || (r.viaKey && existing.accountId === map[r.viaKey])) &&
          map[r.accountUuid] && !existing.userEdited && !youSet(existing, 'accountId')) {
        next.accountId = map[r.accountUuid];
      }
      if (r.note && !existing.userEdited && !youSet(existing, 'note') &&
          (r.notes || []).includes(existing.note)) next.note = r.note;
      const altIds = [...new Set((existing.altIds || []).concat(ids))]
        .filter((id) => id !== existing.externalId);
      if (altIds.length) next.altIds = altIds;
      const changed = ['date', 'amount', 'type', 'accountId', 'note']
        .some((f) => next[f] !== existing[f]);
      if (changed) updated++; else unchanged++;
      if (changed || twins.length > 1 || altIds.length !== (existing.altIds || []).length) save(next);
      ids.forEach((id) => byExternal.set(id, next));
      continue;
    }
    // You deleted it, or its twin: it stays out
    if (wasDeleted(ids)) { stayedOut.push(r); continue; }
    if (!map[r.accountUuid]) { skipped++; continue; }
    // No externalId match — adopt a matching hand-entered transaction if there is one.
    const signedR = type === 'expense' ? -amount : amount;
    let bucket = adoptable.get(r.date + '|' + signedR.toFixed(2));
    // Foreign-currency entries were converted with your own rate, so the bank's
    // euro amount won't match to the cent — accept a close match for those.
    if (!bucket || !bucket.length) {
      for (const [k, list] of adoptable) {
        if (!list.length || k.slice(0, 10) !== r.date) continue;
        const cand = list.find((t) => t.origCurrency &&
          t.type === type && Math.abs(t.amount - amount) / Math.max(amount, 0.01) < 0.05);
        if (cand) { bucket = [cand]; break; }
      }
    }
    if (bucket && bucket.length) {
      const adopt = bucket.shift();
      // Keep the user's category/note/account; attach the bank id so future syncs
      // update it. For a converted entry the bank's euro amount is the real one.
      const kept = { ...adopt, externalId: r.externalId };
      if (r.altIds) kept.altIds = r.altIds.slice();
      if (adopt.origCurrency && Math.abs(adopt.amount - amount) > 0.005) {
        kept.amount = amount;
        if (adopt.origAmount) {
          kept.rate = Math.round((amount / adopt.origAmount) * 1e6) / 1e6;
        }
      }
      save(kept);
      ids.forEach((id) => byExternal.set(id, kept));
      merged++;
      continue;
    }
    const cat = DB.suggestCategory(r.note || '');
    if (!cat) review++;
    const tx = {
      id: U.uid(), externalId: r.externalId, date: r.date, amount, type,
      categoryId: (cat || uncat).id, accountId: map[r.accountUuid], note: r.note || ''
    };
    if (!cat) tx.needsReview = true;
    if (r.altIds) tx.altIds = r.altIds.slice();
    if (r.askRefund) tx.askRefund = true;
    if (r.origCurrency && r.origAmount) {
      tx.origCurrency = r.origCurrency;
      tx.origAmount = r.origAmount;
      tx.rate = Math.round((amount / r.origAmount) * 1e6) / 1e6;
    }
    save(tx);
    ids.forEach((id) => byExternal.set(id, tx));
    added++;
  }
  if (toPut.size) await DB.bulkPut('transactions', [...toPut.values()]);
  if (toDrop.length) await DB.bulkDel('transactions', toDrop);     // their ids live on in altIds
  await bumpChanges(added + updated + merged + folded);
  await DB.setNote('everImported', true);       // ticks the setup checklist

  if (data.afterwards) data.afterwards();

  // Focus Stats on the imported data — otherwise it sits on the current month and
  // looks empty when the history is in other months. Home stays on this month.
  const dates = data.transactions.map((t) => t.date).filter(Boolean).sort();
  if (dates.length) {
    const [ly, lm] = dates[dates.length - 1].split('-').map(Number);
    ui.stats.range = 'all';
    ui.stats.donutSel = null;
  }

  openSheet(data.title || tr('Bank sync imported'), (body, api) => {
    body.append(el('div', { class: 'import-summary card', html:
      '<span class="ok">' + trn(added, '{n} new transaction', '{n} new transactions') + '</span><br>' +
      (merged ? '<span class="ok">' + tr('{n} merged with entries you already had', { n: merged }) + '</span><br>' : '') +
      (folded ? '<span class="ok">' + trn(folded, '{n} that was in twice, now one',
        '{n} that were in twice, now one') + '</span><br>' : '') +
      (updated ? tr('{n} updated from the file', { n: updated }) + '<br>' : '') +
      '<span class="dup">' + tr('{n} already up to date', { n: unchanged }) + '</span><br>' +
      (skipped ? '<span class="dup">' + trn(skipped, '{n} row skipped (invalid)', '{n} rows skipped (invalid)') + '</span><br>' : '') +
      (review ? trn(review, '<strong>{n} needs a category</strong> — it’s in the review queue',
        '<strong>{n} need a category</strong> — they’re in the review queue')
        : tr('All categorized by your rules ✓'))
    }));
    (data.summaryNotes || []).forEach((n) => body.append(el('p', { class: 'muted',
      style: 'margin:0 0 12px;line-height:1.5', text: n })));
    if (stayedOut.length) {
      const one = stayedOut.length === 1;
      body.append(el('p', { class: 'muted', style: 'margin:0 0 8px;line-height:1.5', text:
        trn(stayedOut.length, '{n} payment you had deleted stays deleted.',
          '{n} payments you had deleted stay deleted.') }),
      el('button', { class: 'btn small', style: 'margin-bottom:14px',
        text: one ? tr('Add it back') : tr('Add them back'), onclick: async () => {
          api.close();
          await forgetDeleted(stayedOut.flatMap((r) => [r.externalId].concat(r.altIds || [])));
          await (data.again ? data.again() : applyBankSync(data, map));
        } }));
    }
    if (review || reviewCount()) {
      body.append(el('button', {
        class: 'btn block primary', text: tr('Review them now'),
        onclick: () => { api.close(); openReviewSheet(); }
      }), el('div', { class: 'spacer' }));
    }
    body.append(el('button', { class: 'btn block', text: tr('Done'), onclick: () => { api.close(); render(); } }));
  });
  render();
}
