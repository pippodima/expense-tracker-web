/* The yearly plan: months that differ from the default budget and category limits.
   Design: docs/design/monthly-plan.md (phase 1). */
'use strict';

/* meta.plan = { months: { 'YYYY-MM': { budget, cats: { categoryId: limit }, note } } }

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

/** Trips with their own budget that overlap the month: that money is planned already. */
function budgetedTripsIn(y, m0) {
  const r = U.monthRange(y, m0);
  return (DB.state.meta.trips || []).filter((t) => t.budget > 0 && t.from <= r.to && t.to >= r.from);
}

const planPlain = (v) => String(cents(v)).replace('.', ',');
const shortMonth = (y, m0) => {
  const s = new Date(y, m0, 1).toLocaleDateString('it-IT', { month: 'short' }).replace('.', '');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/* ---------- The year: twelve rows, the exceptions marked ---------- */
function openPlanSheet(year) {
  let y = year || Number(U.todayISO().slice(0, 4));
  openSheet('Plan by month', (body) => {
    const draw = () => {
      body.innerHTML = '';
      const prev = el('button', { class: 'mn-btn', text: '‹', onclick: () => { y--; draw(); } });
      const next = el('button', { class: 'mn-btn', text: '›', onclick: () => { y++; draw(); } });
      body.append(el('div', { class: 'month-nav' }, [prev, el('div', { class: 'mn-label', text: String(y) }), next]));

      const nLimits = Object.keys(catBudgets()).length;
      const b = DB.state.meta.budget;
      const def = b && b.perDay > 0 ? fmtEUR(b.perDay) + ' a day'
        : b && b.amount > 0 ? fmtEUR(b.amount) + ' a month' : 'no budget';
      body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
        'Months you don’t change use the default: ' + def +
        (nLimits ? ', ' + nLimits + (nLimits === 1 ? ' category limit' : ' category limits') : '') +
        '. Tap a month to give it its own budget, like a holiday month or one with a big bill.' }));

      const cur = U.todayISO().slice(0, 7);
      const list = el('div', { class: 'group-list plan-list' });
      for (let m0 = 0; m0 < 12; m0++) {
        const pm = planMonthOf(y, m0);
        const amount = budgetAmountFor(y, m0);
        const bits = [];
        if (pm && pm.cats) {
          const names = Object.entries(pm.cats).map(([id, v]) => {
            const c = DB.category(id);
            return (c ? c.name : 'A category') + ' ' + fmtEUR(v);
          });
          bits.push(names.slice(0, 2).join(', ') + (names.length > 2 ? ' +' + (names.length - 2) : ''));
        }
        if (pm && pm.note) bits.push(pm.note);
        const trips = budgetedTripsIn(y, m0);
        if (trips.length) bits.push('✈️ ' + trips.map((t) => t.name).join(', '));
        list.append(el('button', { class: 'plan-row' + (planMonthKey(y, m0) === cur ? ' now' : ''),
          onclick: () => openPlanMonthSheet(y, m0, draw) }, [
          el('span', { class: 'plan-month', text: shortMonth(y, m0) }),
          // Only a month that differs says anything under its amount
          el('span', { class: 'plan-main' + (pm ? '' : ' plain') }, [
            el('span', { class: 'plan-amt', text: amount ? fmtEUR(amount) : '—' }),
            bits.length || pm ? el('span', { class: 'plan-sub', text: bits.join(' · ') || 'Own budget' }) : null
          ]),
          el('span', { class: 'plan-dot', text: pm ? '●' : '' }),
          el('span', { class: 's-chev', text: '›' })
        ]));
      }
      body.append(list);
      let total = 0;
      for (let m0 = 0; m0 < 12; m0++) total += budgetAmountFor(y, m0);
      if (total) body.append(el('p', { class: 'muted plan-total', text: 'Budgeted in ' + y + ': ' + fmtEUR(total) }));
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
    const bIn = el('input', { type: 'text', inputmode: 'decimal', 'aria-label': 'Budget for the month',
      placeholder: defBudget ? planPlain(defBudget) : '—', value: cur.budget ? planPlain(cur.budget) : '' });
    let budgetTouched = false;
    body.append(
      el('div', { class: 'field' }, [el('label', { text: 'Budget for the month' }),
        el('div', { class: 'amount-wrap' }, [el('span', { class: 'cur', text: '€' }), bIn])]),
      el('p', { class: 'muted', style: 'margin:-4px 0 12px;line-height:1.5', text: defBudget
        ? 'Leave it empty for the default, ' + fmtEUR(defBudget) + '. Whatever you set is still ' +
          'spread over the days, as usual.'
        : 'There’s no default budget, so leave it empty for no budget this month.' }));

    /* --- note --- */
    const noteIn = el('input', { type: 'text', placeholder: 'e.g. Holidays, car insurance',
      value: cur.note || '', maxlength: 40 });
    body.append(el('div', { class: 'field' }, [el('label', { text: 'Note' }), noteIn]));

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
      picker.append(el('option', { value: '', text: 'Add a limit for…' }));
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
      el('div', { class: 's-sub', text: 'So the daily allowance has room for it too.' })]), raiseCb]);
    let raiseBy = 0;
    function drawRaise() {
      raiseBy = 0;
      rows.forEach((input, id) => {
        const v = CSV.parseAmount(input.value);
        if (v != null && v > startLimit[id]) raiseBy += v - startLimit[id];
      });
      raiseBy = cents(raiseBy);
      raiseRow.hidden = !(raiseBy > 0 && startBudget > 0 && !budgetTouched);
      raiseText.textContent = 'Also raise the month’s budget by ' + fmtEUR(raiseBy) +
        ' (to ' + fmtEUR(startBudget + raiseBy) + ')';
    }
    bIn.addEventListener('input', () => { budgetTouched = true; drawRaise(); });

    DB.state.categories.filter((c) => defaults[c.id] || (cur.cats && cur.cats[c.id])).forEach(addRow);
    drawPicker();
    body.append(
      el('div', { class: 'sub-title', style: 'margin-top:8px', text: 'Category limits' }),
      el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:8px', text: rows.size
        ? 'Empty uses the usual limit. Only the ones you change are kept for this month.'
        : 'No category has a limit yet. Add one just for this month if it needs it.' }),
      catWrap, el('div', { class: 'field', style: 'margin-top:8px' }, [picker]), raiseRow);
    drawRaise();

    /* --- a trip with its own budget is money planned already --- */
    budgetedTripsIn(y, m0).forEach((t) => body.append(el('p', { class: 'plan-warn', text:
      '✈️ ' + t.name + ' has its own ' + fmtEUR(t.budget) + ' budget, and spending on it comes ' +
      'out of that, not this month. Raising this month for the same trip would plan the money twice.' })));

    /* --- save / back to default --- */
    const save = async () => {
      const cats = {};
      rows.forEach((input, id) => {
        const v = CSV.parseAmount(input.value);
        // A limit equal to the usual one isn't an exception
        if (v != null && v > 0 && Math.abs(v - (defaults[id] || 0)) >= 0.005) cats[id] = v;
      });
      let budget = CSV.parseAmount(bIn.value);
      if (!budgetTouched && !raiseRow.hidden && raiseCb.checked) budget = startBudget + raiseBy;
      if (budget != null && Math.abs(budget - defBudget) < 0.005) budget = null;
      const month = cleanPlanMonth({ budget, cats, note: noteIn.value, income: cur.income });
      await savePlanMonth(y, m0, month);
      await bumpChanges(1);
      api.close();
      toast(month ? U.monthLabel(y, m0) + ' planned' : U.monthLabel(y, m0) + ' uses the default');
      render();
      if (onDone) onDone();
    };
    body.append(el('div', { class: 'spacer' }),
      el('button', { class: 'btn block primary', text: 'Save', onclick: save }));
    if (planMonthOf(y, m0)) {
      body.append(el('div', { class: 'spacer' }), el('button', { class: 'btn block', text: 'Same as default',
        onclick: async () => {
          await savePlanMonth(y, m0, cur.income ? { income: cur.income } : null);
          await bumpChanges(1);
          api.close(); toast(U.monthLabel(y, m0) + ' uses the default'); render();
          if (onDone) onDone();
        } }));
    }
  }, { tall: true });
}
