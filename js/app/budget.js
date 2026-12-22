/* Budgets: the daily allowance, expenses kept out of it, per-category limits, the budget card and sheets. */
'use strict';

/* ======================= Budget ======================= */

/** The month's budget in euros. A month planned on its own (meta.plan, plan.js)
    has its own amount; any other month takes the default. A default set per day stays
    per day, so a 31-day month holds more than a 28-day one; a monthly amount is the
    same every month. `ignorePlan` gives the default even for a planned month. */
function budgetAmountFor(y, m0, ignorePlan) {
  const plan = DB.state.meta.plan;
  const pm = !ignorePlan && plan && plan.months &&
    plan.months[y + '-' + String(m0 + 1).padStart(2, '0')];
  if (pm && pm.budget > 0) return pm.budget;
  const b = DB.state.meta.budget;
  if (!b) return 0;
  if (b.perDay > 0) return Math.round(b.perDay * new Date(y, m0 + 1, 0).getDate() * 100) / 100;
  return b.amount > 0 ? b.amount : 0;
}

/* Daily budget that redistributes: whatever budget is left is spread evenly over
   the days still remaining in the month. Underspend today and every remaining day
   (including tomorrow) grows by leftover / days-left; overspend and they shrink. */
function budgetStatus() {
  if (ui.period.type !== 'month') return null;
  const { y, m0 } = ui.period;
  const amount = budgetAmountFor(y, m0);
  if (!amount) return null;
  // A planned month works even with no default budget; the mode is always the default's
  const b = DB.state.meta.budget || { mode: 'daily' };
  const plan = DB.state.meta.plan;
  const pm = (plan && plan.months && plan.months[y + '-' + String(m0 + 1).padStart(2, '0')]) || null;
  const planned = !!(pm && pm.budget > 0);
  const D = new Date(y, m0 + 1, 0).getDate();
  const r = U.monthRange(y, m0);
  const txs = ledger();                 // refunds come off the expense they refund
  const exp = txs.filter(
    (t) => t.type === 'expense' && t.date >= r.from && t.date <= r.to &&
      countsInBudget(t));
  const spentMonth = exp.reduce((s, t) => s + t.amount, 0);
  // Kept out of the allowance but still spent: shown so the meter stays believable
  const excludedMonth = txs.filter(
    (t) => t.type === 'expense' && t.date >= r.from && t.date <= r.to &&
      budgetSkipReason(t)).reduce((s, t) => s + t.amount, 0);
  const today = U.todayISO();
  const isCurrent = today >= r.from && today <= r.to;
  const out = {
    amount, mode: b.perDay > 0 ? 'daily' : (b.mode || 'monthly'), D, spentMonth, excludedMonth,
    // A planned month has its own total, so the default's per-day figure doesn't apply
    perDay: b.perDay > 0 && !planned ? b.perDay : null,
    planned, planNote: (pm && pm.note) || '',
    defaultAmount: planned ? budgetAmountFor(y, m0, true) : amount,
    // Every month has a base, not just the current one: a past month in daily mode
    // used to print "0,00 €/day base"
    dailyBase: amount / D,
    monthRemaining: amount - spentMonth, isCurrent
  };
  if (out.mode === 'daily' && isCurrent) {
    const d = Number(today.slice(8));                     // day of month, 1-indexed
    // A month's total imported from a yearly sheet is spending already behind you,
    // whatever its storage date says: never "today", never "ahead".
    const before = (t) => t.date < today || isMonthlyTotal(t);
    const spentBefore = exp.filter(before).reduce((s, t) => s + t.amount, 0);
    const spentToday = exp.filter((t) => t.date === today && !before(t)).reduce((s, t) => s + t.amount, 0);
    // Anything dated after today is already spoken for — it used to count in the
    // month total but not in any daily figure, so a rent booked ahead silently
    // inflated every remaining day's allowance.
    const committedAhead = exp.filter((t) => t.date > today && !before(t)).reduce((s, t) => s + t.amount, 0);
    // Today's allowance = budget still unspent and uncommitted, spread over the
    // days left (incl. today).
    const daysLeftIncl = D - d + 1;
    const todayBudget = (amount - spentBefore - committedAhead) / daysLeftIncl;
    // Tomorrow's preview: leftover after today, spread over the days after today.
    const daysLeftAfter = D - d;
    const tomorrowBudget = daysLeftAfter > 0
      ? (amount - spentBefore - spentToday - committedAhead) / daysLeftAfter
      : null;                                             // today is the last day
    Object.assign(out, {
      d, spentBefore, spentToday, committedAhead, todayBudget,
      todayRemaining: todayBudget - spentToday, tomorrowBudget, daysLeftAfter
    });
  }
  return out;
}

