/* The yearly plan: months that differ from the default budget and category limits.
   Design: docs/design/monthly-plan.md (phase 1). */
'use strict';

/* meta.plan = { income, months: { 'YYYY-MM': { budget, income, cats: { categoryId: limit }, note } } }

   Only exceptions are stored. A month you don't touch keeps the default budget and
   limits, and a month with nothing left to say is deleted, so `months` only ever
   holds real exceptions. The readers are budgetAmountFor() and catLimitFor() in
   budget.js: everything that shows a budget asks them for a given month. */

const planMonthKey = (y, m0) => y + '-' + String(m0 + 1).padStart(2, '0');

function planMonthOf(y, m0) {
  const p = DB.state.meta.plan;
  return (p && p.months && p.months[planMonthKey(y, m0)]) || null;
}

/** Planned months from this one on, for "· 3 months planned". */
function plannedMonthsAhead() {
  const p = DB.state.meta.plan;
  if (!p || !p.months) return 0;
  const cur = U.todayISO().slice(0, 7);
  return Object.keys(p.months).filter((k) => k >= cur).length;
}

const cents = (v) => Math.round(v * 100) / 100;

/** A month as stored: positive amounts in cents, a trimmed note, empty parts
    dropped. Null when nothing is left, which means "same as the default". */
function cleanPlanMonth(m) {
  if (!m) return null;
  const out = {};
  if (m.budget > 0) out.budget = cents(m.budget);
  if (m.income > 0) out.income = cents(m.income);
  const cats = {};
  for (const [id, v] of Object.entries(m.cats || {})) if (v > 0) cats[id] = cents(v);
  if (Object.keys(cats).length) out.cats = cats;
  const note = String(m.note || '').trim();
  if (note) out.note = note;
  return Object.keys(out).length ? out : null;
}

async function savePlanMonth(y, m0, month) {
  const p = DB.state.meta.plan || {};
  const months = Object.assign({}, p.months || {});
  const clean = cleanPlanMonth(month);
  if (clean) months[planMonthKey(y, m0)] = clean;
  else delete months[planMonthKey(y, m0)];
  await DB.setMeta('plan', Object.keys(months).length || p.income
    ? Object.assign({}, p, { months }) : null);
}

/** A backup's plan merged into this device's: months planned only in the backup
    are added (their category ids remapped like everything else), months planned
    here are left alone. The same rule as the other settings, per month. */
function mergePlans(here, incoming, catRemap) {
  if (!incoming || !incoming.months) return here || null;
  const months = Object.assign({}, (here && here.months) || {});
  for (const [key, m] of Object.entries(incoming.months)) {
    if (months[key]) continue;
    const cats = {};
    for (const [id, v] of Object.entries(m.cats || {})) cats[catRemap.get(id) || id] = v;
    const clean = cleanPlanMonth(Object.assign({}, m, { cats }));
    if (clean) months[key] = clean;
  }
  const out = Object.assign({}, incoming, here || {}, { months });
  return Object.keys(months).length || out.income ? out : null;
}

/** Planned income for a month: its own figure (a bonus month), else the usual one. */
function incomeFor(y, m0) {
  const p = DB.state.meta.plan;
  if (!p) return null;
  const pm = p.months && p.months[planMonthKey(y, m0)];
  if (pm && pm.income > 0) return pm.income;
  return p.income > 0 ? p.income : null;
}

async function savePlanIncome(v) {
  const p = Object.assign({ months: {} }, DB.state.meta.plan || {});
  if (v > 0) p.income = cents(v); else delete p.income;
  await DB.setMeta('plan', Object.keys(p.months).length || p.income ? p : null);
}

/** Is there anything planned for year `y` beyond the plain default budget? */
function hasPlanFor(y) {
  const p = DB.state.meta.plan;
  if (!p) return false;
  return p.income > 0 || Object.keys(p.months || {}).some((k) => k.startsWith(y + '-'));
}

const dayNum = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / 86400000;

