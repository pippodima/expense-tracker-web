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
      el('h2', { text: 'The year' }),
      el('div', { class: 'year-step' }, [
        el('button', { class: 'btn small ghost', text: '‹', 'aria-label': 'Previous year', onclick: () => step(-1) }),
        el('span', { class: 'year-step-y', text: String(y) }),
        el('button', { class: 'btn small ghost', text: '›', 'aria-label': 'Next year', onclick: () => step(1) })
      ])
    ])
  ]);
  const anything = d.expRows.length || d.incRows.length;
  if (!anything) {
    card.append(el('div', { class: 'empty', html: '<span class="big">🗓</span>Nothing recorded in ' + y }));
    return card;
  }

  // The balance across the year: the spreadsheet's "Saldo finale" chart
  const pts = d.balance.map((v, m) => (v == null ? null : {
    tick: new Date(y, m, 1).toLocaleDateString('it-IT', { month: 'narrow' }),
    label: U.monthLabel(y, m), value: v })).filter(Boolean);
  if (pts.length >= 2) {
    const wrap = el('div', { class: 'chart-wrap' });
    card.append(el('div', { class: 'year-sub' }, [
      el('span', { text: 'End-of-month balance' }),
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
    el('th', { class: 'yt-name' }), el('th', { text: 'Total' }), el('th', { text: 'Ø/mo' }),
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
  card.append(el('div', { class: 'year-label', text: 'Summary' }), table('yt-summary', [
    sumRow('Income', d.income),
    sumRow('Expenses', d.expense),
    sumRow('Net', d.net, { cls: 'yt-strong' }),
    sumRow('Balance', d.balance, { totalText: lastBal != null ? whole(lastBal) : '–', noAvg: true })
  ]));

  // Category grids
  const catRow = (r, sub) => {
    const isTrips = r.id === YEAR_TRIPS;
    const c = !isTrips && r.id ? DB.category(r.id) : null;
    const label = isTrips ? '✈︎ Trips' : r.group ? r.group.icon + ' ' + r.group.name
      : c ? c.icon + ' ' + c.name : 'Uncategorized';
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
    const tr = el('tr', { class: (sub ? 'yt-child' : '') + (r.group ? ' yt-group' : '') }, [
      nameEl, numCell(r.total), numCell(0, { text: avg(r.total) }),
      ...r.values.map((v, m) => numCell(v, { tint: tintFor(v, max),
        click: openCell && v ? () => openCell(m) : null }))
    ]);
    return open ? [tr, ...r.children.flatMap((ch) => catRow(ch, true))] : [tr];
  };
  const section = (title, rows, totals) => {
    if (!rows.length) return;
    const body = yearRollup(rows).flatMap((r) => catRow(r));
    body.push(el('tr', { class: 'yt-total' }, [
      el('th', { class: 'yt-name', text: 'Total' }),
      numCell(totals.reduce((s, v) => s + v, 0)), numCell(0, { text: avg(totals.reduce((s, v) => s + v, 0)) }),
      ...totals.map((v) => numCell(v))
    ]));
    card.append(el('div', { class: 'year-label', text: title }), table('yt-cats', body));
  };
  section('Expenses', d.expRows, d.expense);
  section('Income', d.incRows, d.income);

  card.append(el('div', { class: 'year-foot' }, [
    el('span', { class: 'muted', text: (d.elapsed && d.elapsed < 12
      ? 'Ø/mo over the ' + d.elapsed + ' months so far.' : 'Ø/mo is the total ÷ 12.') +
      (d.expRows.some((r) => r.id === YEAR_TRIPS)
        ? ' Trips: spending kept out of Stats, counted here so the balance adds up.' : '') }),
    el('button', { class: 'btn small', text: 'Export CSV', onclick: () => exportYearCSV(y) })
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
  if (!rows.length) return toast('Nothing to export');
  U.saveFile(exportName('year-' + y, 'csv'), CSV.serialize(rows, ';'), 'text/csv');
  toast(y + ' exported');
}