/* ---- Expenses that shouldn't shape the daily allowance ----
   A car repair or an annual insurance bill is real money, but averaging it across
   the days left says "you have nothing to spend for three weeks", which is wrong
   and unhelpful at once. Such an expense is kept out of the *allowance* only: it
   still counts in Net, Stats, category totals and the account balance. */

function budgetSkipCfg() {
  return Object.assign({ categories: [], keywords: [] }, DB.state.meta.budgetSkip || {});
}

/** 'once' | 'category' | 'keyword' when this expense sits outside the budget,
    else null. `excludeFromBudget` is deliberately tri-state: true and false are
    the user's explicit word either way, and undefined defers to the rules — so
    re-including one charge doesn't mean abandoning the rule that caught it. */
function budgetSkipReason(t) {
  if (t.excludeFromBudget === true) return 'once';
  if (t.excludeFromBudget === false) return null;
  const cfg = budgetSkipCfg();
  if (t.categoryId && cfg.categories.includes(t.categoryId)) return 'category';
  const note = String(t.note || '').toLowerCase();
  if (note) {
    for (const k of cfg.keywords) {
      const text = String(k && k.text || '').trim().toLowerCase();
      if (text && note.includes(text)) return 'keyword';
    }
  }
  return null;
}

/** Should this transaction draw down the ordinary monthly budget? */
function countsInBudget(t) {
  if (budgetSkipReason(t)) return false;
  const trip = tripExpenseOf(t);
  return !(trip && trip.budget > 0);   // only a budgeted trip has its own pot
}

/* Expenses in the shown month that are far out of line with what this user
   normally spends in that same category. Deliberately relative, not a size
   threshold: rent is the largest line every month and must never be flagged,
   while a 35 € charge in a category that usually sees 8 € should be. */
function budgetOutliers() {
  const FACTOR = 3;         // at least 3x the category's own median
  const MIN_HISTORY = 4;    // fewer past charges than this and we can't judge
  if (ui.period.type !== 'month') return [];
  const r = U.monthRange(ui.period.y, ui.period.m0);
  // Six months back. Built through Date so the year rolls; U.monthRange composes
  // the string arithmetically and would render a negative month as "2026--5".
  const p = new Date(ui.period.y, ui.period.m0 - 6, 1);
  const priorFrom = p.getFullYear() + '-' +
    String(p.getMonth() + 1).padStart(2, '0') + '-01';
  const txs = ledger();
  const candidates = txs.filter(
    (t) => t.type === 'expense' && t.date >= r.from && t.date <= r.to &&
      t.excludeFromBudget === undefined && !budgetSkipReason(t) && t.categoryId &&
      !isMonthlyTotal(t));                                // a total isn't an unusual purchase
  if (!candidates.length) return [];

  const history = new Map();       // categoryId -> past amounts, this month excluded
  for (const t of txs) {
    if (t.type !== 'expense' || !t.categoryId || isMonthlyTotal(t)) continue;
    if (t.date >= r.from || t.date < priorFrom) continue;
    if (!history.has(t.categoryId)) history.set(t.categoryId, []);
    history.get(t.categoryId).push(t.amount);
  }

  const out = [];
  for (const t of candidates) {
    if (isProtectedRecurring(t)) continue;              // a confirmed subscription
    const past = history.get(t.categoryId);
    if (!past || past.length < MIN_HISTORY) continue;   // no basis to judge
    const typical = median(past);
    if (!(typical > 0)) continue;
    const ratio = t.amount / typical;
    if (ratio < FACTOR) continue;
    /* An amount this category has already seen twice is a standing charge, not an
       anomaly. Without this, rent filed under "Bills" reads as "9× your usual"
       every single month — the utilities drag the median down, and each month's
       rent is a fresh transaction, so the prompt would never stop. */
    const near = past.filter((a) =>
      Math.abs(a - t.amount) <= Math.max(1, t.amount * 0.05)).length;
    if (near >= 2) continue;
    out.push({ tx: t, typical, ratio });
  }
  return out.sort((a, b) => b.tx.amount - a.tx.amount).slice(0, 3);
}

/* ---- What your history suggests, for setting a budget up ----
   Both look at the most recent complete months that have any spending, however old:
   a yearly sheet from last year is still the best guess there is. */