/** Each month's share of the trip budgets in year `y`. A trip budget is money planned
    outside the monthly budget, so it is planned spending too; a trip across two months
    is split between them by days. */
function tripBudgetsByMonth(y) {
  const out = new Array(12).fill(0);
  for (const t of DB.state.meta.trips || []) {
    if (!(t.budget > 0) || !t.from || !t.to) continue;
    const days = dayNum(t.to) - dayNum(t.from) + 1;
    if (days <= 0) continue;
    for (let m = 0; m < 12; m++) {
      const r = U.monthRange(y, m);
      const a = Math.max(dayNum(t.from), dayNum(r.from)), b = Math.min(dayNum(t.to), dayNum(r.to));
      if (b >= a) out[m] += t.budget * (b - a + 1) / days;
    }
  }
  return out.map(cents);
}

/** The plan side of year `y`, month by month (arrays of 12):
      income   — planned income, null where none is planned
      budget   — the month's budget (planned or default)
      trips    — trip budgets falling in the month
      spend    — budget + trips: everything planned to be spent
      saving   — income − spend, null without planned income
      outside  — actual spending kept out of the budget (categories and one-offs left
                 out of the allowance). Real money the plan doesn't cover, shown on
                 its own rather than folded in, so the planned saving isn't quietly
                 too rosy. */
function yearPlan(y) {
  const income = [], budget = [], spend = [], saving = [];
  const trips = tripBudgetsByMonth(y);
  for (let m = 0; m < 12; m++) {
    const inc = incomeFor(y, m);
    const b = budgetAmountFor(y, m);
    income.push(inc);
    budget.push(b);
    spend.push(cents(b + trips[m]));
    saving.push(inc == null ? null : cents(inc - b - trips[m]));
  }
  const outside = new Array(12).fill(0);
  for (const t of ledger()) {
    if (t.type !== 'expense' || t.date.slice(0, 4) !== String(y) || !budgetSkipReason(t)) continue;
    outside[Number(t.date.slice(5, 7)) - 1] += t.amount;
  }
  return { income, budget, trips, spend, saving, outside: outside.map(cents),
    hasIncome: income.some((v) => v != null) };
}

/** Trips with their own budget that overlap the month: that money is planned already. */
function budgetedTripsIn(y, m0) {
  const r = U.monthRange(y, m0);
  return (DB.state.meta.trips || []).filter((t) => t.budget > 0 && t.from <= r.to && t.to >= r.from);
}

