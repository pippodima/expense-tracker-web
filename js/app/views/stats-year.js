/* Stats → Trends → "The year": a calendar year as a table, the way a budget
   spreadsheet reads it. Income, expenses, net and the end-of-month balance, then
   what you spent and earned per category (or per group) and per month, with each
   row's total and its average per month.

   Numbers come from yearData(), which is pure so the tests can check it:
     · categories and months read ledger(), so linked refunds are netted;
     · "Expenses" is everything spent, trips included. When trips are kept out of
       Stats, their spending is its own row in the grid instead of vanishing, so
       income − expenses always matches the change in the balance;
     · the balance is the real money in the accounts at each month's end.
   See docs/design/annual-overview.md §4. */
'use strict';

const YEAR_TRIPS = '__trips';

/** Months of `y` that have started, for "average per month": 12 for a past year,
    the months so far for this one, 0 for a future year. */
function yearElapsedMonths(y, todayISO) {
  const ty = Number(todayISO.slice(0, 4)), tm = Number(todayISO.slice(5, 7));
  return y < ty ? 12 : y > ty ? 0 : tm;
}

/** Months of `y` that are over, for "so far" against the plan: 12 for a past year,
    the months before this one for this year, 0 for a future year. */
function yearCompleteMonths(y, todayISO) {
  const ty = Number(todayISO.slice(0, 4)), tm = Number(todayISO.slice(5, 7));
  return y < ty ? 12 : y > ty ? 0 : tm - 1;
}

/** "Planned to save 3.100 € in 2027. By the end of October: 2.600 € saved, against
    2.800 € planned." Null without planned income. `saving` is the plan's, `net` the
    actual, both 12 months; `done` the months that are over. */
function planHeadline(y, saving, net, done) {
  if (!saving.some((v) => v != null)) return null;
  const sum = (arr, n) => Math.round(arr.slice(0, n).reduce((s, v) => s + (v || 0), 0) * 100) / 100;
  const parts = [tr('Planned to save {amount} in {year}.', { amount: fmtEUR(sum(saving, 12)), year: y })];
  // Spending more than came in is said as that, not as "saved −300 €"
  if (done >= 12) {
    const v = sum(net, 12);
    parts.push(v >= 0 ? tr('Saved {amount}.', { amount: fmtEUR(v) })
      : tr('Spent {amount} more than came in.', { amount: fmtEUR(-v) }));
  } else if (done > 0) {
    const m = new Date(y, done - 1, 1).toLocaleDateString('it-IT', { month: 'long' });
    const month = m.charAt(0).toUpperCase() + m.slice(1);      // as the app writes months elsewhere
    const v = sum(net, done), planned = fmtEUR(sum(saving, done));
    parts.push(v >= 0
      ? tr('By the end of {month}: {amount} saved, against {planned} planned.',
        { month, amount: fmtEUR(v), planned })
      : tr('By the end of {month}: {amount} more spent than came in, against {planned} planned.',
        { month, amount: fmtEUR(-v), planned }));
  }
  return parts.join(' ');
}

/** Sum of every account at the end of `dateISO`, counted the way accountBalance()
    counts: a transaction only moves money in accounts that exist. */
function balanceAt(dateISO) {
  const ids = new Set(DB.state.accounts.map((a) => a.id));
  let bal = DB.state.accounts.reduce((s, a) => s + (Number(a.startingBalance) || 0), 0);
  for (const t of DB.state.transactions) {
    if (t.date > dateISO) continue;
    if (t.type === 'transfer') {
      if (ids.has(t.accountId)) bal -= t.amount;
      if (ids.has(t.toAccountId)) bal += t.amount;
    } else if (ids.has(t.accountId)) {
      bal += t.type === 'income' ? t.amount : -t.amount;
    }
  }
  return Math.round(bal * 100) / 100;
}

/** Everything the year table shows, for calendar year `y`. Arrays are 12 months.
      income, expense, net      — expense includes trip spending
      balance                   — end of month; null for months not started yet
      expRows, incRows          — [{ id, values, total }] per category, biggest first
                                  (id '' = uncategorized); expRows may hold a
                                  YEAR_TRIPS row for trip spending kept out of Stats
      elapsed                   — months that count for the average */