/** The last `n` complete months (before this one) with expenses, oldest first. */
function recentSpendMonths(n) {
  const cur = U.todayISO().slice(0, 7);
  const months = new Map();                    // 'YYYY-MM' -> expenses
  for (const t of ledger()) {
    if (t.type !== 'expense' || !t.date) continue;
    const k = t.date.slice(0, 7);
    if (k >= cur) continue;
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(t);
  }
  return [...months.keys()].sort().slice(-n).map((key) => ({ key, txs: months.get(key) }));
}

/** Categories that cost the same every month — rent, internet, a phone plan: in at
    least 3 of the last 4 months, each time within 2 % (or 1 €) of their usual
    amount. Tight on purpose: a yearly sheet stores one total per category per
    month, so everyday spending like dining out can look steady at ±15 %, while real
    fixed costs repeat almost to the cent. Ones already kept out of the budget
    aren't offered again. Biggest first. */
function fixedCategoryCandidates() {
  const months = recentSpendMonths(4);
  if (months.length < 3) return [];
  const skip = new Set(budgetSkipCfg().categories);
  const sums = new Map();                      // categoryId -> one total per month
  months.forEach(({ txs }) => {
    const m = new Map();
    txs.forEach((t) => {
      if (t.categoryId && !skip.has(t.categoryId)) m.set(t.categoryId, (m.get(t.categoryId) || 0) + t.amount);
    });
    m.forEach((v, id) => { if (!sums.has(id)) sums.set(id, []); sums.get(id).push(v); });
  });
  const out = [];
  sums.forEach((vals, id) => {
    if (vals.length < 3) return;
    const typical = median(vals);
    if (typical > 0 && vals.every((v) => Math.abs(v - typical) <= Math.max(1, typical * 0.02))) {
      out.push({ id, typical });
    }
  });
  return out.sort((a, b) => b.typical - a.typical);
}

/** A starting daily budget: what you usually spent per day over the last 3 months
    with spending, counting only what the budget would count (and leaving out
    `extraSkip` categories too). Whole euros; null with no history. */
function suggestDailyBudget(extraSkip) {
  const skip = new Set(extraSkip || []);
  const rates = recentSpendMonths(3).map(({ key, txs }) => {
    const [y, m] = key.split('-').map(Number);
    const spent = txs.filter((t) => countsInBudget(t) && !skip.has(t.categoryId))
      .reduce((s, t) => s + t.amount, 0);
    return spent / new Date(y, m, 0).getDate();
  }).filter((r) => r > 0);
  if (!rates.length) return null;
  return Math.max(1, Math.round(median(rates)));
}

/** One line for Settings: "25,00 € a day" or "800,00 € a month · monthly cap". */
function budgetSummary() {
  const b = DB.state.meta.budget;
  const n = plannedMonthsAhead();
  const planned = n ? ' · ' + trn(n, '{n} month planned', '{n} months planned') : '';
  if (!b || !(b.perDay > 0 || b.amount > 0)) return n ? tr('No default') + planned : null;
  if (b.perDay > 0) return tr('{amount} a day', { amount: fmtEUR(b.perDay) }) + planned;
  return tr('{amount} a month', { amount: fmtEUR(b.amount) }) + ' · ' +
    (b.mode === 'daily' ? tr('spread per day') : tr('monthly cap')) + planned;
}

/* ---- Per-category budgets: { categoryId: monthlyAmount } ---- */
const catBudgets = () => DB.state.meta.categoryBudgets || {};

/** A category's limit in one month: that month's plan if it sets one, else the default. */
function catLimitFor(catId, y, m0) {
  const plan = DB.state.meta.plan;
  const pm = plan && plan.months && plan.months[y + '-' + String(m0 + 1).padStart(2, '0')];
  if (pm && pm.cats && pm.cats[catId] > 0) return pm.cats[catId];
  return catBudgets()[catId] || null;
}

/** Spend vs limit for one category in the given month range. */
function catBudgetStatus(catId, range) {
  const r = range || periodRange();
  const limit = catLimitFor(catId, Number(r.from.slice(0, 4)), Number(r.from.slice(5, 7)) - 1);
  if (!limit) return null;
  const spent = ledger()
    .filter((t) => t.type === 'expense' && t.categoryId === catId && inRange(t, r) &&
      countsInBudget(t))
    .reduce((s, t) => s + t.amount, 0);
  return { limit, spent, remaining: limit - spent,
    pct: limit > 0 ? Math.min(100, (spent / limit) * 100) : 0, over: spent > limit };
}