const planPlain = (v) => String(cents(v)).replace('.', ',');
const shortMonth = (y, m0) => {
  const s = new Date(y, m0, 1).toLocaleDateString(U.locale(), { month: 'short' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/* ---------- The year: twelve rows, the exceptions marked ---------- */
function openPlanSheet(year) {
  let y = year || Number(U.todayISO().slice(0, 4));
  openSheet(tr('Plan by month'), (body) => {
    const draw = () => {
      body.innerHTML = '';
      const prev = el('button', { class: 'mn-btn', text: '‹', onclick: () => { y--; draw(); } });
      const next = el('button', { class: 'mn-btn', text: '›', onclick: () => { y++; draw(); } });
      body.append(el('div', { class: 'month-nav' }, [prev, el('div', { class: 'mn-label', text: String(y) }), next]));

      const nLimits = Object.keys(catBudgets()).length;
      const b = DB.state.meta.budget;
      const def = b && b.perDay > 0 ? tr('{amount} a day', { amount: fmtEUR(b.perDay) })
        : b && b.amount > 0 ? tr('{amount} a month', { amount: fmtEUR(b.amount) }) : tr('no budget');
      body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
        tr('Months you don’t change use the default: {budget}. Tap a month to give it its own ' +
          'budget, like a holiday month or one with a big bill.', { budget: def +
          (nLimits ? ', ' + trn(nLimits, '{n} category limit', '{n} category limits') : '') }) }));

      // The usual income makes "how much will I save" answerable; bonus months override it
      const plan = DB.state.meta.plan || {};
      const incIn = el('input', { type: 'text', inputmode: 'decimal', placeholder: tr('e.g. 2.000'),
        value: plan.income ? planPlain(plan.income) : '', 'aria-label': tr('Usual monthly income') });
      incIn.addEventListener('change', async () => {
        const v = CSV.parseAmount(incIn.value);
        await savePlanIncome(v);
        await bumpChanges(1);
        toast(v > 0 ? tr('Income planned') : tr('Planned income removed'));
        render(); draw();
      });
      body.append(el('div', { class: 'field plan-income' }, [
        el('label', { text: tr('Usual monthly income') }),
        el('div', { class: 'catlimit-input' }, [incIn, el('span', { class: 'muted', text: '€' })])
      ]));

      const cur = U.todayISO().slice(0, 7);
      const list = el('div', { class: 'group-list plan-list' });
      for (let m0 = 0; m0 < 12; m0++) {
        const pm = planMonthOf(y, m0);
        const amount = budgetAmountFor(y, m0);
        const bits = [];
        if (pm && pm.cats) {
          const names = Object.entries(pm.cats).map(([id, v]) => {
            const c = DB.category(id);
            return (c ? c.name : tr('A category')) + ' ' + fmtEUR(v);
          });
          bits.push(names.slice(0, 2).join(', ') + (names.length > 2 ? ' +' + (names.length - 2) : ''));
        }
        if (pm && pm.income) bits.push(tr('Income {amount}', { amount: fmtEUR(pm.income) }));
        if (pm && pm.note) bits.push(pm.note);
        const trips = budgetedTripsIn(y, m0);
        if (trips.length) bits.push('✈️ ' + trips.map((t) => t.name).join(', '));
        list.append(el('button', { class: 'plan-row' + (planMonthKey(y, m0) === cur ? ' now' : ''),
          onclick: () => openPlanMonthSheet(y, m0, draw) }, [
          el('span', { class: 'plan-month', text: shortMonth(y, m0) }),
          // Only a month that differs says anything under its amount
          el('span', { class: 'plan-main' + (pm ? '' : ' plain') }, [
            el('span', { class: 'plan-amt', text: amount ? fmtEUR(amount) : '—' }),
            bits.length || pm ? el('span', { class: 'plan-sub', text: bits.join(' · ') || tr('Own budget') }) : null
          ]),
          el('span', { class: 'plan-dot', text: pm ? '●' : '' }),
          el('span', { class: 's-chev', text: '›' })
        ]));
      }
      body.append(list);
      const yp = yearPlan(y);
      const total = yp.spend.reduce((s, v) => s + v, 0);
      const parts = [];
      if (total) parts.push(tr('Planned spending in {year}: {amount}', { year: y, amount: fmtEUR(total) }));
      if (yp.hasIncome) {
        parts.push(tr('planned saving: {amount}',
          { amount: fmtEUR(yp.saving.reduce((s, v) => s + (v || 0), 0)) }));
      }
      if (parts.length) body.append(el('p', { class: 'muted plan-total', text: parts.join(' · ') }));
      body.append(el('button', { class: 'btn block ghost', text: tr('Import a plan from a file'),
        onclick: importPlanFile }));
    };
    draw();
  }, { tall: true });
}