function yearData(y) {
  const today = U.todayISO();
  const from = y + '-01-01', to = y + '-12-31';
  const zeros = () => new Array(12).fill(0);
  const income = zeros(), expense = zeros();
  const exp = new Map(), inc = new Map();
  const add = (map, id, m, v) => {
    if (!map.has(id)) map.set(id, zeros());
    map.get(id)[m] += v;
  };
  for (const t of ledger()) {
    if (t.date < from || t.date > to || t.type === 'transfer') continue;
    const m = Number(t.date.slice(5, 7)) - 1;
    if (t.type === 'income') {
      income[m] += t.amount;
      add(inc, t.categoryId || '', m, t.amount);
    } else if (t.type === 'expense') {
      expense[m] += t.amount;
      add(exp, countsInStats(t) ? t.categoryId || '' : YEAR_TRIPS, m, t.amount);
    }
  }
  const r2 = (v) => Math.round(v * 100) / 100;
  const rows = (map) => [...map.entries()]
    .map(([id, values]) => ({ id, values: values.map(r2), total: r2(values.reduce((s, v) => s + v, 0)) }))
    .sort((a, b) => (a.id === YEAR_TRIPS) - (b.id === YEAR_TRIPS) || b.total - a.total);
  const balance = new Array(12).fill(null);
  for (let m = 0; m < 12; m++) {
    const r = U.monthRange(y, m);
    if (r.from > today) break;
    balance[m] = balanceAt(r.to < today ? r.to : today);
  }
  return {
    y, income: income.map(r2), expense: expense.map(r2),
    net: income.map((v, m) => r2(v - expense[m])), balance,
    expRows: rows(exp), incRows: rows(inc), elapsed: yearElapsedMonths(y, today)
  };
}

/** Category rows rolled up into groups when groups are in use. A group row carries
    its categories as `children`; categories in no group stay as themselves. */
function yearRollup(rows) {
  if (!hasGroups()) return rows;
  const out = [];
  const byGroup = new Map();
  for (const r of rows) {
    const g = r.id && r.id !== YEAR_TRIPS ? groupOf(DB.category(r.id)) : null;
    if (!g) { out.push(r); continue; }
    if (!byGroup.has(g.id)) {
      const gr = { id: 'g:' + g.id, group: g, values: new Array(12).fill(0), total: 0, children: [] };
      byGroup.set(g.id, gr); out.push(gr);
    }
    const gr = byGroup.get(g.id);
    r.values.forEach((v, m) => { gr.values[m] = Math.round((gr.values[m] + v) * 100) / 100; });
    gr.total = Math.round((gr.total + r.total) * 100) / 100;
    gr.children.push(r);
  }
  return out.sort((a, b) => (a.id === YEAR_TRIPS) - (b.id === YEAR_TRIPS) || b.total - a.total);
}

