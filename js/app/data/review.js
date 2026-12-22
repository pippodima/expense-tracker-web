/* The review queue: rules applied to past rows, and assigning categories in bulk. */
'use strict';

const reviewQueue = () => {
  const uc = uncategorizedCat();
  return DB.state.transactions.filter((t) => t.needsReview || (uc && t.categoryId === uc.id));
};

/* ---- Questions from the notification log (js/notify.js) ----
   Two notifications from different apps that might be one payment, and money from a
   person that might pay back an expense. Answers about pairs live in meta.notifPairs,
   keyed by the two notifications' ids, so re-importing the file never asks again. */
function notifQuestions() {
  const byExt = new Map();
  DB.state.transactions.forEach((t) => { if (t.externalId) byExt.set(t.externalId, t); });
  const pairs = [];
  for (const [key, d] of Object.entries(DB.state.meta.notifPairs || {})) {
    if (!d || !d.ask) continue;
    const [ia, ib] = key.split('|');
    const a = byExt.get(ia), b = byExt.get(ib);
    if (a && b && a !== b) pairs.push({ key, a, b });
  }
  const refunds = DB.state.transactions.filter((t) => t.askRefund && t.type === 'income' && !t.refundOf);
  return { pairs, refunds };
}

/** Everything Review is waiting on: categories plus the notification questions. */
function reviewCount() {
  const q = notifQuestions();
  return reviewQueue().length + q.pairs.length + q.refunds.length;
}

async function saveNotifPair(key, answer) {
  const pairs = Object.assign({}, DB.state.meta.notifPairs || {});
  pairs[key] = answer;
  await DB.setMeta('notifPairs', pairs);
}

/** A row that came from Google Wallet and the like, by its import id (js/notify.js). */
const fromWalletApp = (t) =>
  /^ntf-(?:GOOGLE|SAMSUNG|APPLE|HUAWEI|GARMIN|FITBIT)?(?:WALLET?|PAY)-/.test(t.externalId || '');

/** Which of the two looks like the paying side: never the Wallet one, else the one whose name is the other's account
    (a card's "PayPal *x" next to PayPal's own row). */
function notifPayer(a, b) {
  if (fromWalletApp(a) !== fromWalletApp(b)) return fromWalletApp(a) ? b : a;
  const names = (t, o) => {
    const acct = DB.account(o.accountId);
    return !!acct && (t.note || '').toLowerCase().includes(acct.name.toLowerCase());
  };
  return names(b, a) && !names(a, b) ? b : a;
}

/** One payment from two apps: keep `keep`, fold the other into it. The kept row
    carries the other's ids, so the next import finds it by either. */
async function foldNotifPair(p, keep) {
  const drop = keep === p.a ? p.b : p.a;
  const { kept, relink } = foldTx(keep, drop);
  if (!keep.userEdited && drop.date < keep.date) kept.date = drop.date;
  // A name that only names the other app ("PayPal *x" on the card) gives way to the
  // other row's, as the import does (js/notify.js)
  const dropAcct = DB.account(drop.accountId);
  if (drop.note && !isEdited(keep) && dropAcct &&
      (keep.note || '').toLowerCase().includes(dropAcct.name.toLowerCase())) kept.note = drop.note;
  await DB.bulkPut('transactions', [kept, ...relink]);
  await DB.del('transactions', drop.id);
  await saveNotifPair(p.key, { same: true, keep: keep.externalId });
  await bumpChanges(1);
}

/** The answer "one payment". When the pair was a Wallet card nobody had placed and a bank
    app, it also says whose card it is: later pairs merge on their own, and the other open
    questions about the two are answered the same way. */
async function mergeNotifPair(p, keep) {
  const ask = (DB.state.meta.notifPairs || {})[p.key] || {};
  await foldNotifPair(p, keep);
  if (!ask.card || !ask.app) return;
  await placeSource(ask.card, '', ask.app);
  await placeSource(ask.app, '', keep.accountId);
  for (;;) {
    const q = notifQuestions().pairs.find(({ key }) => {
      const d = DB.state.meta.notifPairs[key];
      return d.card === ask.card && d.app === ask.app;
    });
    if (!q) break;
    await foldNotifPair(q, notifPayer(q.a, q.b));
  }
}