/* ---------- One month: its budget, category limits and a note ---------- */
function openPlanMonthSheet(y, m0, onDone) {
  const cur = planMonthOf(y, m0) || {};
  const defBudget = budgetAmountFor(y, m0, true);
  const startBudget = budgetAmountFor(y, m0);

  openSheet(U.monthLabel(y, m0), (body, api) => {
    /* --- the month's budget --- */
    const bIn = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': tr('Budget for the month'),
      placeholder: defBudget ? planPlain(defBudget) : '—', value: cur.budget ? planPlain(cur.budget) : '' });
    let budgetTouched = false;
    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('Budget for the month') }),
        el('div', { class: 'amount-wrap' }, [el('span', { class: 'cur', text: '€' }), bIn])]),
      el('p', { class: 'muted', style: 'margin:-4px 0 12px;line-height:1.5', text: defBudget
        ? tr('Leave it empty for the default, {amount}. Whatever you set is still ' +
          'spread over the days, as usual.', { amount: fmtEUR(defBudget) })
        : tr('There’s no default budget, so leave it empty for no budget this month.') }));

    /* --- last year's same month, as a starting point --- */
    const last = spentInBudget(y - 1, m0);
    if (last > 0) {
      body.append(el('div', { class: 'plan-hint' }, [
        el('span', { class: 'muted', text: tr('{month} cost {amount} in the budget',
          { month: U.monthLabel(y - 1, m0), amount: fmtEUR(last) }) }),
        el('button', { class: 'btn small', text: tr('Use it'), onclick: () => {
          bIn.value = planPlain(last);
          budgetTouched = true;
          drawRaise();
        } })
      ]));
    }

    /* --- the month's income: a bonus, or a month without pay --- */
    const usualInc = (DB.state.meta.plan || {}).income || 0;
    const incIn = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': tr('Income this month'),
      placeholder: usualInc ? planPlain(usualInc) : '—', value: cur.income ? planPlain(cur.income) : '' });
    body.append(
      el('div', { class: 'field' }, [el('label', { text: tr('Income this month') }),
        el('div', { class: 'catlimit-input plan-month-inc' }, [incIn, el('span', { class: 'muted', text: '€' })])]),
      el('p', { class: 'muted', style: 'margin:-4px 0 12px;line-height:1.5', text: usualInc
        ? tr('Empty uses your usual {amount}. Put the whole amount in a bonus month.', { amount: fmtEUR(usualInc) })
        : tr('What you expect to earn this month, to see what it leaves to save. Optional.') }));

    /* --- note --- */
    const noteIn = el('input', { type: 'text', placeholder: tr('e.g. Holidays, car insurance'),
      value: cur.note || '', maxlength: 40 });
    body.append(el('div', { class: 'field' }, [el('label', { text: tr('Note') }), noteIn]));

    /* --- category limits: the ones with a default or a plan, plus any you add --- */
    const defaults = catBudgets();
    const startLimit = {};
    const rows = new Map();                         // categoryId -> input
    const catWrap = el('div');
    const addRow = (c) => {
      if (rows.has(c.id)) return;
      startLimit[c.id] = catLimitFor(c.id, y, m0) || 0;
      const own = cur.cats && cur.cats[c.id];
      const input = el('input', { type: 'text', inputmode: 'decimal',
        placeholder: defaults[c.id] ? planPlain(defaults[c.id]) : '—', value: own ? planPlain(own) : '' });
      input.addEventListener('input', drawRaise);
      rows.set(c.id, input);
      catWrap.append(el('div', { class: 'catlimit-row' }, [
        el('span', { class: 'cat-cell-icon', text: c.icon, style: 'background:' + U.tintOf(c.color) }),
        el('span', { class: 'catlimit-name', text: c.name }),
        el('span', { class: 'catlimit-input' }, [input, el('span', { class: 'muted', text: '€' })])
      ]));
    };
    const picker = el('select', {});
    const drawPicker = () => {
      picker.innerHTML = '';
      picker.append(el('option', { value: '', text: tr('Add a limit for…') }));
      DB.state.categories.filter((c) => !rows.has(c.id))
        .forEach((c) => picker.append(el('option', { value: c.id, text: c.icon + ' ' + c.name })));
    };
    picker.addEventListener('change', () => {
      const c = DB.category(picker.value);
      if (c) { addRow(c); drawPicker(); rows.get(c.id).focus(); }
    });

    /* Raising a category without raising the month would only move the problem: the
       limit says yes, the daily allowance still says no. So it offers both at once. */
    const raiseCb = el('input', { type: 'checkbox' });
    raiseCb.checked = true;
    const raiseText = el('div');
    const raiseRow = el('label', { class: 'switch-row' }, [el('div', { class: 's-main' }, [raiseText,
      el('div', { class: 's-sub', text: tr('So the daily allowance has room for it too.') })]), raiseCb]);
    let raiseBy = 0, raiseShown = false;
    function drawRaise() {
      raiseBy = 0;
      rows.forEach((input, id) => {
        const v = CSV.parseAmount(input.value);
        if (v != null && v > startLimit[id]) raiseBy += v - startLimit[id];
      });
      raiseBy = cents(raiseBy);
      raiseShown = raiseBy > 0 && startBudget > 0 && !budgetTouched;
      // .switch-row is display:flex, which would win over the hidden attribute
      raiseRow.style.display = raiseShown ? '' : 'none';
      raiseText.textContent = tr('Also raise the month’s budget by {amount} (to {total})',
        { amount: fmtEUR(raiseBy), total: fmtEUR(startBudget + raiseBy) });
    }
    bIn.addEventListener('input', () => { budgetTouched = true; drawRaise(); });

    DB.state.categories.filter((c) => defaults[c.id] || (cur.cats && cur.cats[c.id])).forEach(addRow);
    drawPicker();
    body.append(
      el('div', { class: 'sub-title', style: 'margin-top:8px', text: tr('Category limits') }),
      el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:8px', text: rows.size
        ? tr('Empty uses the usual limit. Only the ones you change are kept for this month.')
        : tr('No category has a limit yet. Add one just for this month if it needs it.') }),
      catWrap, el('div', { class: 'field', style: 'margin-top:8px' }, [picker]), raiseRow);
    drawRaise();

    /* --- a trip with its own budget is money planned already --- */
    budgetedTripsIn(y, m0).forEach((t) => body.append(el('p', { class: 'plan-warn', text:
      tr('✈️ {trip} has its own {amount} budget, and spending on it comes ' +
      'out of that, not this month. Raising this month for the same trip would plan the money twice.',
      { trip: t.name, amount: fmtEUR(t.budget) }) })));

    /* --- save / back to default --- */
    const save = async () => {
      const cats = {};
      rows.forEach((input, id) => {
        const v = CSV.parseAmount(input.value);
        // A limit equal to the usual one isn't an exception
        if (v != null && v > 0 && Math.abs(v - (defaults[id] || 0)) >= 0.005) cats[id] = v;
      });
      let budget = CSV.parseAmount(bIn.value);
      if (raiseShown && raiseCb.checked) budget = startBudget + raiseBy;
      if (budget != null && Math.abs(budget - defBudget) < 0.005) budget = null;
      let income = CSV.parseAmount(incIn.value);
      if (income != null && Math.abs(income - usualInc) < 0.005) income = null;   // the usual isn't an exception
      const month = cleanPlanMonth({ budget, cats, note: noteIn.value, income });
      await savePlanMonth(y, m0, month);
      await bumpChanges(1);
      api.close();
      toast(month ? tr('{month} planned', { month: U.monthLabel(y, m0) })
        : tr('{month} uses the default', { month: U.monthLabel(y, m0) }));
      render();
      if (onDone) onDone();
    };
    body.append(el('div', { class: 'spacer' }),
      el('button', { class: 'btn block primary', text: tr('Save'), onclick: save }));
    if (planMonthOf(y, m0)) {
      body.append(el('div', { class: 'spacer' }), el('button', { class: 'btn block', text: tr('Same as default'),
        onclick: async () => {
          await savePlanMonth(y, m0, null);
          await bumpChanges(1);
          api.close(); toast(tr('{month} uses the default', { month: U.monthLabel(y, m0) })); render();
          if (onDone) onDone();
        } }));
    }
  }, { tall: true });
}