function openCategoryBudgetsSheet() {
  openSheet(tr('Category limits'), (body, api) => {
    body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:14px', text:
      tr('Optional monthly limit per category, on top of the overall budget. Leave a field ' +
      'empty for no limit.') }));
    const inputs = DB.state.categories.map((c) => {
      const cur = catBudgets()[c.id];
      const input = el('input', { type: 'text', inputmode: 'decimal', placeholder: '—',
        value: cur ? String(cur).replace('.', ',') : '' });
      body.append(el('div', { class: 'catlimit-row' }, [
        el('span', { class: 'cat-cell-icon', text: c.icon,
          style: 'background:' + U.tintOf(c.color) }),
        el('span', { class: 'catlimit-name', text: c.name }),
        el('span', { class: 'catlimit-input' }, [input, el('span', { class: 'muted', text: '€' })])
      ]));
      return { c, input };
    });
    body.append(el('div', { class: 'spacer' }), el('button', {
      class: 'btn block primary', text: tr('Save limits'), onclick: async () => {
        const next = {};
        for (const { c, input } of inputs) {
          const v = CSV.parseAmount(input.value);
          if (v != null && v > 0) next[c.id] = Math.round(v * 100) / 100;
        }
        await DB.setMeta('categoryBudgets', next);
        api.close(); toast(tr('Category limits saved')); render();
      }
    }));
  }, { tall: true });
}

/* Two standing ways to keep spending out of the daily allowance: a whole category
   that simply isn't daily spending, and a keyword in the note — the same idea as
   the category rules, so it needs no new concept explaining. */
function openBudgetSkipSheet() {
  openSheet(tr('Not daily spending'), (body, api) => {
    const cfg = budgetSkipCfg();
    const cats = new Set(cfg.categories);
    let keywords = cfg.keywords.map((k) => ({ id: k.id || U.uid(), text: k.text }));

    body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:14px', text:
      tr('Spending kept out of the daily allowance, so one heavy month doesn\'t leave ' +
      'you with nothing to spend for three weeks. It still counts in your balance, ' +
      'Net and every stat — it just doesn\'t shape the per-day figure.') }));

    body.append(el('div', { class: 'field' },
      [el('label', { text: tr('Categories that aren\'t daily spending') })]));
    DB.state.categories.forEach((c) => {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = cats.has(c.id);
      cb.addEventListener('change', () => {
        if (cb.checked) cats.add(c.id); else cats.delete(c.id);
      });
      body.append(el('label', { class: 'switch-row' }, [
        el('span', { class: 'cat-cell-icon', text: c.icon,
          style: 'background:' + U.tintOf(c.color) }),
        el('span', { class: 's-main', text: c.name }),
        cb
      ]));
    });

    body.append(el('hr', { class: 'sep' }),
      el('div', { class: 'field' }, [el('label', { text: tr('Keywords in the note') })]),
      el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
        tr('Any expense whose note contains one of these stays out of the daily budget. ' +
        'Case doesn\'t matter. Useful for things like TASSE, ASSICURAZIONE or DENTISTA.') }));

    const list = el('div');
    const drawList = () => {
      list.innerHTML = '';
      if (!keywords.length) {
        list.append(el('p', { class: 'muted', text: tr('No keywords yet.') }));
      }
      keywords.forEach((k) => {
        list.append(el('div', { class: 'rule-row' }, [
          el('span', { class: 'rule-kw', text: k.text }),
          el('button', { class: 'btn small ghost', text: tr('Remove'), onclick: () => {
            keywords = keywords.filter((x) => x.id !== k.id); drawList();
          } })
        ]));
      });
    };
    drawList();

    const input = el('input', { type: 'text', placeholder: tr('e.g. ASSICURAZIONE'),
      autocomplete: 'off', autocapitalize: 'characters' });
    const add = () => {
      const text = input.value.trim();
      if (!text) return;
      if (keywords.some((k) => k.text.toLowerCase() === text.toLowerCase())) {
        return toast(tr('Already there'));
      }
      keywords.push({ id: U.uid(), text });
      input.value = ''; drawList();
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); });

    body.append(list, el('div', { class: 'field-row' }, [
      el('div', { class: 'field', style: 'flex:1' }, [input]),
      el('button', { class: 'btn', text: tr('Add'), onclick: add })
    ]));

    body.append(el('div', { class: 'spacer' }), el('button', {
      class: 'btn block primary', text: tr('Save'), onclick: async () => {
        await DB.setMeta('budgetSkip', { categories: [...cats], keywords });
        api.close(); toast(tr('Saved')); render();
      }
    }));
  }, { tall: true });
}

