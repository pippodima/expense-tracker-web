/* What you did to imported transactions, remembered so the next import respects it:
   deleted rows stay deleted, edited ones keep your version, and one payment that got in
   as two rows is folded into one. */
'use strict';

/* ---- Deleted ----
   meta.deletedImports = { [import id]: 1 }. An import id is a row's externalId (and the
   ids of its twins), or 'csv:' + the date|amount|description a CSV row came in with. */

const importIdsOf = (t) => [t.externalId, ...(t.altIds || []), t.importKey && 'csv:' + t.importKey]
  .filter(Boolean);

const wasDeleted = (ids) => {
  const gone = DB.state.meta.deletedImports || {};
  return ids.some((id) => gone[id]);
};

/** meta.deletedImports once these transactions are deleted… */
const withDeleted = (txs) => Object.assign({}, DB.state.meta.deletedImports,
  Object.fromEntries(txs.flatMap(importIdsOf).map((id) => [id, 1])));

/** …and once these import ids may come in again. */
const withoutDeleted = (ids) => {
  const gone = Object.assign({}, DB.state.meta.deletedImports);
  ids.forEach((id) => { delete gone[id]; });
  return gone;
};

/** Delete transactions the user asked to delete. Always use this for that, not DB.del:
    it remembers where they came from, so importing the same file won't bring them back. */
async function deleteTransactions(txs) {
  await DB.saveAll({ del: { transactions: txs.map((t) => t.id) },
    meta: txs.some((t) => importIdsOf(t).length) ? { deletedImports: withDeleted(txs) } : {} });
}

/** Let these import ids come in again. */
async function forgetDeleted(ids) {
  await DB.setMeta('deletedImports', withoutDeleted(ids));
}

/** Undo of deleteTransactions: the rows are back, and so is what imports know. */
async function restoreTransactions(txs) {
  await DB.saveAll({ put: { transactions: txs }, meta: { deletedImports: withoutDeleted(txs.flatMap(importIdsOf)) } });
}

/* ---- Edited ----
   `userEdited`: you changed the date, amount or type; the file no longer sets them.
   `userFields`: which of the account, category and note you changed, one by one. */

const youSet = (t, field) => (t.userFields || []).includes(field);
const isEdited = (t) => !!t.userEdited || !!(t.userFields || []).length;

/** Mark on `next` what differs from `before`, an imported row you're saving. */
function markEdits(before, next) {
  if (!before || !(before.externalId || before.importKey)) return;
  if (['date', 'amount', 'type'].some((f) => next[f] !== before[f]) ||
      !!next.monthly !== !!before.monthly) next.userEdited = true;
  const fields = ['accountId', 'categoryId', 'note']
    .filter((f) => (next[f] || '') !== (before[f] || ''));
  if (fields.length) next.userFields = [...new Set((next.userFields || []).concat(fields))];
}

/* ---- One payment, two rows ---- */

/** `keep` with `drop` folded in: it answers to both ids, and takes what only `drop` had,
    including the fields you set on it.
    `relink` are the refunds that pointed at `drop`, now pointing at `keep`. */
function foldTx(keep, drop) {
  const kept = { ...keep, altIds: [...new Set((keep.altIds || []).concat(drop.externalId, drop.altIds || []))]
    .filter((id) => id && id !== keep.externalId) };
  if (keep.needsReview && !drop.needsReview && drop.categoryId) {
    kept.categoryId = drop.categoryId;
    delete kept.needsReview;
  }
  for (const f of ['tripId', 'excludeFromBudget', 'refundOf']) {
    if (kept[f] == null && drop[f] != null) kept[f] = drop[f];
  }
  const mine = (drop.userFields || []).filter((f) => !youSet(keep, f));
  mine.forEach((f) => { kept[f] = drop[f]; });
  if (mine.length) kept.userFields = (keep.userFields || []).concat(mine);
  if (mine.includes('categoryId')) delete kept.needsReview;
  if (kept.refundOf) delete kept.askRefund;
  const relink = DB.state.transactions.filter((t) => t.refundOf === drop.id)
    .map((t) => ({ ...t, refundOf: keep.id }));
  return { kept, relink };
}