/** What month (y, m0) cost in the budget: the spending the budget compares against
    (what's kept out of it and budgeted trips don't count). Last year's same month
    is the plan's starting point. */
function spentInBudget(y, m0) {
  const r = U.monthRange(y, m0);
  let sum = 0;
  for (const t of ledger()) {
    if (t.type === 'expense' && t.date >= r.from && t.date <= r.to && countsInBudget(t)) sum += t.amount;
  }
  return cents(sum);
}

/* ---------- Importing a plan from a spreadsheet (phase 3) ----------
   A budget planner's year sheet (Detect.detectPlanTable) becomes the plan of one
   year: each month's budget, income and category limits. */

/** What each column becomes before anything is changed: income is income, a
    spending column goes to the category of the same name (else into the budget
    alone), and the sheet's own totals only when it has nothing finer.
    One { as: 'income' | 'budget' | 'cat' | 'skip', catId } per column. */
function planImportDefaults(table, cats) {
  const hasIncome = table.columns.some((c) => c.kind === 'income');
  const hasSpend = table.columns.some((c) => c.kind === 'expense');
  return table.columns.map((col) => {
    if (col.kind === 'income') return { as: 'income' };
    if (col.kind === 'incomeTotal') return { as: hasIncome ? 'skip' : 'income' };
    if (col.kind === 'spendTotal') return { as: hasSpend ? 'skip' : 'budget' };
    const c = planMatchCategory(col.name, cats);
    return c ? { as: 'cat', catId: c.id } : { as: 'budget' };
  });
}

