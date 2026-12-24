/* The add / edit transaction sheet and its one-tap repeat chips. */
'use strict';

/* ======================= Transaction sheet ======================= */

/** Most-repeated recent expenses, for the one-tap chips. */
function frequentTransactions(limit) {
  const cutoff = new Date(Date.now() - 120 * 86400000).toISOString().slice(0, 10);
  const seen = new Map();
  for (const t of DB.state.transactions) {
    if (t.type !== 'expense' || t.date < cutoff || !t.note || isMonthlyTotal(t)) continue;
    const key = merchantKey(t.note) + '|' + t.amount.toFixed(2);
    const hit = seen.get(key);
    if (hit) { hit.count++; if (t.date > hit.last) hit.last = t.date; }
    else seen.set(key, { count: 1, last: t.date, tx: t });
  }
  return [...seen.values()]
    .filter((x) => x.count >= 2)
    .sort((a, b) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, limit || 5);
}

/** The money of a transaction, from what's in its sheet: `amount` is always euro, the other
    three are what was typed in the currency `fx` of a trip (undefined when it was euro).
    On an existing one you didn't touch they stay as they were: a bank converts at its own
    rate, and the trip it was entered on may be gone. */
function moneyFields(existing, typed) {
  const { value, local, touched, fx } = typed;
  if (existing && !touched) {
    return { amount: existing.amount, origAmount: existing.origAmount,
      origCurrency: existing.origCurrency, rate: existing.rate };
  }
  const cents = (n) => Math.round(n * 100) / 100;
  return local && fx
    ? { amount: cents(value * fx.rate), origAmount: cents(value), origCurrency: fx.currency, rate: fx.rate }
    : { amount: cents(value), origAmount: undefined, origCurrency: undefined, rate: undefined };
}

/** `now` with what changed from `before` to `after`, field by field. */
function withChanges(now, before, after) {
  const out = { ...now };
  for (const k of new Set(Object.keys(before).concat(Object.keys(after)))) {
    if (after[k] === before[k]) continue;
    if (after[k] === undefined) delete out[k]; else out[k] = after[k];
  }
  return out;
}