/** The notification questions, at the top of Review. */
function notifQuestionRows(body, redraw) {
  const { pairs, refunds } = notifQuestions();
  const txLine = (t) => {
    const acct = DB.account(t.accountId);
    return el('div', { class: 'nq-tx' }, [
      el('span', { class: 'nq-main' }, [
        el('span', { class: 'nq-title', text: t.note || tr('Transaction') }),
        el('span', { class: 'nq-sub', text: (acct ? acct.name + ' · ' : '') + U.fmtDate(t.date) })
      ]),
      el('span', { class: 'nq-amt' + (t.type === 'income' ? ' pos' : ''),
        text: (t.type === 'income' ? '+ ' : '− ') + fmtEUR(t.amount) })
    ]);
  };
  if (pairs.length) {
    body.append(el('div', { class: 'sub-title', text: tr('Same payment?') }),
      el('p', { class: 'muted nq-help', text: tr('Two notifications with the same amount. ' +
        'If it was one payment, keep it on the account the money left.') }));
    pairs.forEach((p) => {
      const payer = notifPayer(p.a, p.b);
      const other = payer === p.a ? p.b : p.a;
      const keepBtn = (t, primary) => {
        const acct = DB.account(t.accountId);
        return el('button', { class: 'btn small' + (primary ? ' primary' : ''),
          text: p.a.accountId === p.b.accountId ? tr('One payment')
            : tr('One · keep on {account}', { account: acct ? acct.name : tr('this|account') }),
          onclick: async () => { await mergeNotifPair(p, t); toast(tr('Merged into one')); redraw(); render(); } });
      };
      body.append(el('div', { class: 'nq-card' }, [
        txLine(p.a), txLine(p.b),
        el('div', { class: 'nq-actions' }, [
          keepBtn(payer, true), p.a.accountId === p.b.accountId ? null : keepBtn(other, false),
          el('button', { class: 'btn small ghost', text: tr('Two payments'),
            onclick: async () => { await saveNotifPair(p.key, { same: false }); redraw(); render(); } })
        ].filter(Boolean))
      ]));
    });
  }
  if (refunds.length) {
    body.append(el('div', { class: 'sub-title', text: tr('Money back?') }),
      el('p', { class: 'muted nq-help', text: tr('Link it to the expense it pays back: that ' +
        'expense then shows what it really cost you.') }));
    refunds.forEach((t) => {
      body.append(el('div', { class: 'nq-card' }, [
        txLine(t),
        el('div', { class: 'nq-actions' }, [
          el('button', { class: 'btn small primary', text: tr('Link to an expense'),
            onclick: () => openRefundPickSheet(t, t.amount, async (exp) => {
              const o = { ...t, refundOf: exp.id };
              if (exp.categoryId) o.categoryId = exp.categoryId;
              delete o.askRefund; delete o.needsReview;
              await DB.put('transactions', o);
              await bumpChanges(1);
              toast(tr('Linked')); redraw(); render();
            }) }),
          el('button', { class: 'btn small ghost', text: tr('Not a refund'),
            onclick: async () => {
              const o = { ...t }; delete o.askRefund;
              await DB.put('transactions', o);
              redraw(); render();
            } })
        ])
      ]));
    });
  }
  if (pairs.length || refunds.length) body.append(el('hr', { class: 'sep' }));
}

function ruleMatches(text, rule) {
  if (!text || !rule.keyword) return false;
  if (rule.regex) {
    try { return new RegExp(rule.keyword, 'i').test(text); } catch { return false; }
  }
  return text.toUpperCase().includes(rule.keyword.toUpperCase());
}

/** After saving a rule, offer to retroactively apply it to matching past transactions. */
async function offerApplyRuleToPast(rule) {
  const matches = DB.state.transactions.filter(
    (t) => t.categoryId !== rule.categoryId && ruleMatches(t.note || '', rule));
  if (!matches.length) return;
  const cat = DB.category(rule.categoryId);
  const ok = await confirmSheet(
    trn(matches.length,
      'Apply this rule to {n} past transaction? They’ll be set to {category}.',
      'Apply this rule to {n} past transactions? They’ll be set to {category}.',
      { category: cat ? cat.icon + ' ' + cat.name : tr('this category') }),
    tr('Apply to past'), false);
  if (!ok) return;
  const upd = matches.map((t) => { const o = { ...t, categoryId: rule.categoryId }; delete o.needsReview; return o; });
  await DB.bulkPut('transactions', upd);
  await bumpChanges(upd.length);
  toast(trn(upd.length, '{n} transaction updated', '{n} transactions updated'));
}