/** The category a plan column is about: the same name, else a category the name is
    one part of ("Affitto" is "Affitto/mutuo", "Auto" is "Auto/Moto"), else a
    synonym ("Alimentari" is Groceries). */
function planMatchCategory(name, cats) {
  const k = catKey(name);
  const exact = cats.find((c) => catKey(c.name) === k);
  if (exact) return exact;
  const part = cats.find((c) => catKey(c.name).split(/\s*[\/(),&+]\s*|\s+e\s+/).includes(k));
  return part || gridMatchCategory(name, cats);
}

/** The months an imported plan makes, with `use` saying what each column becomes.
      ctx: { defBudget: [12] each month's default budget, limits: { catId: usual
             limit }, usualIncome, skipCats: [category ids kept out of the budget] }
    A category's column is its limit, and part of the budget unless the budget keeps
    that category out. Returns
      income  — the usual income: the one set already, else the commonest month's
      months  — { m0: { budget, income, cats } }, only what differs from the defaults
      rows    — [{ m0, budget, income }] every month's figures, for the preview */
function planFromTable(table, use, ctx) {
  const skip = new Set(ctx.skipCats || []);
  const limits = ctx.limits || {};
  const rows = table.months.map((m0, r) => {
    let budget = 0, income = 0;
    const cats = {};
    table.columns.forEach((col, j) => {
      const v = col.values[r] || 0, u = use[j];
      if (!v || !u) return;
      if (u.as === 'income') income += v;
      else if (u.as === 'budget') budget += v;
      else if (u.as === 'cat' && u.catId) {
        cats[u.catId] = (cats[u.catId] || 0) + v;
        if (!skip.has(u.catId)) budget += v;
      }
    });
    return { m0, budget: cents(budget), income: cents(income), cats };
  });
  let usual = ctx.usualIncome > 0 ? ctx.usualIncome : 0;
  if (!usual) {
    const count = new Map();
    rows.forEach((x) => { if (x.income > 0) count.set(x.income, (count.get(x.income) || 0) + 1); });
    count.forEach((n, v) => { if (!usual || n > count.get(usual)) usual = v; });
  }
  const months = {};
  rows.forEach((x) => {
    const cats = {};
    for (const [id, v] of Object.entries(x.cats)) if (Math.abs(v - (limits[id] || 0)) >= 0.005) cats[id] = cents(v);
    months[x.m0] = {
      budget: x.budget > 0 && Math.abs(x.budget - (ctx.defBudget[x.m0] || 0)) >= 0.005 ? x.budget : null,
      income: x.income > 0 && Math.abs(x.income - usual) >= 0.005 ? x.income : null,
      cats
    };
  });
  return { income: usual || null, months, rows: rows.map((x) => ({ m0: x.m0, budget: x.budget, income: x.income })) };
}

