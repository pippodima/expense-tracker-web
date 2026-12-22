/* Linked refunds: a refund that points at the expense it gives money back on.

   The refund stays its own transaction (`type: 'income'`, `refundOf: <expense id>`):
   the money came back on its own day, maybe into another account, so balances need
   the row, and a bank re-import would bring a deleted row back anyway. What changes
   is how it *counts*: a linked refund is no longer income, it is negative spending
   on the expense it refunds, in that expense's month, category and trip.

   One rule keeps the rest of the app simple. Stats, budgets and trips read ledger()
   instead of DB.state.transactions, and ledger() is the list "as spending sees it".
   With nothing linked it returns DB.state.transactions itself, so an app with no
   linked refunds behaves exactly as it did before. Balances, Activity, search,
   subscriptions and every write keep reading the stored rows.

   See docs/design/annual-overview.md §2. */
'use strict';

const centsRound = (v) => Math.round(v * 100) / 100;

/** A refund counts as linked only while its target exists and is an expense.
    Deleting the expense (or turning it into income) therefore unlinks the refund
    without touching it, and undoing the delete links it again. */
function linkedRefundTarget(t, byId) {
  if (!t || t.type !== 'income' || !t.refundOf) return null;
  const e = byId ? byId.get(t.refundOf)
    : DB.state.transactions.find((x) => x.id === t.refundOf);
  return e && e.type === 'expense' ? e : null;
}

/** expenseId → its linked refunds, oldest first. */
function refundLinks(all) {
  const txs = all || DB.state.transactions;
  const byId = new Map(txs.map((t) => [t.id, t]));
  const links = new Map();
  for (const t of txs) {
    const e = linkedRefundTarget(t, byId);
    if (!e) continue;
    if (!links.has(e.id)) links.set(e.id, []);
    links.get(e.id).push(t);
  }
  for (const list of links.values()) {
    list.sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
  }
  return { byId, links };
}

/** The transactions as stats, budgets and trips should count them:
      · linked refunds removed: they're not income;
      · a refunded expense replaced by a copy whose amount is what it really cost,
        carrying { gross, refunded } for whoever wants to show it;
      · a fully refunded expense dropped, as if it had never been spent;
      · a refund larger than what's left on its expense keeps only the excess,
        as income, so no money disappears from the totals.
    Copies carry `_ledger: true` and must never be written back: rawTx() maps one
    to the stored row. */
function ledger() {
  const all = DB.state.transactions;
  if (!all.some((t) => t.refundOf)) return all;
  const { byId, links } = refundLinks(all);
  if (!links.size) return all;

  const refunded = new Map();   // expenseId → amount actually taken off it
  const excess = new Map();     // refundId → part that didn't fit on its expense
  const linked = new Set();
  for (const [expId, refunds] of links) {
    const exp = byId.get(expId);
    let left = exp.amount;
    for (const r of refunds) {
      linked.add(r.id);
      const applied = Math.min(r.amount, Math.max(0, left));
      left = centsRound(left - applied);
      const rest = centsRound(r.amount - applied);
      if (rest >= 0.01) excess.set(r.id, rest);
    }
    refunded.set(expId, centsRound(exp.amount - left));
  }

  const out = [];
  for (const t of all) {
    if (linked.has(t.id)) {
      if (excess.has(t.id)) out.push({ ...t, amount: excess.get(t.id), _ledger: true });
      continue;
    }
    const off = refunded.get(t.id);
    if (off === undefined) { out.push(t); continue; }
    const net = centsRound(t.amount - off);
    if (net < 0.01) continue;
    const copy = { ...t, amount: net, gross: t.amount, refunded: off, _ledger: true };
    // A trip expense typed in local currency shrinks in proportion, so the trip's
    // own-currency charts agree with its euro totals.
    if (t.origAmount) copy.origAmount = centsRound(t.origAmount * net / t.amount);
    out.push(copy);
  }
  return out;
}

/** The stored row behind a ledger() copy (or the row itself). */
function rawTx(t) {
  if (!t || !t._ledger) return t;
  return DB.state.transactions.find((x) => x.id === t.id) || t;
}

/** Linked refunds of one expense, oldest first. A plain scan rather than
    refundLinks(): it runs once per visible row, and building the whole index
    for each of them would be wasted work. */
function refundsOf(expenseId) {
  const e = DB.state.transactions.find((x) => x.id === expenseId);
  if (!e || e.type !== 'expense') return [];
  return DB.state.transactions
    .filter((t) => t.type === 'income' && t.refundOf === expenseId)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.id).localeCompare(String(b.id)));
}

/** How much of an expense can still be refunded, not counting `exceptId`
    (the refund being edited, whose own amount is about to change). */
function refundRemaining(expense, exceptId) {
  if (!expense || expense.type !== 'expense') return 0;
  const taken = refundsOf(expense.id)
    .filter((r) => r.id !== exceptId)
    .reduce((s, r) => s + r.amount, 0);
  return Math.max(0, centsRound(expense.amount - taken));
}

