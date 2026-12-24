/* Stats tab: timeframe and bucketing, the Overview sub-view, and period comparison. */
'use strict';

/* ======================= Stats ======================= */

const pad2 = (n) => String(n).padStart(2, '0');
const isoOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());

function pickGranularity(from, to) {
  const days = (new Date(to) - new Date(from)) / 86400000 + 1;
  if (days <= 62) return 'day';
  if (days <= 731) return 'month';
  return 'year';
}

function statsRange() {
  const s = ui.stats;
  if (s.range === 'year') {
    return { from: s.y + '-01-01', to: s.y + '-12-31', gran: 'month', label: String(s.y), nav: true };
  }
  if (s.range === 'all') {
    const dates = DB.state.transactions.map((t) => t.date).sort();
    const from = dates[0] || U.todayISO();
    const to = dates[dates.length - 1] || U.todayISO();
    return { from, to, gran: pickGranularity(from, to), label: tr('All time'), nav: false };
  }
  if (s.range === 'custom' && s.from && s.to) {
    return { from: s.from, to: s.to, gran: pickGranularity(s.from, s.to), label: tr('Custom'), nav: false };
  }
  const r = U.monthRange(s.y, s.m0);
  return { from: r.from, to: r.to, gran: 'day', label: U.monthLabel(s.y, s.m0), nav: true };
}

/* Aggregate income/expense into ordered day/month/year buckets across [from,to]. */
function bucketize(txs, from, to, gran) {
  const buckets = new Map();
  const add = (key) => { if (!buckets.has(key)) buckets.set(key, { income: 0, expense: 0 }); };
  const start = new Date(from + 'T12:00:00'), end = new Date(to + 'T12:00:00');
  if (gran === 'day') {
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) add(isoOf(d));
  } else if (gran === 'month') {
    for (let d = new Date(start.getFullYear(), start.getMonth(), 1); d <= end; d.setMonth(d.getMonth() + 1)) {
      add(d.getFullYear() + '-' + pad2(d.getMonth() + 1));
    }
  } else {
    for (let yy = start.getFullYear(); yy <= end.getFullYear(); yy++) add(String(yy));
  }
  txs.forEach((t) => {
    if (gran === 'day' && isMonthlyTotal(t)) return;   // no day to put a month's total on
    const key = gran === 'day' ? t.date : gran === 'month' ? t.date.slice(0, 7) : t.date.slice(0, 4);
    const b = buckets.get(key);
    if (!b) return;
    if (t.type === 'income') b.income += t.amount; else b.expense += t.amount;
  });
  return [...buckets.entries()].map(([key, v]) => {
    let label, tick;
    if (gran === 'day') {
      label = U.fmtDate(key, { weekday: 'short', day: 'numeric', month: 'short' });
      tick = String(Number(key.slice(8)));
    } else if (gran === 'month') {
      const [y, m] = key.split('-').map(Number);
      label = U.monthLabel(y, m - 1);
      tick = new Date(y, m - 1, 1).toLocaleDateString(U.locale(), { month: 'short' });
    } else {
      label = key; tick = key;
    }
    return { key, income: v.income, expense: v.expense, net: v.income - v.expense, label, tick };
  });
}