function yearCard() {
  if (ui.stats.yearY == null) ui.stats.yearY = ui.stats.y;
  const y = ui.stats.yearY;
  const d = yearData(y);
  if (!ui.stats.yearOpen) ui.stats.yearOpen = new Set();
  const step = (delta) => { ui.stats.yearY = y + delta; renderStats(); };

  const card = el('div', { class: 'card year-card' }, [
    el('div', { class: 'card-head' }, [
      el('h2', { text: tr('The year') }),
      el('div', { class: 'year-step' }, [
        el('button', { class: 'btn small ghost', text: '‹', 'aria-label': tr('Previous year'), onclick: () => step(-1) }),
        el('span', { class: 'year-step-y', text: String(y) }),
        el('button', { class: 'btn small ghost', text: '›', 'aria-label': tr('Next year'), onclick: () => step(1) })
      ])
    ])
  ]);
  const anything = d.expRows.length || d.incRows.length;
  // A year planned ahead has nothing recorded yet, but its plan is worth seeing
  if (!anything && !hasPlanFor(y)) {
    card.append(el('div', { class: 'empty', html: '<span class="big">🗓</span>' + tr('Nothing recorded in {year}', { year: y }) }));
    return card;
  }

  // The balance across the year: the spreadsheet's "Saldo finale" chart
  const pts = d.balance.map((v, m) => (v == null ? null : {
    tick: new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'narrow' }),
    label: U.monthLabel(y, m), value: v })).filter(Boolean);
  if (pts.length >= 2) {
    const wrap = el('div', { class: 'chart-wrap' });
    card.append(el('div', { class: 'year-sub' }, [
      el('span', { text: tr('End-of-month balance') }),
      el('span', { class: 'year-sub-val', text: fmtEUR(pts[pts.length - 1].value) })
    ]), wrap);
    requestAnimationFrame(() => Charts.line(wrap, pts,
      { color: U.colorOf('blue'), formatValue: fmtEUR, fit: true, height: 150 }));
  }

  const months = Array.from({ length: 12 }, (_, m) =>
    new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'short' }));
  const whole = (v) => (v ? U.fmtNum(Math.round(v)) : '–');
  const avg = (total) => (d.elapsed ? whole(total / d.elapsed) : '–');
  const monthRange = (m) => { const r = U.monthRange(y, m); return { from: r.from, to: r.to }; };

  const head = () => el('tr', {}, [
    el('th', { class: 'yt-name' }), el('th', { text: tr('Total') }), el('th', { text: tr('Ø/mo') }),
    ...months.map((mn) => el('th', { text: mn }))
  ]);
  const numCell = (v, opts = {}) => {
    const attrs = { class: 'num' + (opts.neg && v < 0 ? ' neg' : '') + (opts.click ? ' tap' : ''),
      text: opts.text != null ? opts.text : whole(v) };
    if (opts.tint) attrs.style = 'background:' + opts.tint;
    if (opts.click) attrs.onclick = opts.click;
    return el('td', attrs);
  };
  const tintFor = (v, max) => (v > 0 && max > 0
    ? 'color-mix(in srgb, var(--accent) ' + Math.round(6 + 26 * (v / max)) + '%, transparent)' : null);

  /* One table per section; they share the column layout so they line up. */
  const table = (cls, bodyRows) => el('div', { class: 'yt-scroll' }, [
    el('table', { class: 'year-table ' + cls }, [el('thead', {}, [head()]), el('tbody', {}, bodyRows)])
  ]);

  // Summary
  const sumRow = (label, vals, opts = {}) => {
    const total = opts.total != null ? opts.total : vals.reduce((s, v) => s + (v || 0), 0);
    return el('tr', { class: opts.cls || '' }, [
      el('th', { class: 'yt-name', text: label }),
      numCell(total, { neg: true, text: opts.totalText }),
      numCell(0, { text: opts.noAvg ? '' : avg(total) }),
      ...vals.map((v) => numCell(v, { neg: true, text: v == null ? '' : undefined }))
    ]);
  };
  const lastBal = [...d.balance].reverse().find((v) => v != null);
  if (anything) card.append(el('div', { class: 'year-label', text: tr('Summary') }), table('yt-summary', [
    sumRow(tr('Income'), d.income),
    sumRow(tr('Expenses'), d.expense),
    sumRow(tr('Net'), d.net, { cls: 'yt-strong' }),
    sumRow(tr('Balance'), d.balance, { totalText: lastBal != null ? whole(lastBal) : '–', noAvg: true })
  ]));

  /* Plan vs actual: once this year has a plan (planned income or a month of its own).
     What was planned to be spent and saved next to what was, month by month; a
     planned cell opens that month's plan. */
  if (hasPlanFor(y)) {
    const p = yearPlan(y);
    const started = (m) => d.balance[m] != null;
    const done = yearCompleteMonths(y, U.todayISO());
    const edit = (m) => () => openPlanMonthSheet(y, m, renderStats);
    const planRow = (label, vals, opts = {}) => {
      const total = vals.reduce((s, v) => s + (v || 0), 0);
      return el('tr', { class: opts.cls || '' }, [
        // A part of the row above ("trips" of Budget, "kept out" of Spent) sits indented under it
        el('th', { class: 'yt-name' + (opts.cls === 'yt-child' ? ' sub' : ''), text: label }),
        numCell(total, { neg: true }),
        // A plan is for all 12 months; what happened, for the months so far
        numCell(0, { text: opts.actual ? avg(total) : whole(total / 12) }),
        ...vals.map((v, m) => numCell(v, { neg: true, text: v == null ? '' : undefined,
          click: opts.editable ? edit(m) : null }))
      ]);
    };
    const headline = planHeadline(y, p.saving, d.net, done);
    // Budget = the month's budget plus trip budgets; To save = income − that. Tap a planned cell to change it
    card.append(el('div', { class: 'year-label', text: tr('Plan') }));
    if (headline) card.append(el('p', { class: 'plan-head', text: headline }));

    // Planned spending against what was spent: the spreadsheet's summary chart
    const wrap = el('div', { class: 'chart-wrap' });
    card.append(el('div', { class: 'legend-inline' }, [
      legendKey(U.colorOf('blue'), tr('Planned')), legendKey(U.colorOf('red'), tr('Spent|expenses'))]), wrap);
    const buckets = months.map((mn, m) => ({ key: String(m), label: U.monthLabel(y, m),
      tick: new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'narrow' }),
      planned: p.spend[m], spent: started(m) ? d.expense[m] : 0 }));
    requestAnimationFrame(() => Charts.groupedBars(wrap, buckets, [
      { key: 'planned', color: U.colorOf('blue'), label: tr('Planned') },
      { key: 'spent', color: U.colorOf('red'), label: tr('Spent|expenses') }
    ], { formatValue: fmtEUR }));

    const spent = d.expense.map((v, m) => (started(m) ? v : null));
    const rowsP = [];
    if (p.hasIncome) rowsP.push(planRow(tr('Income'), p.income, { editable: true }));
    rowsP.push(planRow(tr('Budget'), p.spend, { editable: true }));
    if (p.trips.some((v) => v)) rowsP.push(planRow(tr('trips'), p.trips, { cls: 'yt-child' }));
    rowsP.push(planRow(tr('Spent|expenses'), spent, { actual: true }));
    if (p.outside.some((v) => v)) {
      rowsP.push(planRow(tr('kept out'), p.outside.map((v, m) => (started(m) ? v : null)),
        { cls: 'yt-child', actual: true }));
    }
    if (p.hasIncome) {
      rowsP.push(planRow(tr('To save'), p.saving, { cls: 'yt-strong', editable: true }));
      rowsP.push(planRow(tr('Saved|money'), d.net.map((v, m) => (started(m) ? v : null)), { cls: 'yt-strong', actual: true }));
    }
    card.append(table('yt-plan', rowsP));
    if (p.outside.some((v) => v)) {
      card.append(el('p', { class: 'muted plan-note', text: tr('“Kept out”: spending left out of the ' +
        'budget. It isn’t in the plan, but it still comes out of what you save.') }));
    }
  }

  // Category grids
  const catRow = (r, sub) => {
    const isTrips = r.id === YEAR_TRIPS;
    const c = !isTrips && r.id ? DB.category(r.id) : null;
    const label = isTrips ? '✈︎ ' + tr('Trips') : r.group ? r.group.icon + ' ' + r.group.name
      : c ? c.icon + ' ' + c.name : tr('Uncategorized');
    const open = r.group && ui.stats.yearOpen.has(r.id);
    const max = Math.max(...r.values);
    const toggle = () => {
      if (open) ui.stats.yearOpen.delete(r.id); else ui.stats.yearOpen.add(r.id);
      renderStats();
    };
    const openCell = isTrips || r.group ? null
      : (m) => openCategoryDetail(c, monthRange(m), U.monthLabel(y, m));
    const nameAttrs = { class: 'yt-name' + (isTrips ? '' : ' tap') + (sub ? ' sub' : '') };
    if (r.group) nameAttrs.onclick = toggle;
    else if (!isTrips) {
      nameAttrs.onclick = () => openCategoryDetail(c, { from: y + '-01-01', to: y + '-12-31' }, String(y));
    }
    const nameEl = el('th', nameAttrs,
      [el('span', { text: (r.group ? (open ? '⌄ ' : '› ') : '') + label })]);
    const rowEl = el('tr', { class: (sub ? 'yt-child' : '') + (r.group ? ' yt-group' : '') }, [
      nameEl, numCell(r.total), numCell(0, { text: avg(r.total) }),
      ...r.values.map((v, m) => numCell(v, { tint: tintFor(v, max),
        click: openCell && v ? () => openCell(m) : null }))
    ]);
    return open ? [rowEl, ...r.children.flatMap((ch) => catRow(ch, true))] : [rowEl];
  };
  const section = (title, rows, totals) => {
    if (!rows.length) return;
    const body = yearRollup(rows).flatMap((r) => catRow(r));
    body.push(el('tr', { class: 'yt-total' }, [
      el('th', { class: 'yt-name', text: tr('Total') }),
      numCell(totals.reduce((s, v) => s + v, 0)), numCell(0, { text: avg(totals.reduce((s, v) => s + v, 0)) }),
      ...totals.map((v) => numCell(v))
    ]));
    card.append(el('div', { class: 'year-label', text: title }), table('yt-cats', body));
  };
  section(tr('Expenses'), d.expRows, d.expense);
  section(tr('Income'), d.incRows, d.income);

  card.append(el('div', { class: 'year-foot' }, [
    el('span', { class: 'muted', text: (d.elapsed && d.elapsed < 12
      ? trn(d.elapsed, 'Ø/mo over the {n} month so far.', 'Ø/mo over the {n} months so far.')
      : tr('Ø/mo is the total ÷ 12.')) +
      (d.expRows.some((r) => r.id === YEAR_TRIPS)
        ? ' ' + tr('Trips: spending kept out of Stats, counted here so the balance adds up.') : '') }),
    el('div', { class: 'year-foot-actions' }, [
      el('button', { class: 'btn small ghost', text: hasPlanFor(y) ? tr('Edit plan') : tr('Plan {year}', { year: y }),
        onclick: () => openPlanSheet(y) }),
      el('button', { class: 'btn small', text: tr('Export CSV'), onclick: () => exportYearCSV(y) })
    ])
  ]));
  return card;
}