const shortDate = (iso) => U.fmtDate(iso, { day: 'numeric', month: 'short' });

/** The small line under a row: on a refunded expense, what came back; on a linked
    refund, what it was for. Null when the row has nothing to say. */
function refundLine(t) {
  const row = rawTx(t);
  if (!row) return null;
  if (row.type === 'expense') {
    if (!DB.state.transactions.some((x) => x.refundOf === row.id)) return null;
    const refunds = refundsOf(row.id);
    if (!refunds.length) return null;
    const back = Math.min(row.amount, refunds.reduce((s, r) => s + r.amount, 0));
    const last = refunds[refunds.length - 1].date;
    const net = centsRound(row.amount - back);
    return {
      full: net < 0.01,
      text: net < 0.01
        ? tr('↩ Fully refunded · {date}', { date: shortDate(last) })
        : tr('↩ Refunded {amount} · {date} · net {net}',
          { amount: fmtEUR(back), date: shortDate(last), net: fmtEUR(net) })
    };
  }
  const e = linkedRefundTarget(row);
  if (!e) return null;
  const c = DB.category(e.categoryId);
  return { refund: true,
    text: tr('↩ Refund of {what} · {date}',
      { what: e.note || (c ? c.name : tr('an expense')), date: shortDate(e.date) }) };
}

/** refundLine() as an element, or null; for every list that shows a row. */
function refundTag(t) {
  const r = refundLine(t);
  return r ? el('div', { class: 'tx-refund' + (r.full ? ' full' : ''), text: r.text }) : null;
}

/** Pick the expense a refund gives money back on. Most likely first: the same
    place as the refund's note, then anything at least as large as the refund, then
    the most recent. Fully refunded expenses aren't offered. */
function openRefundPickSheet(draft, refundAmount, onPick) {
  const ref = draft.date || U.todayISO();
  const from = new Date(new Date(ref).getTime() - 120 * 86400000).toISOString().slice(0, 10);
  const until = new Date(new Date(ref).getTime() + 3 * 86400000).toISOString().slice(0, 10);
  const key = draft.note ? merchantKey(draft.note) : null;
  const amt = refundAmount || 0;
  const candidates = DB.state.transactions
    .filter((t) => t.type === 'expense' && t.date >= from && t.date <= until)
    .map((t) => ({ t, left: refundRemaining(t, draft.id) }))
    .filter((x) => x.left >= 0.01)
    .sort((a, b) => {
      const sa = (key && merchantKey(a.t.note) === key ? 2 : 0) + (a.left >= amt ? 1 : 0);
      const sb = (key && merchantKey(b.t.note) === key ? 2 : 0) + (b.left >= amt ? 1 : 0);
      return sb - sa || b.t.date.localeCompare(a.t.date);
    });

  openSheet(tr('Refund of…'), (body, api) => {
    const input = el('input', { class: 'searchbox', type: 'search',
      placeholder: tr('Search expenses…'), autocomplete: 'off' });
    const list = el('div');
    const none = el('p', { class: 'muted', text: tr('No expense matches') });
    const draw = () => {
      list.innerHTML = '';
      const q = input.value.trim().toLowerCase();
      candidates.filter(({ t }) => {
        if (!q) return true;
        const c = DB.category(t.categoryId);
        return (t.note || '').toLowerCase().includes(q) ||
          (c && c.name.toLowerCase().includes(q)) ||
          fmtEUR(t.amount).includes(q) || t.amount.toFixed(2).includes(q.replace(',', '.'));
      }).slice(0, 60).forEach(({ t, left }) => {
        const c = DB.category(t.categoryId);
        const acct = DB.account(t.accountId);
        list.append(el('button', { class: 'cat-tx', onclick: () => { api.close(); onPick(t); } }, [
          el('div', { class: 'cat-tx-main' }, [
            el('div', { class: 'cat-tx-note', text: (c ? c.icon + ' ' : '') +
              (t.note || (c ? c.name : tr('Expense'))) }),
            el('div', { class: 'cat-tx-sub', text: U.fmtDate(t.date) +
              (c ? ' · ' + c.name : '') + (acct ? ' · ' + acct.name : '') +
              (left < t.amount ? ' · ' + tr('{amount} left to refund', { amount: fmtEUR(left) }) : '') })
          ]),
          el('div', { class: 'cat-tx-amt', text: '− ' + fmtEUR(t.amount) })
        ]));
      });
      none.hidden = list.children.length > 0;
    };
    input.addEventListener('input', draw);
    body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
      tr('The refund comes off this expense: its category and month show what it really ' +
      'cost, and the refund stops counting as income.') }),
      el('div', { class: 'field' }, [input]), list, none);
    draw();
  }, { tall: true });
}