/** `plan` with year `y` taken from an import: each month the file covers gets its
    budget, income and limits from it (a note written here stays); the months it
    doesn't cover, and other years, are left alone. */
function withImportedPlan(plan, y, imported) {
  const months = Object.assign({}, (plan && plan.months) || {});
  for (const [m0, m] of Object.entries(imported.months)) {
    const key = planMonthKey(y, Number(m0));
    const note = months[key] && months[key].note;
    const clean = cleanPlanMonth(Object.assign({}, m, { note }));
    if (clean) months[key] = clean; else delete months[key];
  }
  const out = Object.assign({}, plan || {}, { months });
  if (imported.income > 0) out.income = imported.income;
  return Object.keys(months).length || out.income ? out : null;
}

/** The year sheet's own import button: only a plan is accepted here. */
function importPlanFile() {
  pickFile('.csv,.xlsx,.txt,text/csv,text/plain', async (text, filename, bytes) => {
    let table = null;
    if (isExcelFile(bytes, filename)) {
      const sheets = await readWorkbook(bytes, filename);
      if (!sheets) return;
      table = Detect.detectWorkbookPlan(sheets, filename);
    } else {
      table = Detect.detectPlanTable(CSV.parse(text).rows, filename);
    }
    if (!table) return toast(tr('No plan in that file: it needs a Mese or Month column with a row per month'));
    openPlanImportSheet(table, filename);
  });
}

/** Check an imported plan, column by column, then make it the year's plan.
    `other` opens the same file as spending instead, when it holds that too. */