/** The year as a CSV in the yearly-sheet shape the importer reads: per section a
    header row with the months, then a total row per group followed by its
    categories, then the rest. Every expense is in its own category here, trips
    included: a file is a record of what was spent, not of how Stats files it. */
function yearCSVRows(y) {
  const d = yearData(y);
  // Trip spending goes back to its categories for the file
  const exp = new Map();
  for (const t of ledger()) {
    if (t.type !== 'expense' || t.date.slice(0, 4) !== String(y)) continue;
    const id = t.categoryId || '';
    if (!exp.has(id)) exp.set(id, new Array(12).fill(0));
    exp.get(id)[Number(t.date.slice(5, 7)) - 1] += t.amount;
  }
  const expRows = [...exp.entries()].map(([id, values]) =>
    ({ id, values, total: values.reduce((s, v) => s + v, 0) })).sort((a, b) => b.total - a.total);
  const amt = (v) => (Math.abs(v) < 0.005 ? '' : (Math.round(v * 100) / 100).toFixed(2).replace('.', ','));
  const mHead = Array.from({ length: 12 }, (_, m) =>
    new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'short' }) + ' ' + y);
  const n = d.elapsed || 12;
  const line = (group, name, values) => {
    const total = values.reduce((s, v) => s + v, 0);
    return [group, name, ...values.map(amt), amt(total), amt(total / n)];
  };
  const out = [];
  const sectionRows = (title, rows) => {
    if (!rows.length) return;
    if (out.length) out.push([]);
    out.push(['Group', title, ...mHead, 'Total', 'Average']);
    // Ungrouped categories first: a reader carries a group down until the next
    // one starts, so after the last group they would be read as part of it
    const sections = hasGroups() ? groupSections(rows.map((r) => DB.category(r.id) ||
      { id: r.id, name: 'Uncategorized' })).sort((a, b) => !!a.group - !!b.group)
      : [{ group: null, cats: rows.map((r) => DB.category(r.id) || { id: r.id, name: 'Uncategorized' }) }];
    const byId = new Map(rows.map((r) => [r.id, r]));
    sections.forEach(({ group, cats }) => {
      const rs = cats.map((c) => byId.get(c.id || '')).filter(Boolean);
      if (group) {
        const sums = new Array(12).fill(0);
        rs.forEach((r) => r.values.forEach((v, m) => { sums[m] += v; }));
        out.push(line(group.name, 'Total', sums));
      }
      rs.forEach((r) => {
        const c = DB.category(r.id);
        out.push(line('', c ? c.name : 'Uncategorized', r.values));
      });
    });
  };
  sectionRows('Expenses', expRows);
  sectionRows('Income', d.incRows);
  return out;
}

function exportYearCSV(y) {
  const rows = yearCSVRows(y);
  if (!rows.length) return toast(tr('Nothing to export'));
  U.saveFile(exportName('year-' + y, 'csv'), CSV.serialize(rows, ';'), 'text/csv');
  toast(tr('{year} exported', { year: y }));
}