function renderStats() {
  const root = $('#view-stats');
  root.innerHTML = '';
  const rg = statsRange();
  const txs = ledger().filter(        // net of linked refunds
    (t) => t.date >= rg.from && t.date <= rg.to && countsInStats(t));
  const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  const days = (new Date(rg.to) - new Date(rg.from)) / 86400000 + 1;

  // The arrange button acts on whichever sub-view you're looking at
  const arrangeable = ui.stats.view === 'overview' ? 'stats-overview'
    : ui.stats.view === 'trends' ? 'stats-trends' : null;
  root.append(el('div', { class: 'view-title' }, [
    el('h1', { text: tr('Stats') }),
    arrangeable ? el('div', { class: 'title-right' }, [arrangeButton(arrangeable)]) : null
  ]));

  // Sub-tabs first, so they stay put while the control under them changes
  const vseg = el('div', { class: 'seg seg-4 seg-scroll', style: 'margin-bottom:12px' });
  [['overview', tr('Overview')], ['trends', tr('Trends')], ['calendar', tr('Calendar')],
   ['merchants', tr('Places')], ['trips', tr('Trips')]].forEach(([val, lbl]) => {
    vseg.append(el('button', {
      class: ui.stats.view === val ? 'active' : '', text: lbl,
      onclick: () => { ui.stats.view = val; renderStats(); }
    }));
  });
  root.append(vseg);
  // On a narrow screen the bar scrolls: keep the open tab in sight
  requestAnimationFrame(() => {
    const a = vseg.querySelector('.active');
    if (a && vseg.scrollWidth > vseg.clientWidth) {
      vseg.scrollLeft = Math.max(0, a.offsetLeft - (vseg.clientWidth - a.offsetWidth) / 2);
    }
  });

  // Only the control that does something here: Trends has its own 6/12/24 window,
  // Calendar steps a month at a time, the rest take the period
  if (ui.stats.view === 'calendar') root.append(statsMonthStepper());
  else if (ui.stats.view !== 'trends') root.append(statsPeriodBar(rg));

  if (ui.stats.view === 'trends') return statsTrends(root);
  if (ui.stats.view === 'calendar') return statsCalendar(root);
  if (ui.stats.view === 'merchants') return statsMerchants(root, rg, txs);
  if (ui.stats.view === 'trips') return statsTrips(root, rg);
  statsOverview(root, rg, txs, income, expense, days);
}

/** ‹ period pill › — the pill opens the range picker. */
function statsPeriodBar(rg) {
  const nav = el('div', { class: 'month-nav' });
  if (rg.nav) {
    const prev = el('button', { class: 'mn-btn', text: '‹' });
    prev.addEventListener('click', () => statsShift(-1));
    nav.append(prev);
  }
  nav.append(el('button', { class: 'mn-label pill', onclick: openStatsRangeSheet }, [
    el('span', { text: rg.label }),
    el('span', { class: 'pill-caret', text: '⌄' })
  ]));
  if (rg.nav) {
    const next = el('button', { class: 'mn-btn', text: '›' });
    next.addEventListener('click', () => statsShift(1));
    nav.append(next);
  }
  return nav;
}

/** ‹ month › for the calendar, which is always one month whatever the period. */
function statsMonthStepper() {
  const nav = el('div', { class: 'month-nav' });
  const prev = el('button', { class: 'mn-btn', text: '‹' });
  const next = el('button', { class: 'mn-btn', text: '›' });
  prev.addEventListener('click', () => statsShiftMonth(-1));
  next.addEventListener('click', () => statsShiftMonth(1));
  nav.append(prev, el('div', { class: 'mn-label', text: U.monthLabel(ui.stats.y, ui.stats.m0) }), next);
  return nav;
}