function openPlanImportSheet(table, filename, other) {
  const cats = DB.state.categories;
  const skipCats = budgetSkipCfg().categories;
  const use = planImportDefaults(table, cats);
  const today = U.todayISO();
  // Without a year in the file: this year, or next year once it's nearly over
  let y = table.year || Number(today.slice(0, 4)) + (Number(today.slice(5, 7)) >= 10 ? 1 : 0);
  const total = (col) => cents(col.values.reduce((s, v) => s + (v || 0), 0));

  openSheet(tr('Import a plan'), (body, api) => {
    body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
      trn(table.months.length,
        '{n} month from {file}. Check what each column becomes. Nothing is added to your transactions.',
        '{n} months from {file}. Check what each column becomes. Nothing is added to your transactions.',
        { file: table.sheet ? tr('“{sheet}” in {file}', { sheet: table.sheet, file: filename }) : filename }) }));

    const yearSel = el('select', {}, [-1, 0, 1, 2].map((d) => {
      const v = Number(today.slice(0, 4)) + d;
      return el('option', { value: String(v), text: String(v) });
    }));
    if (![...yearSel.options].some((o) => Number(o.value) === y)) yearSel.append(el('option', { value: String(y), text: String(y) }));
    yearSel.value = String(y);
    yearSel.addEventListener('change', () => { y = Number(yearSel.value); drawPreview(); });
    body.append(el('div', { class: 'field' }, [el('label', { text: table.year ? tr('Year (from the file)') : tr('Year') }), yearSel]));

    const colRow = (col, j, options) => {
      const sel = el('select', {}, options.map(([v, t]) => el('option', { value: v, text: t })));
      const u = use[j];
      sel.value = u.as === 'cat' ? 'cat:' + u.catId : u.as;
      const sub = el('div', { class: 'plan-imp-sub muted' });
      const drawSub = () => {
        const id = use[j].as === 'cat' ? use[j].catId : null;
        sub.textContent = tr('{amount} in the year', { amount: fmtEUR(total(col)) }) +
          (id && skipCats.includes(id) ? ' · ' + tr('a limit only: the budget keeps this category out') : '');
      };
      sel.addEventListener('change', () => {
        use[j] = sel.value.startsWith('cat:') ? { as: 'cat', catId: sel.value.slice(4) } : { as: sel.value };
        drawSub(); drawPreview();
      });
      drawSub();
      return el('div', { class: 'plan-imp-row' }, [
        el('div', { class: 'plan-imp-main' }, [el('div', { class: 'plan-imp-name', text: col.name }), sub]), sel]);
    };

    const incCols = table.columns.map((c, j) => [c, j]).filter(([c]) => c.kind === 'income' || c.kind === 'incomeTotal');
    const spendCols = table.columns.map((c, j) => [c, j]).filter(([c]) => c.kind === 'expense' || c.kind === 'spendTotal');
    if (incCols.length) {
      body.append(el('div', { class: 'sub-title', text: tr('Income') }));
      const box = el('div', { class: 'group-list plan-imp' });
      incCols.forEach(([c, j]) => box.append(colRow(c, j, [['income', tr('Income')], ['skip', tr('Leave out')]])));
      body.append(box);
    }
    if (spendCols.length) {
      body.append(el('div', { class: 'sub-title', text: tr('Spending') }));
      const box = el('div', { class: 'group-list plan-imp' });
      const opts = [['budget', tr('In the budget')],
        ...[...cats].sort((a, b) => a.name.localeCompare(b.name, 'it'))
          .map((c) => ['cat:' + c.id, c.icon + ' ' + c.name]), ['skip', tr('Leave out')]];
      spendCols.forEach(([c, j]) => box.append(colRow(c, j, opts)));
      body.append(box, el('p', { class: 'muted plan-note', text: tr('A category’s column becomes its ' +
        'limit for the month and counts in the budget. “In the budget” adds to the budget alone.') }));
    }

    body.append(el('div', { class: 'sub-title', style: 'margin-top:12px', text: tr('What it plans') }));
    const preview = el('div', { class: 'group-list plan-imp-prev' });
    const warn = el('p', { class: 'plan-warn' });
    body.append(preview, warn);

    let result = null;
    function drawPreview() {
      const plan = DB.state.meta.plan || {};
      result = planFromTable(table, use, {
        defBudget: Array.from({ length: 12 }, (_, m) => budgetAmountFor(y, m, true)),
        limits: catBudgets(), usualIncome: plan.income || 0, skipCats
      });
      preview.innerHTML = '';
      result.rows.forEach((x) => preview.append(el('div', { class: 'plan-imp-line' }, [
        el('span', { class: 'plan-month', text: shortMonth(y, x.m0) }),
        el('span', { class: 'plan-imp-fig', text: x.budget ? fmtEUR(x.budget) : '—' }),
        el('span', { class: 'plan-imp-fig muted', text: x.income ? tr('income {amount}', { amount: fmtEUR(x.income) }) : '' })
      ])));
      const already = Object.keys(plan.months || {}).filter((k) => k.startsWith(y + '-') &&
        table.months.includes(Number(k.slice(5, 7)) - 1)).length;
      const bits = [];
      if (already) {
        bits.push(trn(already,
          '{year} already has {n} planned month: their budget, income and limits are replaced, notes stay.',
          '{year} already has {n} planned months: their budget, income and limits are replaced, notes stay.',
          { year: y }));
      }
      if (result.income && result.income !== plan.income) {
        bits.push(tr('Your usual monthly income becomes {amount}.', { amount: fmtEUR(result.income) }));
      }
      bits.push(tr('Months that match your default budget stay plain.'));
      warn.textContent = bits.join(' ');
      save.textContent = tr('Import the plan for {year}', { year: y });
    }

    const save = el('button', { class: 'btn block primary', onclick: async () => {
      await DB.setMeta('plan', withImportedPlan(DB.state.meta.plan, y, result));
      await bumpChanges(1);
      api.close();
      toast(tr('Plan for {year} imported', { year: y }));
      render();
      openPlanSheet(y);
    } });
    body.append(el('div', { class: 'spacer' }), save);
    if (other) {
      body.append(el('div', { class: 'spacer' }), el('button', { class: 'btn block ghost',
        text: tr('Import it as spending instead'), onclick: () => { api.close(); other(); } }));
    }
    drawPreview();
  }, { tall: true });
}