/** Re-run the rules over everything still in the review queue. Returns count matched. */
async function applyRulesToUncategorized() {
  const upd = [];
  for (const t of reviewQueue()) {
    const cat = DB.suggestCategory(t.note || '');
    if (cat) { const o = { ...t, categoryId: cat.id }; delete o.needsReview; upd.push(o); }
  }
  if (upd.length) { await DB.bulkPut('transactions', upd); await bumpChanges(upd.length); }
  return upd.length;
}

function openReviewSheet() {
  openSheet(tr('Review imported'), (body, api) => {
    const draw = () => {
      body.innerHTML = '';
      const q = reviewQueue().sort((a, b) => b.date.localeCompare(a.date));
      if (!reviewCount()) {
        body.append(el('div', { class: 'empty', html: '<span class="big">✅</span>' + tr('All caught up') }));
        return;
      }
      notifQuestionRows(body, draw);
      if (!q.length) return;
      body.append(el('p', { class: 'muted', style: 'margin-bottom:10px;line-height:1.5', text:
        trn(q.length, '{n} imported transaction didn’t match any rule. Tap one to give it a category — ' +
          'and optionally teach a rule for next time.',
        '{n} imported transactions didn’t match any rule. Tap one to give it a category — ' +
          'and optionally teach a rule for next time.') }));
      body.append(el('button', {
        class: 'btn block small', style: 'margin-bottom:12px',
        text: tr('Apply existing rules to all'),
        onclick: async () => {
          const n = await applyRulesToUncategorized();
          toast(n ? tr('{n} categorized by rules', { n }) : tr('No rules matched these yet'));
          draw(); render();
        }
      }));

      // Smart suggestions: same place appearing repeatedly -> categorize the whole group
      const clusters = groupByMerchant(q).filter((g) => g.count >= 2);
      if (clusters.length) {
        body.append(el('div', { class: 'sub-title', text:
          tr('Categorize a whole place at once') }));
        clusters.slice(0, 6).forEach((g) => {
          body.append(el('button', { class: 'sub-suggest suggest-btn',
            onclick: () => openBulkAssignSheet(g, draw) }, [
            el('div', { class: 'sub-main' }, [
              el('div', { class: 'sub-name', text: g.label }),
              el('div', { class: 'sub-sub', text: trn(g.count, '{n} transaction', '{n} transactions') + ' · ' + fmtEUR(g.total) })
            ]),
            el('span', { class: 's-chev', text: '›' })
          ]));
        });
        body.append(el('hr', { class: 'sep' }));
      }
      q.forEach((t) => {
        body.append(el('button', { class: 'tx-row', onclick: () => openAssignSheet(t, draw) }, [
          el('span', { class: 'tx-icon', text: '❓', style: 'background:' + U.tintOf('blue') }),
          el('span', { class: 'tx-main' }, [
            el('span', { class: 'tx-title', text: t.note || tr('Transaction') }),
            el('span', { class: 'tx-sub', text: U.fmtDate(t.date) })
          ]),
          el('span', { class: 'tx-amt' + (t.type === 'income' ? ' pos' : ''),
            text: (t.type === 'income' ? '+ ' : '− ') + fmtEUR(t.amount) })
        ]));
      });
    };
    draw();
  });
}