function meter(value, max) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const over = value > max && max > 0;
  return el('div', { class: 'meter' + (over ? ' over' : '') },
    [el('div', { class: 'meter-fill', style: 'width:' + pct + '%' })]);
}

/** Why today's allowance isn't the plain daily base, in one sentence:
    "▼ 1,05 € below the 25,81 € base: 181,00 € spent earlier, spread over the 25 days
    left." Null when today is exactly the base, or there's no daily figure. */
function budgetWhyText(bs) {
  if (bs.mode !== 'daily' || !bs.isCurrent) return null;
  const shift = bs.todayBudget - bs.dailyBase;
  if (Math.abs(shift) < 0.005) return null;
  const before = fmtEUR(bs.spentBefore), ahead = fmtEUR(bs.committedAhead);
  const why = bs.spentBefore > 0 && bs.committedAhead > 0
    ? tr('{before} spent earlier and {ahead} booked ahead', { before, ahead })
    : bs.spentBefore > 0 ? tr('{before} spent earlier', { before })
    : bs.committedAhead > 0 ? tr('{ahead} booked ahead', { ahead })
    : tr('nothing spent so far this month');
  const p = { shift: fmtEUR(Math.abs(shift)), base: fmtEUR(bs.dailyBase), why };
  const left = bs.D - bs.d + 1;
  return shift > 0
    ? trn(left, '▲ {shift} above the {base} base: {why}, spread over the {n} day left.',
      '▲ {shift} above the {base} base: {why}, spread over the {n} days left.', p)
    : trn(left, '▼ {shift} below the {base} base: {why}, spread over the {n} day left.',
      '▼ {shift} below the {base} base: {why}, spread over the {n} days left.', p);
}

/** One-off spikes this month, each offered for leaving out — never decided for you. */
function budgetOutlierRows() {
  return budgetOutliers().map((o) => {
    const c = DB.category(o.tx.categoryId);
    const apply = async (exclude) => {
      // o.tx may be a ledger() copy (a partly refunded expense): write the stored row
      await DB.put('transactions', Object.assign({}, rawTx(o.tx), { excludeFromBudget: exclude }));
      await bumpChanges(1);
      render();
      if (exclude) toast(tr('Left out of the daily budget'));
    };
    return el('div', { class: 'budget-outlier' }, [
      el('div', { class: 'bo-main' }, [
        el('div', { class: 'bo-title', text: fmtEUR(o.tx.amount) + ' · ' +
          (c ? c.name : tr('Uncategorized')) }),
        el('div', { class: 'bo-sub muted', text: tr('{times}× your usual {amount} — leave it out of the daily budget?',
          { times: Math.round(o.ratio), amount: fmtEUR(o.typical) }) })
      ]),
      el('div', { class: 'bo-actions' }, [
        el('button', { class: 'btn small', text: tr('Keep'), onclick: () => apply(false) }),
        el('button', { class: 'btn small primary', text: tr('Leave out'), onclick: () => apply(true) })
      ])
    ]);
  });
}

/* The top of Home when a budget is set: one big number — what's left to spend today
   (or this month, for a monthly cap) — with today's bar and tomorrow under it, then
   the month's progress. Why the number moved lives one tap away, in its own sheet,
   instead of a paragraph on the main screen. `compact` shrinks it when a running
   trip already holds the big number. */