function statsOverview(root, rg, txs, income, expense, days) {
  const net = income - expense;
  const tilesBlock = () => el('div', { class: 'tiles' }, [
    el('div', { class: 'tile' }, [
      el('div', { class: 't-label', text: tr('Income') }),
      el('div', { class: 't-value pos', text: fmtEUR(income) })
    ]),
    el('div', { class: 'tile' }, [
      el('div', { class: 't-label', text: tr('Expenses') }),
      // Spending is normal, not an error: red is kept for warnings (a negative net)
      el('div', { class: 't-value', text: fmtEUR(expense) })
    ]),
    el('div', { class: 'tile' }, [
      el('div', { class: 't-label', text: tr('Net') }),
      el('div', { class: 't-value ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : ''), text: fmtEUR(net) })
    ]),
    el('div', { class: 'tile' }, [
      el('div', { class: 't-label', text: tr('Avg spend / day') }),
      el('div', { class: 't-value', text: fmtEUR(days > 0 ? expense / days : 0) })
    ])
  ]);

  // Nothing to arrange when there's nothing to show — the tiles still lead,
  // because "all zeros" is itself the answer, and then the explanation.
  if (income === 0 && expense === 0) {
    root.append(tilesBlock(), statsEmptyNote(rg));
    return;
  }

  const buckets = bucketize(txs, rg.from, rg.to, rg.gran);
  /* A month made only of monthly totals (a yearly sheet) has nothing for day bars or
     a day-by-day net line: two empty charts with a 0–10 axis said nothing. One line
     says why instead, and the net chart steps aside. */
  const noDays = rg.gran === 'day' && !txs.some((t) => !isMonthlyTotal(t));

  // Income vs Expenses (grouped bars)
  const inoutBlock = () => {
    if (noDays) {
      return el('div', { class: 'muted chart-note solo', text:
        tr('📅 Only monthly totals in {period}, so there are no day-by-day charts. The figures above include them.',
          { period: rg.label }) });
    }
    const gbCard = el('div', { class: 'card' }, [
      el('h2', { text: tr('Income vs expenses') }),
      el('div', { class: 'legend-inline' }, [
        legendKey(U.colorOf('aqua'), tr('Income')),
        legendKey(U.colorOf('red'), tr('Expenses'))
      ])
    ]);
    const gbWrap = el('div', { class: 'chart-wrap' });
    gbCard.append(gbWrap);
    // Day bars can't hold a month's total from a yearly sheet: say what's left out
    const monthlyIn = (type) => (rg.gran === 'day' ? txs.filter((t) => t.type === type && isMonthlyTotal(t))
      .reduce((s, t) => s + t.amount, 0) : 0);
    const mOut = monthlyIn('expense'), mIn = monthlyIn('income');
    if (mOut || mIn) {
      gbCard.append(el('div', { class: 'muted chart-note', text:
        tr('📅 Not in the bars: monthly totals of {what}', { what:
          [mOut ? tr('{amount} spent', { amount: fmtEUR(mOut) }) : '',
           mIn ? tr('{amount} earned', { amount: fmtEUR(mIn) }) : ''].filter(Boolean).join(tr(' and ')) }) }));
    }
    requestAnimationFrame(() => Charts.groupedBars(gbWrap, buckets, [
      { key: 'income', color: U.colorOf('aqua'), label: tr('In') },
      { key: 'expense', color: U.colorOf('red'), label: tr('Out') }
    ], { formatValue: fmtEUR }));
    return gbCard;
  };

  // Net over time (line)
  const netBlock = () => {
    if (noDays) return null;
    const netCard = el('div', { class: 'card' }, [el('h2', { text: tr('Net over time') })]);
    const netWrap = el('div', { class: 'chart-wrap' });
    netCard.append(netWrap);
    requestAnimationFrame(() => Charts.line(netWrap,
      buckets.map((b) => ({ tick: b.tick, label: b.label, value: Math.round(b.net * 100) / 100 })),
      { color: U.colorOf('blue'), formatValue: fmtEUR }));
    return netCard;
  };

  // Spending by category (donut). With category groups in use, a toggle totals by
  // group instead; a group row expands into its categories. Categories that sit in
  // no group stay as themselves, so the two views always add up to the same total.
  const categoriesBlock = () => {
    const byCat = new Map();
    txs.filter((t) => t.type === 'expense').forEach((t) => {
      byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amount);
    });
    const grouped = hasGroups() && ui.stats.catMode === 'groups';
    const catEntry = ([id, value]) => {
      const c = DB.category(id);
      return { id, value, cat: c, label: c ? c.name : tr('Uncategorized'), icon: c ? c.icon : '❓',
               colorKey: c ? c.color : 'blue' };
    };
    let entries = [...byCat.entries()].map(catEntry);
    if (grouped) {
      const byGroup = new Map();
      const loose = [];
      entries.forEach((e) => {
        const g = groupOf(e.cat);
        if (!g) { loose.push(e); return; }
        if (!byGroup.has(g.id)) {
          byGroup.set(g.id, { id: 'g:' + g.id, value: 0, group: g, label: g.name, icon: g.icon,
            colorKey: g.color, children: [] });
        }
        const ge = byGroup.get(g.id);
        ge.value += e.value; ge.children.push(e);
      });
      byGroup.forEach((ge) => ge.children.sort((a, b) => b.value - a.value));
      entries = [...byGroup.values(), ...loose];
    }
    entries.sort((a, b) => b.value - a.value);
    /* The donut and the list below it both show the top 7 and one "Other" slice. The
       list's Other row opens into the rest, so twenty rows don't print by default. */
    const { top, rest } = splitOther(entries);
    const OTHER_FILL = '#898781';
    const other = rest.length ? { id: '__other', value: rest.reduce((s, d) => s + d.value, 0),
      label: tr('Other ({n})', { n: rest.length }), icon: '•', tint: 'var(--surface-2)', fill: OTHER_FILL } : null;
    const items = [...top, ...(other ? [other] : [])].map((e) => ({ id: e.id, value: e.value,
      label: e.id === '__other' ? tr('Other|categories') : e.label, icon: e.icon,
      color: e.fill || U.colorOf(e.colorKey) }));

    // One card: donut + the full category list, which doubles as the legend
    // (the old separate legend + "All categories" card said the same thing twice)
    const donutCard = el('div', { class: 'card' }, [
      el('div', { class: 'card-head' }, [
        el('h2', { text: grouped ? tr('Spending by group') : tr('Spending by category') }),
        el('span', { class: 'muted', text: grouped ? (() => {
          const nG = entries.filter((e) => e.group).length, nL = entries.length - nG;
          return trn(nG, '{n} group', '{n} groups') +
            (nL ? ' · ' + tr('{n} ungrouped', { n: nL }) : '');
        })() : trn(byCat.size, '{n} category', '{n} categories') })
      ])
    ]);
    if (hasGroups()) {
      const mode = el('div', { class: 'seg', style: 'margin:0 0 12px' });
      [['cats', tr('Categories')], ['groups', tr('Groups')]].forEach(([key, label]) => {
        mode.append(el('button', {
          class: (grouped ? 'groups' : 'cats') === key ? 'active' : '', text: label,
          onclick: () => { ui.stats.catMode = key; ui.stats.donutSel = null; renderStats(); }
        }));
      });
      donutCard.append(mode);
    }
    if (!items.length) {
      donutCard.append(el('div', { class: 'empty', html:
        '<span class="big">○</span>' + tr('No expenses in this period') }));
      return donutCard;
    }
    if (ui.stats.donutSel && !items.some((d) => d.id === ui.stats.donutSel)) ui.stats.donutSel = null;
    const wrap = el('div', { class: 'chart-wrap' });
    const list = el('div');
    const maxV = entries[0].value;
    const openCat = (cat) => openCategoryDetail(cat, { from: rg.from, to: rg.to }, rg.label);
    if (!ui.stats.groupOpen) ui.stats.groupOpen = new Set();

    const bar = (e, opts) => el('button', {
      class: 'catbar' + (opts.sub ? ' sub' : '') + (opts.dim ? ' dim' : ''), onclick: opts.onclick
    }, [
      el('span', { class: 'catbar-icon', text: e.icon, style: 'background:' + (e.tint || U.tintOf(e.colorKey)) }),
      el('div', { class: 'catbar-main' }, [
        el('div', { class: 'catbar-top' }, [
          el('span', { class: 'catbar-name', text: e.label }),
          el('span', { class: 'catbar-val', text: fmtEUR(e.value) })
        ]),
        el('div', { class: 'catbar-track' }, [
          // "Other" can add up to more than the biggest category
          el('div', { class: 'catbar-fill', style: 'width:' + (maxV > 0 ? Math.min(100, (e.value / maxV) * 100) : 0) +
            '%;background:' + (e.fill || U.colorOf(e.colorKey)) })
        ])
      ]),
      el('span', { class: 'catbar-pct', text: (expense > 0 ? Math.round((e.value / expense) * 100) : 0) + '%' }),
      el('span', { class: 'catbar-chev', text: opts.chev || '›' })
    ]);

    const draw = () => {
      const sel = items.find((d) => d.id === ui.stats.donutSel);
      Charts.donut(wrap, items, {
        selectedId: ui.stats.donutSel,
        onSelect: (id) => { ui.stats.donutSel = id; draw(); },
        centerLabel: sel ? sel.label : tr('Expenses'),
        centerValue: fmtEUR(sel ? sel.value : expense)
      });
      list.innerHTML = '';
      const selId = ui.stats.donutSel;
      const row = (e, dim, sub) => {
        if (!e.group) {
          list.append(bar(e, { dim, sub, onclick: () => openCat(e.cat) }));
          return;
        }
        const open = ui.stats.groupOpen.has(e.id);
        list.append(bar(e, { dim, sub, chev: open ? '⌄' : '›', onclick: () => {
          if (open) ui.stats.groupOpen.delete(e.id); else ui.stats.groupOpen.add(e.id);
          draw();
        } }));
        if (open) e.children.forEach((c) => list.append(bar(c, { sub: true, onclick: () => openCat(c.cat) })));
      };
      top.forEach((e) => row(e, selId && selId !== e.id, false));
      if (other) {
        const open = !!ui.stats.otherOpen;
        const dimRest = selId && selId !== '__other';
        list.append(bar(other, { dim: dimRest, chev: open ? '⌄' : '›', onclick: () => {
          ui.stats.otherOpen = !open; draw();
        } }));
        if (open) rest.forEach((e) => row(e, dimRest, true));
      }
    };
    draw();
    donutCard.append(wrap, list);
    return donutCard;
  };

  renderBlocks(root, 'stats-overview', {
    tiles: tilesBlock,
    compare: () => comparisonCard(rg),
    inout: inoutBlock,
    net: netBlock,
    categories: categoriesBlock
  });
}

/** The donut's split: up to 8 entries show as they are; past that, the top 7 and the
    rest folded into one "Other". Entries arrive sorted biggest first. */
function splitOther(entries, keep = 7) {
  if (entries.length <= keep + 1) return { top: entries, rest: [] };
  return { top: entries.slice(0, keep), rest: entries.slice(keep) };
}

/** An all-zero Overview has four very different causes and used to look
    identical in each: a month you simply haven't recorded yet, a month whose
    spending all belongs to a trip that stats deliberately hide, a month holding
    only transfers, and an empty app. Say which one it is, and offer the way out. */
function statsEmptyNote(rg) {
  const inRange = ledger().filter((t) => t.date >= rg.from && t.date <= rg.to);
  const hidden = inRange.filter((t) => !countsInStats(t));
  const box = el('div', { class: 'card empty-note' });
  const head = (icon, title, msg) => box.append(
    el('div', { class: 'empty-note-icon', text: icon }),
    el('h2', { text: title }),
    el('p', { class: 'muted', text: msg })
  );

  if (hidden.length) {
    const names = [...new Set(hidden.map((t) => (tripForDate(t.date) || {}).name).filter(Boolean))];
    const spent = hidden.reduce((s, t) => s + t.amount, 0);
    head('✈️', tr('It’s all trip spending'),
      trn(hidden.length,
        '{amount} across {n} transaction here belong to {trip}. Trips are kept out of monthly ' +
        'stats on purpose, so a holiday doesn’t skew your normal baseline.',
        '{amount} across {n} transactions here belong to {trip}. Trips are kept out of monthly ' +
        'stats on purpose, so a holiday doesn’t skew your normal baseline.',
        { amount: fmtEUR(spent), trip: names.length ? names.join(', ') : tr('a trip') }));
    box.append(
      el('button', { class: 'btn block primary', text: tr('See the trip'),
        onclick: () => { ui.stats.view = 'trips'; renderStats(); } }),
      el('div', { class: 'spacer' }),
      el('button', { class: 'btn block', text: tr('Count trips in stats instead'),
        onclick: async () => {
          await DB.setMeta('tripSettings',
            Object.assign({}, tripSettings(), { excludeFromStats: false }));
          render();
        } })
    );
    return box;
  }

  if (inRange.length) {
    head('⇄', tr('Only transfers here'),
      trn(inRange.length,
        '{n} movement in this period, all between your own accounts. Transfers never count as ' +
        'income or expense — the money didn’t leave your pocket.',
        '{n} movements in this period, all between your own accounts. Transfers never count as ' +
        'income or expense — the money didn’t leave your pocket.'));
    box.append(el('button', { class: 'btn block', text: tr('See them in Activity'),
      onclick: () => {
        ui.tx = Object.assign({}, ui.tx, { from: rg.from, to: rg.to, q: '', limit: 100 });
        show('transactions');
      } }));
    return box;
  }

  // Nothing at all in range — point at the month that does have something
  const counted = ledger().filter((t) => t.type !== 'transfer' && countsInStats(t));
  const latest = counted.reduce((mx, t) => (t.date > mx ? t.date : mx), '');
  if (latest && latest < rg.from) {
    const ly = Number(latest.slice(0, 4)), lm = Number(latest.slice(5, 7)) - 1;
    head('🗓', tr('Nothing in {period} yet', { period: rg.label }),
      tr('A new period starts empty. Add something, or look back at the last month that ' +
      'has data.'));
    box.append(el('button', { class: 'btn block primary', text: tr('Go to {month}', { month: U.monthLabel(ly, lm) }),
      onclick: () => {
        ui.stats.range = 'month'; ui.stats.y = ly; ui.stats.m0 = lm;
        ui.stats.donutSel = null; renderStats();
      } }));
    return box;
  }

  head('📊', tr('No transactions in this period'),
    counted.length ? tr('Try a different period from the pill above.')
      : tr('Add your first transaction with the + button and this fills in.'));
  return box;
}

/* ---------------- Period comparison ---------------- */

function previousRange(rg) {
  if (ui.stats.range === 'month') {
    const d = new Date(ui.stats.y, ui.stats.m0 - 1, 1);
    const r = U.monthRange(d.getFullYear(), d.getMonth());
    return { from: r.from, to: r.to, label: U.monthLabel(d.getFullYear(), d.getMonth()) };
  }
  if (ui.stats.range === 'year') {
    const y = ui.stats.y - 1;
    return { from: y + '-01-01', to: y + '-12-31', label: String(y) };
  }
  // Custom / all: shift back by the same span
  const span = (new Date(rg.to) - new Date(rg.from)) / 86400000 + 1;
  const to = new Date(new Date(rg.from).getTime() - 86400000);
  const from = new Date(to.getTime() - (span - 1) * 86400000);
  return { from: isoOf(from), to: isoOf(to), label: tr('previous {n} days', { n: Math.round(span) }) };
}

function comparisonCard(rg) {
  const prev = previousRange(rg);
  const txs = ledger();
  const curTx = txs.filter(
    (t) => t.type === 'expense' && t.date >= rg.from && t.date <= rg.to && countsInStats(t));
  const prevTx = txs.filter(
    (t) => t.type === 'expense' && t.date >= prev.from && t.date <= prev.to && countsInStats(t));
  if (!prevTx.length && !curTx.length) return null;
  const cur = curTx.reduce((s, t) => s + t.amount, 0);
  const old = prevTx.reduce((s, t) => s + t.amount, 0);
  const diff = cur - old;
  const pct = old > 0 ? Math.round((diff / old) * 100) : null;

  const byCat = (list) => {
    const m = new Map();
    list.forEach((t) => m.set(t.categoryId, (m.get(t.categoryId) || 0) + t.amount));
    return m;
  };
  const a = byCat(curTx), b = byCat(prevTx);
  const movers = [...new Set([...a.keys(), ...b.keys()])].map((id) => ({
    cat: DB.category(id), now: a.get(id) || 0, before: b.get(id) || 0,
    diff: (a.get(id) || 0) - (b.get(id) || 0)
  })).filter((m) => Math.abs(m.diff) >= 0.01)
    .sort((x, y) => Math.abs(y.diff) - Math.abs(x.diff)).slice(0, 5);

  const card = el('div', { class: 'card' }, [
    el('div', { class: 'card-head' }, [
      el('h2', { text: tr('vs {period}', { period: prev.label }) }),
      el('span', { class: 'muted', text: fmtEUR(old) + ' → ' + fmtEUR(cur) })
    ]),
    el('div', { class: 'cmp-head' }, [
      // Spending more than last time is plain text, not a warning; less is money kept
      el('span', { class: 'cmp-delta ' + (diff < 0 ? 'pos' : ''), text:
        (diff > 0 ? '+' : diff < 0 ? '−' : '') + fmtEUR(Math.abs(diff)) }),
      el('span', { class: 'muted', text: pct === null ? tr('no comparison data')
        : diff > 0 ? tr('+{pct}% more spent', { pct }) : tr('{pct}% less spent', { pct }) })
    ])
  ]);
  if (movers.length) {
    card.append(el('div', { class: 'sub-title', style: 'margin-top:12px', text: tr('Biggest changes') }));
    movers.forEach((m) => {
      card.append(el('div', { class: 'cmp-row' }, [
        el('span', { class: 'cmp-icon', text: m.cat ? m.cat.icon : '❓',
          style: 'background:' + U.tintOf(m.cat ? m.cat.color : 'blue') }),
        // Name over the before → after line, so the name gets the full width
        el('span', { class: 'cmp-main' }, [
          el('span', { class: 'cmp-name', text: m.cat ? m.cat.name : tr('Uncategorized') }),
          el('span', { class: 'cmp-vals muted', text: fmtEUR(m.before) + ' → ' + fmtEUR(m.now) })
        ]),
        el('span', { class: 'cmp-diff ' + (m.diff < 0 ? 'pos' : ''), text:
          (m.diff > 0 ? '+' : '−') + fmtEUR(Math.abs(m.diff)) })
      ]));
    });
  }
  return card;
}

function legendKey(color, label) {
  return el('span', { class: 'lg-key' }, [
    el('span', { class: 'dot', style: 'background:' + color }),
    el('span', { text: label })
  ]);
}

function openStatsRangeSheet() {
  openSheet(tr('Period'), (body, api) => {
    const pick = (val) => async () => {
      ui.stats.range = val;
      if (val === 'custom' && !ui.stats.from) {
        const r = U.monthRange(ui.stats.y, ui.stats.m0);
        ui.stats.from = r.from; ui.stats.to = r.to;
      }
      ui.stats.donutSel = null;
      api.close(); renderStats();
    };
    [['month', tr('This month'), tr('One month at a time')],
     ['year', tr('Year'), tr('A whole year, month by month')],
     ['all', tr('All time'), tr('Everything you have recorded')],
     ['custom', tr('Custom range'), tr('Pick your own dates')]].forEach(([val, title, sub]) => {
      body.append(el('button', { class: 'pick-row', onclick: pick(val) }, [
        el('div', { class: 's-main' }, [
          el('div', { text: title }),
          el('div', { class: 's-sub', text: sub })
        ]),
        el('span', { class: 'pick-check', text: ui.stats.range === val ? '✓' : '' })
      ]));
    });
    if (ui.stats.range === 'custom') {
      const from = el('input', { type: 'date', value: ui.stats.from });
      const to = el('input', { type: 'date', value: ui.stats.to });
      const apply = () => {
        if (!from.value || !to.value || from.value > to.value) return;
        ui.stats.from = from.value; ui.stats.to = to.value;
        ui.stats.donutSel = null; renderStats();
      };
      from.addEventListener('change', apply);
      to.addEventListener('change', apply);
      body.append(el('hr', { class: 'sep' }), el('div', { class: 'field-row' }, [
        el('div', { class: 'field' }, [el('label', { text: tr('From') }), from]),
        el('div', { class: 'field' }, [el('label', { text: tr('To') }), to])
      ]));
    }
  });
}

function statsShift(delta) {
  if (ui.stats.range === 'year') {
    ui.stats.y += delta;
  } else {
    const d = new Date(ui.stats.y, ui.stats.m0 + delta, 1);
    ui.stats.y = d.getFullYear(); ui.stats.m0 = d.getMonth();
  }
  ui.stats.donutSel = null;
  renderStats();
}