/** Assign every transaction from one place at once, optionally teaching a rule. */
function openBulkAssignSheet(group, onDone) {
  openSheet(group.label, (body, api) => {
    let chosen = null;
    const chips = el('div', { class: 'chips' });
    const drawChips = () => {
      chips.innerHTML = '';
      orderedCategories().forEach((c) => {
        chips.append(el('button', {
          class: 'chip' + (chosen === c.id ? ' active' : ''),
          onclick: () => { chosen = c.id; drawChips(); }
        }, [
          el('span', { class: 'dot', style: 'background:' + U.colorOf(c.color) }),
          el('span', { text: c.icon + ' ' + c.name })
        ]));
      });
    };
    drawChips();
    const ruleToggle = el('input', { type: 'checkbox' });
    ruleToggle.checked = true;
    body.append(
      el('p', { class: 'muted', style: 'margin-bottom:12px;line-height:1.5', text:
        trn(group.count, '{n} transaction from this place, {amount} in total. Pick one category for all of them.',
          '{n} transactions from this place, {amount} in total. Pick one category for all of them.',
          { amount: fmtEUR(group.total) }) }),
      el('div', { class: 'field' }, [el('label', { text: tr('Category') }), chips]),
      el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:14px' },
        [ruleToggle, el('span', { text: tr('Also create a rule for “{text}”', { text: group.key }) })]),
      el('button', { class: 'btn block primary', text: tr('Assign all {n}', { n: group.count }),
        onclick: async () => {
          if (!chosen) return toast(tr('Pick a category'));
          const upd = group.txs.map((t) => {
            const o = { ...t, categoryId: chosen };
            delete o.needsReview;
            return o;
          });
          await DB.bulkPut('transactions', upd);
          if (ruleToggle.checked) {
            await DB.put('rules', { id: null, keyword: group.key, categoryId: chosen });
          }
          await bumpChanges(upd.length);
          api.close();
          toast(tr('{n} categorized', { n: upd.length }));
          onDone(); render();
        } })
    );
  }, { tall: true });
}

function openAssignSheet(t, onDone) {
  openSheet(tr('Pick a category'), (body, api) => {
    let chosen = null;
    const chips = el('div', { class: 'chips' });
    const drawChips = () => {
      chips.innerHTML = '';
      orderedCategories().forEach((c) => {
        chips.append(el('button', {
          class: 'chip' + (chosen === c.id ? ' active' : ''),
          onclick: () => { chosen = c.id; drawChips(); }
        }, [
          el('span', { class: 'dot', style: 'background:' + U.colorOf(c.color) }),
          el('span', { text: c.icon + ' ' + c.name })
        ]));
      });
    };
    drawChips();

    // Suggest the description itself, exactly as written. Shorten it here when it
    // carries parts that change every time (dates, card digits), or it won't match again.
    const guess = (t.note || '').trim();
    const ruleToggle = el('input', { type: 'checkbox' });
    ruleToggle.checked = !!guess;
    const pattern = el('input', { type: 'text', value: guess, autocapitalize: 'characters' });
    const regexToggle = el('input', { type: 'checkbox' });

    body.append(
      el('p', { style: 'font-weight:600;margin-bottom:2px', text: t.note || tr('Transaction') }),
      el('p', { class: 'muted', style: 'margin-bottom:12px', text:
        U.fmtDate(t.date) + ' · ' + (t.type === 'income' ? '+' : '−') + fmtEUR(t.amount) }),
      el('div', { class: 'field' }, [el('label', { text: tr('Category') }), chips]),
      el('hr', { class: 'sep' }),
      el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:10px' },
        [ruleToggle, el('span', { text: tr('Also create a rule so this is automatic next time') })]),
      el('div', { class: 'field' }, [el('label', { text: tr('When the description contains…') }), pattern]),
      el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:14px' },
        [regexToggle, el('span', { text: tr('Treat as regular expression') })]),
      el('button', {
        class: 'btn block primary', text: tr('Assign'),
        onclick: async () => {
          if (!chosen) return toast(tr('Pick a category'));
          const upd = { ...t, categoryId: chosen };
          delete upd.needsReview;
          await DB.put('transactions', upd);
          if (ruleToggle.checked && pattern.value.trim()) {
            await DB.put('rules', {
              id: null, keyword: pattern.value.trim(),
              regex: regexToggle.checked || undefined, categoryId: chosen
            });
            // Let the new rule sweep the rest of the queue too.
            let swept = 0;
            for (const other of reviewQueue()) {
              const cat = DB.suggestCategory(other.note || '');
              if (cat) {
                const o = { ...other, categoryId: cat.id };
                delete o.needsReview;
                await DB.put('transactions', o);
                swept++;
              }
            }
            if (swept) toast(tr('Rule applied to {n} transactions', { n: swept + 1 }));
          }
          await bumpChanges(1);
          api.close();
          onDone();
        }
      })
    );
  });
}