function budgetBlock(bs, opts) {
  const compact = !!(opts && opts.compact);
  const daily = bs.mode === 'daily' && bs.isCurrent;
  const big = daily ? bs.todayRemaining : bs.monthRemaining;
  const daysLeft = bs.isCurrent ? bs.D - Number(U.todayISO().slice(8)) + 1 : 0;
  const daysText = daysLeft === 1 ? tr('last day') : tr('{n} days left', { n: daysLeft });
  const wrap = el('section', { class: 'bud' + (compact ? ' compact' : '') }, [
    el('div', { class: 'bud-label', text: daily
      ? (big >= 0 ? tr('Left to spend today') : tr('Over budget today'))
      : (big >= 0 ? tr('Left this month') : tr('Over budget this month')) }),
    el('div', { class: 'bud-value ' + (big > 0.005 ? 'pos' : big < -0.005 ? 'neg' : ''),
      text: fmtEUR(Math.abs(big)) })
  ]);
  const details = el('button', { class: 'bud-more', onclick: () => openBudgetWhySheet(bs),
    text: daily ? tr('Why this amount ›') : tr('Details ›') });

  if (daily) {
    wrap.append(
      meter(bs.spentToday, Math.max(bs.todayBudget, bs.spentToday, 0.01)),
      el('div', { class: 'bud-meta' }, [
        el('span', { text: bs.todayBudget > 0
          ? tr('{spent} spent of {total}', { spent: fmtEUR(bs.spentToday), total: fmtEUR(bs.todayBudget) })
          : tr('This month’s budget is used up') }),
        el('span', { text: bs.tomorrowBudget != null
          ? tr('Tomorrow {amount}', { amount: fmtEUR(bs.tomorrowBudget) }) : tr('Last day of the month') })
      ]),
      el('button', { class: 'bud-month', onclick: () => openBudgetWhySheet(bs) }, [
        el('div', { class: 'bud-month-row' }, [
          // A planned month goes by its note ("Holidays"), so the card says why it's bigger
          el('span', { class: 'bud-month-name', text: bs.planned ? (bs.planNote || tr('Planned month')) : tr('This month') }),
          el('span', { class: 'bud-month-amt', text: tr('{spent} of {total}', { spent: fmtEUR(bs.spentMonth), total: fmtEUR(bs.amount) }) })
        ]),
        meter(bs.spentMonth, bs.amount),
        el('div', { class: 'bud-month-row sub' }, [
          el('span', { text: (bs.monthRemaining >= 0
            ? tr('{amount} left', { amount: fmtEUR(bs.monthRemaining) })
            : tr('{amount} over', { amount: fmtEUR(-bs.monthRemaining) })) +
            ' · ' + daysText }),
          el('span', { class: 'bud-more', text: tr('Why this amount ›') })
        ])
      ])
    );
  } else {
    wrap.append(
      meter(bs.spentMonth, bs.amount),
      el('div', { class: 'bud-meta' }, [
        el('span', { class: 'bud-month-amt', text: tr('{spent} spent of {total}', { spent: fmtEUR(bs.spentMonth), total: fmtEUR(bs.amount) }) +
          (bs.planned ? ' · ' + (bs.planNote || tr('planned')) : '') }),
        bs.isCurrent ? el('span', { text: daysText }) : null
      ]),
      details
    );
  }
  budgetOutlierRows().forEach((row) => wrap.append(row));
  return wrap;
}

/** Everything behind the big number: the base, what moved it, what's kept out. */
function openBudgetWhySheet(bs) {
  const daily = bs.mode === 'daily' && bs.isCurrent;
  openSheet(daily ? tr('Today’s budget') : tr('This month’s budget'), (body, api) => {
    const row = (label, value) => el('div', { class: 'why-row' }, [
      el('span', { text: label }), el('span', { class: 'why-val', text: value })]);
    const skipCount = budgetSkipCfg().categories.length + budgetSkipCfg().keywords.length;
    const parts = [];
    if (daily) {
      parts.push(
        el('p', { class: 'why-lead', text: budgetWhyText(bs) ||
          tr('Today is exactly the daily base: nothing has moved it yet.') }),
        row(tr('Daily base'), bs.perDay ? tr('{amount} a day', { amount: fmtEUR(bs.perDay) })
          : tr('{base} ({amount} ÷ {days} days)',
            { base: fmtEUR(bs.dailyBase), amount: fmtEUR(bs.amount), days: bs.D })),
        row(tr('Today’s allowance'), fmtEUR(bs.todayBudget)),
        row(tr('Spent today'), fmtEUR(bs.spentToday)),
        row(tr('Tomorrow'), bs.tomorrowBudget != null ? fmtEUR(bs.tomorrowBudget) : tr('Last day of the month')),
        el('p', { class: 'muted why-note', text: tr('Whatever you don’t spend today is shared ' +
          'over the days left, so tomorrow grows. Spend more and the days left shrink.') }));
    }
    if (bs.planned) {
      parts.push(row(tr('Planned for this month') + (bs.planNote ? ' (' + bs.planNote + ')' : ''),
        bs.defaultAmount
          ? tr('{amount} instead of {usual}', { amount: fmtEUR(bs.amount), usual: fmtEUR(bs.defaultAmount) })
          : fmtEUR(bs.amount)));
    }
    parts.push(
      row(tr('Spent this month'), tr('{spent} of {total}', { spent: fmtEUR(bs.spentMonth), total: fmtEUR(bs.amount) })),
      row(bs.monthRemaining >= 0 ? tr('Left this month') : tr('Over this month'), fmtEUR(Math.abs(bs.monthRemaining))));
    if (bs.committedAhead > 0) parts.push(row(tr('Booked on later days'), fmtEUR(bs.committedAhead)));
    if (bs.excludedMonth > 0) parts.push(row(tr('Kept out of the budget'), fmtEUR(bs.excludedMonth)));
    parts.push(
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn block', text: tr('What’s kept out') + (skipCount ? ' (' + skipCount + ')' : ''),
        onclick: () => { api.close(); openBudgetSkipSheet(); } }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn block primary', text: tr('Edit budget'),
        onclick: () => { api.close(); openBudgetSheet(); } }));
    body.append(...parts);
  });
}