/** `preset` prefills a new transaction (Record a refund uses it). */
function openTxSheet(existing, preset) {
  if (DB.state.accounts.length === 0) return toast(tr('Create an account first'));
  /* Always the stored row: stats hand over ledger() copies, and a list can be a step behind.
     `stored` also tells, at the end, what a sheet opened over this one has done to it. */
  const stored = () => DB.state.transactions.find((t) => t.id === existing.id);
  const gone = () => toast(tr('This transaction was deleted'));
  if (existing) {
    existing = stored() || null;
    if (!existing) return gone();
  }
  const draft = existing ? { ...existing } : Object.assign({
    id: null, type: 'expense', amount: 0, date: U.todayISO(),
    categoryId: '', accountId: DB.state.accounts[0].id, note: ''
  }, preset || {});
  let manualCat = !!existing; // don't auto-override an existing/manual choice

  openSheet(existing ? tr('Edit transaction') : tr('New transaction'), (body, api) => {
    // Type toggle — transfers move money between accounts, so they are neither
    // income nor expense and never appear in spending stats.
    const seg = el('div', { class: 'seg' });
    const bExp = el('button', { text: tr('Expense') });
    const bInc = el('button', { text: tr('Income|one') });
    const bTrf = el('button', { text: tr('Transfer') });
    const syncSeg = () => {
      bExp.className = draft.type === 'expense' ? 'active exp' : '';
      bInc.className = draft.type === 'income' ? 'active inc' : '';
      bTrf.className = draft.type === 'transfer' ? 'active' : '';
      const isTrf = draft.type === 'transfer';
      // A linked refund takes its expense's category, so there's nothing to pick
      const linkedTo = draft.type === 'income' ? refundTarget() : null;
      catField.style.display = isTrf || (linkedTo && linkedTo.categoryId) ? 'none' : '';
      refundField.style.display = draft.type === 'income' ? '' : 'none';
      // Only expenses draw on the budget, so only they can be held back from it
      budgetField.style.display = draft.type === 'expense' ? '' : 'none';
      noteField.querySelector('label').textContent = isTrf ? tr('Note (optional)') : tr('Note');
      acctLabel.textContent = isTrf ? tr('From account') : tr('Account');
      toField.style.display = isTrf ? '' : 'none';
      if (isTrf) drawToAccts();
    };
    bExp.addEventListener('click', () => { draft.type = 'expense'; syncSeg(); });
    bInc.addEventListener('click', () => { draft.type = 'income'; syncSeg(); });
    bTrf.addEventListener('click', () => {
      draft.type = 'transfer';
      if (!draft.toAccountId || draft.toAccountId === draft.accountId) {
        const other = DB.state.accounts.find((a) => a.id !== draft.accountId);
        draft.toAccountId = other ? other.id : null;
      }
      syncSeg();
    });
    if (DB.state.accounts.length > 1) seg.append(bExp, bInc, bTrf);
    else seg.append(bExp, bInc);

    // Amount
    const amount = el('input', {
      type: 'text', inputmode: 'decimal', placeholder: '0,00', autocomplete: 'off', 'aria-label': tr('Amount'),
      value: existing ? existing.amount.toFixed(2).replace('.', ',')
        : preset && preset.amount ? preset.amount.toFixed(2).replace('.', ',') : ''
    });
    // While inside a foreign-currency trip, type the price as it appears locally
    const fxTrip = existing
      ? (tripForDate(existing.date) || null)
      : activeTrip();
    const fx = fxTrip && fxTrip.currency && fxTrip.rate ? fxTrip : null;
    let useLocal = !!fx && (existing ? !!existing.origAmount && existing.origCurrency === fx.currency
      : !(preset && preset.amount));                 // what a preset brings is euro
    if (existing && useLocal) amount.value = String(existing.origAmount).replace('.', ',');
    const shown = { value: CSV.parseAmount(amount.value), local: useLocal };
    const money = () => {
      const value = CSV.parseAmount(amount.value);
      return moneyFields(existing, { value: value || 0, local: useLocal, fx,
        touched: value !== shown.value || useLocal !== shown.local });
    };
    const curLabel = el('span', { class: 'cur', text: useLocal ? fx.currency : '€' });
    const amountWrap = el('div', { class: 'amount-wrap' }, [curLabel, amount]);
    const fxLine = el('div', { class: 'fx-line muted' });
    const syncFx = () => {
      if (!fx) { fxLine.textContent = ''; return; }
      const m = money();
      curLabel.textContent = useLocal ? fx.currency : '€';
      fxLine.innerHTML = '';
      fxLine.append(
        el('span', { text: useLocal
          ? '≈ ' + fmtEUR(m.amount) + (m.rate ? '  (1 ' + fx.currency + ' = ' + fmtEUR(m.rate) + ')' : '')
          : tr('Entering euro directly') }),
        el('button', { class: 'btn small ghost', text: tr('Use {currency}', { currency: useLocal ? '€' : fx.currency }),
          onclick: () => { useLocal = !useLocal; syncFx(); } })
      );
    };
    amount.addEventListener('input', syncFx);
    syncFx();

    // Date. A month's total from a yearly sheet shows its month instead, with a
    // switch to turn it into an ordinary dated transaction.
    const date = el('input', { type: 'date', value: draft.date, 'aria-label': tr('Date') });
    date.addEventListener('change', () => { draft.date = date.value; });
    const dateField = el('div', { class: 'field' });
    const drawDate = () => {
      dateField.innerHTML = '';
      if (!isMonthlyTotal(draft)) {
        dateField.append(el('label', { text: tr('Date') }), date);
        return;
      }
      const sw = el('input', { type: 'checkbox' });
      sw.addEventListener('change', () => { delete draft.monthly; date.value = draft.date; drawDate(); });
      dateField.append(el('label', { text: tr('Date') }),
        el('div', { class: 'monthly-when', text: '📅 ' + tr('Monthly total') + ' · ' + monthOfTx(draft) }),
        el('label', { class: 'switch-row' }, [
          el('span', { class: 's-main', text: tr('Give it a date instead') }), sw]));
    };
    drawDate();

    // Account chips (source account; also the "from" side of a transfer)
    const acctChips = el('div', { class: 'chips scroll' });
    const drawAccts = () => {
      acctChips.innerHTML = '';
      DB.state.accounts.forEach((a) => {
        acctChips.append(el('button', {
          class: 'chip' + (draft.accountId === a.id ? ' active' : ''),
          onclick: () => {
            draft.accountId = a.id;
            if (draft.type === 'transfer' && draft.toAccountId === a.id) {
              const other = DB.state.accounts.find((x) => x.id !== a.id);
              draft.toAccountId = other ? other.id : null;
              drawToAccts();
            }
            drawAccts();
          }
        }, [el('span', { text: acctIcon(a.type) }), el('span', { text: a.name })]));
      });
    };
    drawAccts();

    // Destination account (transfers only)
    const toChips = el('div', { class: 'chips scroll' });
    const drawToAccts = () => {
      toChips.innerHTML = '';
      DB.state.accounts.filter((a) => a.id !== draft.accountId).forEach((a) => {
        toChips.append(el('button', {
          class: 'chip' + (draft.toAccountId === a.id ? ' active' : ''),
          onclick: () => { draft.toAccountId = a.id; drawToAccts(); }
        }, [el('span', { text: acctIcon(a.type) }), el('span', { text: a.name })]));
      });
    };

    // Category chips — recently picked first, then most used
    /* With a handful of categories every chip fits; with thirty, a scrolling strip
       means hunting blind. So: the ~8 most likely (recent picks first, then
       frequency) as wrapped chips, and "All N" opens a searchable grid. The chip
       for the current selection is always present, wherever it ranks. */
    const catChips = el('div', { class: 'chips wrap' });
    const pickCat = (id) => {
      draft.categoryId = id; manualCat = true; suggest.textContent = ''; drawCats();
    };
    const drawCats = () => {
      catChips.innerHTML = '';
      const all = orderedCategories();
      const MAX = 8;
      let show = all.slice(0, MAX);
      if (draft.categoryId && !show.some((c) => c.id === draft.categoryId)) {
        const cur = all.find((c) => c.id === draft.categoryId);
        if (cur) show = [cur, ...show.slice(0, MAX - 1)];
      }
      show.forEach((c) => {
        catChips.append(el('button', {
          class: 'chip' + (draft.categoryId === c.id ? ' active' : ''),
          text: c.icon + ' ' + c.name,
          onclick: () => pickCat(c.id)
        }));
      });
      if (all.length > MAX) {
        catChips.append(el('button', {
          class: 'chip chip-more', text: tr('All {n} ›', { n: all.length }),
          onclick: () => openCategoryPickSheet(draft.categoryId, (c) => pickCat(c.id))
        }));
      }
    };
    drawCats();

    // Note + rule-based suggestion
    const note = el('input', {
      type: 'text', placeholder: tr('Note (e.g. ESSELUNGA)'), value: draft.note || '',
      autocomplete: 'off', autocapitalize: 'characters'
    });
    const suggest = el('div', { class: 'note-suggest' });
    note.addEventListener('input', () => {
      draft.note = note.value;
      if (manualCat) return;
      const hit = DB.suggestCategory(note.value);
      if (hit) {
        draft.categoryId = hit.id;
        suggest.textContent = tr('💡 Suggested: {category}', { category: hit.icon + ' ' + hit.name });
        drawCats();
      } else {
        suggest.textContent = '';
      }
    });

    const save = el('button', {
      class: 'btn block primary', text: existing ? tr('Save changes') : tr('Add transaction'),
      onclick: U.oneTap(async () => {
        const val = CSV.parseAmount(amount.value);
        if (val == null || val <= 0) return toast(tr('Enter an amount'));
        if (!draft.accountId) return toast(tr('Pick an account'));
        if (!draft.date) return toast(tr('Pick a date'));
        if (draft.type === 'transfer') {
          if (!draft.toAccountId) return toast(tr('Pick the destination account'));
          if (draft.toAccountId === draft.accountId) return toast(tr('Pick two different accounts'));
          draft.categoryId = null;      // transfers are not spending
          delete draft.needsReview;
        } else {
          // A linked refund files under its expense's category
          const linkedTo = draft.type === 'income' ? refundTarget() : null;
          if (linkedTo && linkedTo.categoryId) draft.categoryId = linkedTo.categoryId;
          if (!draft.categoryId) return toast(tr('Pick a category'));
          delete draft.toAccountId;
          delete draft.needsReview;     // manually edited = reviewed
        }
        // Income and transfers never touch the budget, so the flag is meaningless
        if (draft.type !== 'expense') delete draft.excludeFromBudget;
        for (const [k, v] of Object.entries(money())) {
          if (v === undefined) delete draft[k]; else draft[k] = v;
        }
        // Only an income can be a refund, and only of an expense that still exists.
        // It can't give back more than is left on that expense.
        const linkedTo = draft.type === 'income' ? refundTarget() : null;
        if (linkedTo) {
          const left = refundRemaining(linkedTo, draft.id);
          if (draft.amount > left + 0.005) {
            return toast(left >= 0.01
              ? tr('Only {amount} left to refund on this expense', { amount: fmtEUR(left) })
              : tr('That expense is already fully refunded'));
          }
        } else {
          delete draft.refundOf;
        }
        let next = draft;
        if (existing) {
          const row = stored();
          if (!row) { api.close(); return gone(); }
          if (row !== existing) next = withChanges(row, existing, draft);
          // What you changed on an imported row stays yours on every later import
          markEdits(row, next);
        }
        await DB.put('transactions', next);
        if (draft.categoryId) await rememberCategoryPick(draft.categoryId);
        await bumpChanges(1);
        api.close();
        toast(existing ? tr('Saved') : linkedTo ? tr('Refund of {amount} linked', { amount: fmtEUR(draft.amount) })
          : tr('Added {amount}', { amount: fmtEUR(draft.amount) }));
        render();
      })
    });

    const acctLabel = el('label', { text: tr('Account') });
    const catField = el('div', { class: 'field' },
      [el('label', { text: tr('Category') }), catChips]);
    const noteField = el('div', { class: 'field' },
      [el('label', { text: tr('Note') }), note, suggest]);
    const toField = el('div', { class: 'field', style: 'display:none' },
      [el('label', { text: tr('To account') }), toChips]);

    /* Refunds. An income can say which expense it gives money back on; it then
       stops counting as income and comes off that expense instead (refunds.js). */
    const refundTarget = () => {
      if (!draft.refundOf) return null;
      const e = DB.state.transactions.find((x) => x.id === draft.refundOf);
      return e && e.type === 'expense' ? e : null;
    };
    const refundField = el('div', { class: 'field', style: 'display:none' });
    const drawRefund = () => {
      refundField.innerHTML = '';
      const e = refundTarget();
      if (!e) {
        refundField.append(el('button', {
          class: 'btn block ghost', text: tr('↩ It’s a refund of an expense ›'),
          onclick: () => openRefundPickSheet(draft, CSV.parseAmount(amount.value) || 0, (exp) => {
            draft.refundOf = exp.id;
            if (exp.categoryId) { draft.categoryId = exp.categoryId; manualCat = true; }
            const c = DB.category(exp.categoryId);
            if (!note.value.trim()) {
              note.value = draft.note = tr('Refund · {what}', { what: exp.note || (c ? c.name : tr('expense')) });
            }
            if (!(CSV.parseAmount(amount.value) > 0)) {
              amount.value = refundRemaining(exp, draft.id).toFixed(2).replace('.', ',');
              useLocal = false;                      // that's euro
              syncFx();
            }
            suggest.textContent = '';
            drawRefund(); drawCats(); syncSeg();
          })
        }));
        return;
      }
      const c = DB.category(e.categoryId);
      refundField.append(
        el('label', { text: tr('Refund of') }),
        el('div', { class: 'refund-of' }, [
          el('button', { class: 'refund-of-main', onclick: () => openTxSheet(e) }, [
            el('span', { class: 'tx-title', text: (c ? c.icon + ' ' : '') +
              (e.note || (c ? c.name : tr('Expense'))) }),
            el('span', { class: 'tx-sub', text: U.fmtDate(e.date) + ' · ' + fmtEUR(e.amount) +
              (c ? ' · ' + c.name : '') })
          ]),
          el('button', { class: 'btn small ghost', text: tr('Unlink'), onclick: () => {
            delete draft.refundOf; drawRefund(); syncSeg();
          } })
        ]));
    };
    drawRefund();

    /* On an expense: what has come back so far, and a shortcut to record more. */
    let refundsBlock = null;
    if (existing && existing.type === 'expense') {
      const refunds = refundsOf(existing.id);
      const left = refundRemaining(existing);
      if (refunds.length || left >= 0.01) {
        refundsBlock = el('div', { class: 'field refund-block' });
        if (refunds.length) {
          refundsBlock.append(el('label', { text: tr('Refunds') }));
          refunds.forEach((r) => refundsBlock.append(el('button', {
            class: 'refund-of-main', onclick: () => openTxSheet(r)
          }, [
            el('span', { class: 'tx-title', text: '↩ ' + fmtEUR(r.amount) + ' · ' + U.fmtDate(r.date) }),
            el('span', { class: 'tx-sub', text: (r.note || tr('Refund')) +
              (DB.account(r.accountId) ? ' · ' + DB.account(r.accountId).name : '') })
          ])));
        }
        if (left >= 0.01) {
          const c = DB.category(existing.categoryId);
          refundsBlock.append(el('button', {
            class: 'btn block ghost', text: tr('↩ Record a refund'), onclick: () => {
              api.close();
              openTxSheet(null, {
                type: 'income', amount: left, date: U.todayISO(),
                accountId: existing.accountId, categoryId: existing.categoryId,
                note: tr('Refund · {what}', { what: existing.note || (c ? c.name : tr('expense')) }),
                refundOf: existing.id
              });
            }
          }));
        }
      }
    }

    /* Counts toward the daily budget. Reflects the rules when the user hasn't
       spoken, so a charge caught by a category or keyword shows as already out;
       switching it back on records an explicit `false` rather than deleting the
       flag, which would just let the same rule catch it again. */
    const budgetToggle = el('input', { type: 'checkbox' });
    const budgetHint = el('div', { class: 'note-suggest' });
    const syncBudgetToggle = () => {
      const reason = budgetSkipReason(draft);
      budgetToggle.checked = !reason;
      budgetHint.textContent = !reason ? ''
        : reason === 'category' ? tr('This category is set to stay out of the daily budget.')
        : reason === 'keyword' ? tr('A keyword in the note keeps this out of the daily budget.')
        : tr('Kept out of the daily budget — it still counts everywhere else.');
    };
    budgetToggle.addEventListener('change', () => {
      if (budgetToggle.checked) {
        const copy = Object.assign({}, draft); delete copy.excludeFromBudget;
        // Only pin an explicit "count it" when a rule would otherwise exclude it
        if (budgetSkipReason(copy)) draft.excludeFromBudget = false;
        else delete draft.excludeFromBudget;
      } else {
        draft.excludeFromBudget = true;
      }
      syncBudgetToggle();
    });
    note.addEventListener('input', syncBudgetToggle);
    const budgetField = el('div', { class: 'field' }, [
      el('label', { class: 'switch-row', style: 'display:flex' }, [
        el('span', { class: 's-main', text: tr('Counts toward the daily budget') }),
        budgetToggle
      ]),
      budgetHint
    ]);
    syncBudgetToggle();

    // One-tap repeat: your most frequent recent charges, added instantly (undoable)
    if (!existing) {
      const freq = frequentTransactions(5);
      if (freq.length) {
        const chips = el('div', { class: 'chips scroll' });
        const repeat = U.oneTap(async (tx) => {
          const copy = {
            id: null, type: 'expense', amount: tx.amount, date: U.todayISO(),
            categoryId: tx.categoryId, accountId: tx.accountId, note: tx.note
          };
          await DB.put('transactions', copy);
          await bumpChanges(1);
          api.close();
          toastUndo(tr('Added {amount}', { amount: fmtEUR(copy.amount) }), async () => {
            await DB.del('transactions', copy.id);
            await bumpChanges(1);
            render();
          });
          render();
        });
        freq.forEach(({ tx, count }) => {
          const c = DB.category(tx.categoryId);
          chips.append(el('button', { class: 'chip repeat-chip', onclick: () => repeat(tx) }, [
            el('span', { text: c ? c.icon : '•' }),
            // A note-less charge still deserves a name: fall back to its category
            el('span', { text: (tx.note || (c ? c.name : '')).slice(0, 14) }),
            el('span', { class: 'repeat-amt', text: fmtEUR(tx.amount) }),
            el('span', { class: 'repeat-count', text: '×' + count })
          ]));
        });
        body.append(el('div', { class: 'field' }, [
          el('label', { text: tr('Repeat a frequent one') }), chips
        ]));
      }
    }

    body.append(
      seg, amountWrap, fxLine,
      dateField,
      el('div', { class: 'field' }, [acctLabel, acctChips]),
      toField,
      refundField,
      catField,
      noteField,
      budgetField,
      save,
      refundsBlock || ''     // append() would print a null as "null"
    );
    syncSeg();   // apply per-type field visibility now that fields exist

    if (existing) {
      body.append(
        el('div', { class: 'spacer' }),
        el('button', {
          class: 'btn block danger', text: tr('Delete transaction'),
          onclick: U.oneTap(async () => {
            const snapshot = stored();
            if (!snapshot) { api.close(); return gone(); }
            await deleteTransactions([snapshot]);
            await bumpChanges(1);
            api.close();
            toastUndo(tr('Deleted'), async () => {
              await restoreTransactions([snapshot]);
              await bumpChanges(1);
              render();
            });
            render();
          })
        })
      );
    } else {
      setTimeout(() => amount.focus(), 320);
    }
  });
}