/* ---- Setting the budget: per day or per month ----
   People think "about 25 € a day", so that's the default way in; a monthly figure
   works too, and each shows the other as you type. A per-day budget is stored as
   `perDay` and stays per day across months; `amount` is kept alongside for older
   copies of the app reading a backup. */
function budgetInputs(init) {
  const today = U.todayISO();
  const D = new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
  let unit = init.unit || 'day';
  let mode = init.mode || 'daily';
  let touched = false;
  const plain = (v) => String(Math.round(v * 100) / 100).replace('.', ',');
  const input = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': tr('Budget amount'),
    value: init.value ? plain(init.value) : '' });
  const bDay = el('button', { type: 'button', text: tr('A day') });
  const bMonth = el('button', { type: 'button', text: tr('A month') });
  const conv = el('div', { class: 'bud-conv muted' });
  const bSpread = el('button', { type: 'button', text: tr('Spread per day') });
  const bCap = el('button', { type: 'button', text: tr('One monthly cap') });
  const modeWrap = el('div', { class: 'field bud-mode' }, [
    el('label', { text: tr('A monthly amount is') }),
    el('div', { class: 'seg' }, [bSpread, bCap])
  ]);
  const val = () => {
    const v = CSV.parseAmount(input.value);
    return v != null && v > 0 ? v : null;
  };
  const sync = () => {
    bDay.className = unit === 'day' ? 'active' : '';
    bMonth.className = unit === 'month' ? 'active' : '';
    bSpread.className = mode === 'daily' ? 'active' : '';
    bCap.className = mode === 'monthly' ? 'active' : '';
    input.placeholder = unit === 'day' ? '25' : '800';
    modeWrap.hidden = !(init.showMode && unit === 'month');
    const v = val();
    conv.textContent = v == null
      ? (unit === 'day' ? tr('What you can spend on an ordinary day.') : tr('Your limit for the whole month.'))
      : unit === 'day' ? tr('≈ {amount} this month ({days} days)', { amount: fmtEUR(v * D), days: D })
      : mode === 'daily' ? tr('≈ {amount} a day this month', { amount: fmtEUR(v / D) })
      : tr('One limit for the whole month, with no daily figure');
  };
  // Switching back without typing restores what was there, so 800 a month doesn't
  // come back as 800,11 after a round trip through 25,81 a day
  const memo = {};
  let converted = null;
  const switchUnit = (u) => {
    if (u === unit) return;
    const v = val();
    const back = converted !== null && input.value === converted && memo[u];
    memo[unit] = input.value;
    if (back) input.value = memo[u];
    else if (v != null) input.value = plain(u === 'month' ? v * D : v / D);
    converted = input.value;
    unit = u;
    sync();
  };
  bDay.addEventListener('click', () => switchUnit('day'));
  bMonth.addEventListener('click', () => switchUnit('month'));
  bSpread.addEventListener('click', () => { mode = 'daily'; sync(); });
  bCap.addEventListener('click', () => { mode = 'monthly'; sync(); });
  input.addEventListener('input', () => { touched = true; sync(); });
  sync();
  return {
    nodes: [
      el('div', { class: 'amount-wrap' }, [el('span', { class: 'cur', text: '€' }), input]),
      el('div', { class: 'seg bud-unit' }, [bDay, bMonth]),
      conv, modeWrap
    ],
    touched: () => touched,
    /** Put a per-day figure in, in whichever unit is showing. */
    setPerDay(v) { input.value = v ? plain(unit === 'day' ? v : v * D) : ''; sync(); },
    read() {
      const v = val();
      if (v == null) return null;
      return unit === 'day'
        ? { perDay: Math.round(v * 100) / 100, amount: Math.round(v * D * 100) / 100, mode: 'daily' }
        : { amount: Math.round(v * 100) / 100, mode };
    }
  };
}

/* Home with no budget yet: the spot the daily figure will hold asks for it, with a
   starting amount from your own history and fixed costs (rent, internet…) offered
   for leaving out, since they'd otherwise eat the daily figure before you spend a
   cent. "Not now" puts it away for 30 days. */
function budgetSetupCard() {
  if (Date.now() < (DB.state.meta.budgetSetupSnooze || 0)) return null;
  const fixed = fixedCategoryCandidates();
  const fixedIds = fixed.map((f) => f.id);
  let leaveOut = fixedIds.length > 0;
  const suggestion = () => suggestDailyBudget(leaveOut ? fixedIds : []);
  const first = suggestion();
  const inputs = budgetInputs({ unit: 'day', value: first });
  const basis = el('div', { class: 'muted bud-basis', text: first != null
    ? tr('Suggested from what you usually spent in your last months') : '' });

  const card = el('section', { class: 'card bud-setup' }, [
    el('div', { class: 'bud-setup-title', text: tr('How much can you spend a day?') }),
    ...inputs.nodes, basis
  ]);
  if (fixedIds.length) {
    const names = fixedIds.map((id) => (DB.category(id) || {}).name).filter(Boolean);
    const cb = el('input', { type: 'checkbox' });
    cb.checked = leaveOut;
    cb.addEventListener('change', () => {
      leaveOut = cb.checked;
      if (!inputs.touched()) inputs.setPerDay(suggestion());
    });
    card.append(el('label', { class: 'switch-row bud-fixed' }, [
      el('span', { class: 's-main' }, [
        el('div', { text: tr('Leave out fixed costs') }),
        el('div', { class: 's-sub', text: names.length > 3
          ? tr('{names} and {n} more', { names: names.slice(0, 3).join(', '), n: names.length - 3 })
          : names.join(', ') })
      ]),
      cb
    ]));
  }
  card.append(el('div', { class: 'bud-setup-actions' }, [
    el('button', { class: 'btn ghost', text: tr('Not now'), onclick: async () => {
      await DB.setMeta('budgetSetupSnooze', Date.now() + 30 * 86400000);
      render();
    } }),
    el('button', { class: 'btn primary', text: tr('Start'), onclick: async () => {
      const b = inputs.read();
      if (!b) return toast(tr('Enter an amount'));
      await DB.setMeta('budget', b);
      if (leaveOut && fixedIds.length) {
        const cfg = budgetSkipCfg();
        await DB.setMeta('budgetSkip', { categories: [...new Set([...cfg.categories, ...fixedIds])],
          keywords: cfg.keywords });
      }
      await bumpChanges(1);
      toast(tr('Budget set'));
      render();
    } })
  ]));
  return card;
}

function openBudgetSheet() {
  const b = DB.state.meta.budget;
  const has = !!(b && (b.perDay > 0 || b.amount > 0));
  openSheet(has ? tr('Budget') : tr('Set a budget'), (body, api) => {
    const inputs = budgetInputs(!has ? { unit: 'day', value: suggestDailyBudget(), showMode: true }
      : b.perDay > 0 ? { unit: 'day', value: b.perDay, showMode: true }
      : { unit: 'month', value: b.amount, mode: b.mode || 'daily', showMode: true });
    const skipCount = budgetSkipCfg().categories.length + budgetSkipCfg().keywords.length;
    body.append(
      el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:4px', text:
        tr('What you can spend on an ordinary day, or in the whole month. Whatever is left ' +
        'is spread over the days remaining, so spending less today gives you more tomorrow.') }),
      ...inputs.nodes,
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn block', text: tr('What’s kept out') + (skipCount ? ' (' + skipCount + ')' : ''),
        onclick: openBudgetSkipSheet }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn block', text: tr('Plan by month') +
        (plannedMonthsAhead() ? ' (' + plannedMonthsAhead() + ')' : ''),
        onclick: () => { api.close(); openPlanSheet(); } }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn block primary', text: tr('Save budget'), onclick: async () => {
        const nb = inputs.read();
        if (!nb) return toast(tr('Enter an amount'));
        await DB.setMeta('budget', nb);
        await bumpChanges(1);
        api.close(); toast(tr('Budget saved')); render();
      } })
    );
    if (has) {
      body.append(
        el('div', { class: 'spacer' }),
        el('button', { class: 'btn block danger', text: tr('Remove budget'), onclick: async () => {
          await DB.setMeta('budget', null);
          // Removing it is an answer: Home doesn't ask again straight away
          await DB.setMeta('budgetSetupSnooze', Date.now() + 30 * 86400000);
          await bumpChanges(1);
          api.close(); toast(tr('Budget removed')); render();
        } })
      );
    }
  });
}
