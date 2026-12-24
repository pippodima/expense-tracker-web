/* Home tab: the dashboard, its period controls, and the category detail sheet (also opened from Stats). */
'use strict';

/* ======================= Dashboard ======================= */

function renderDashboard() {
  const root = $('#view-dashboard');
  root.innerHTML = '';
  /* Home is about today and this month. Earlier months live in Stats and Activity,
     so there's no month navigation here: the period is always the current month
     (refreshToday() rolls it over when a new month starts). */
  ui.period = { type: 'month', y: now.getFullYear(), m0: now.getMonth() };
  const r = periodRange();
  const txs = ledger().filter((t) => inRange(t, r) && countsInStats(t));
  const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  root.append(el('div', { class: 'view-title' }, [
    el('h1', { text: tr('Home') }),
    el('div', { class: 'title-right' }, [
      el('button', { class: 'total-chip', 'aria-label': tr('Balance across accounts'),
        text: fmtEUR(DB.totalBalance()), onclick: () => show('accounts') }),
      // Notification sync (Wallet or MacroDroid) is used daily, so it keeps its own button
      el('button', { class: 'icon-btn', 'aria-label': tr('Import notifications'),
        onclick: importWalletNotifications,
        html: '<svg viewBox="0 0 24 24"><path d="M19.5 9.5A8 8 0 0 0 5.2 7.4"/>' +
          '<path d="M5 3.5v4h4"/><path d="M4.5 14.5a8 8 0 0 0 14.3 2.1"/>' +
          '<path d="M19 20.5v-4h-4"/></svg>' }),
      el('button', { class: 'icon-btn', 'aria-label': tr('More'), onclick: openHomeMenu,
        html: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.3"/>' +
          '<circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>' })
    ])
  ]));

  // The one warning that can't wait: nothing is being saved at all
  if (DB.usingFallback) {
    root.append(el('div', { class: 'banner' }, [
      el('span', { text: '⚠️', style: 'font-size:1.3rem' }),
      el('div', { class: 'b-main', html: '<strong>' + tr('Temporary storage') + '</strong>' +
        tr('IndexedDB is unavailable — data lives in memory and is lost when the app closes. Export a backup before leaving.') })
    ]));
  }

  const net = income - expense;
  const bs = budgetStatus();
  const trip = activeTrip();
  const tbs = tripBudgetStatus(trip);
  // While a budgeted trip is running, your spending comes out of *its* pot and
  // never touches the monthly allowance. Featuring the monthly number then means
  // the headline can't move no matter what you add — so the trip takes the hero.
  const heroTrip = !!(tbs && tbs.active);

  if (heroTrip) {
    const rem = tbs.todayRemaining;
    root.append(el('div', { class: 'hero' }, [
      el('div', { class: 'hero-label', text: (trip.emoji || '✈️') + ' ' +
        (rem >= 0 ? tr('Left for today on {trip}', { trip: trip.name })
          : tr('Over {trip}’s daily pace', { trip: trip.name })) }),
      el('div', { class: 'hero-value ' + (rem > 0 ? 'pos' : rem < 0 ? 'neg' : ''),
        text: fmtTripMoney(trip, rem) }),
      el('div', { class: 'hero-sub muted' }, [
        tripHasFx(trip) ? el('span', { text: '≈ ' + fmtEUR(rem) }) : null,
        el('span', { text: trn(tbs.daysLeft, '{n} day left', '{n} days left') })
      ])
    ]));
  }

  /* No budget, and not set up: the month's net, as before budgets existed */
  const netHero = () => el('div', { class: 'hero' }, [
    el('div', { class: 'hero-label', text: tr('Net this month') }),
    el('div', { class: 'hero-value sens ' + (net > 0 ? 'pos' : net < 0 ? 'neg' : ''),
      text: fmtEUR(net) }),
    el('div', { class: 'hero-sub muted' }, [
      el('span', { text: '↑ ' + fmtEUR(income) }),
      el('span', { text: '↓ ' + fmtEUR(expense) })
    ])
  ]);

  // On a trip right now? Its pot comes before the monthly budget.
  const tripBlock = () => {
    if (!tbs) return null;
    const rem = tbs.todayRemaining;
    const card = el('div', { class: 'card' }, [
      el('div', { class: 'card-head' }, [
        el('h2', { text: (trip.emoji || '✈️') + ' ' + trip.name }),
        el('button', { class: 'btn small ghost', text: tr('Details'),
          onclick: () => openTripDetail(trip) })
      ])
    ]);
    if (!heroTrip) {
      card.append(el('div', { class: 'budget-today' }, [
        el('div', { class: 'bt-label', text: rem >= 0 ? tr('Left for today on this trip')
          : tr('Over the trip’s daily pace') }),
        el('div', { class: 'bt-value ' + (rem >= 0 ? 'pos' : 'neg'),
          text: fmtTripMoney(trip, rem) }),
        el('div', { class: 'muted', text:
          (tripHasFx(trip) ? '≈ ' + fmtEUR(rem) + ' · ' : '') +
          trn(tbs.daysLeft, '{n} day left', '{n} days left') })
      ]));
    } else {
      card.append(el('div', { class: 'budget-line' }, [
        el('span', { text: tr('Today') }),
        el('span', { text: fmtTripMoney(trip, tbs.spentToday) + ' / ' +
          fmtTripMoney(trip, tbs.todayAllowance) })
      ]));
    }
    card.append(meter(tbs.spent, tbs.budget),
      el('div', { class: 'muted', style: 'margin-top:6px', text:
        tr('{spent} of {total}', { spent: fmtTripMoney(trip, tbs.spent), total: fmtTripMoney(trip, tbs.budget) }) +
        (tripHasFx(trip) ? ' (≈ ' + tr('{spent} of {total}',
          { spent: fmtEUR(tbs.spent), total: fmtEUR(tbs.budget) }) + ')' : '') +
        ' · ' + tr('not counted in your monthly budget') }));
    if (tbs.committedAhead > 0) {
      card.append(el('div', { class: 'muted', style: 'margin-top:4px', text:
        tr('{amount} already booked on later days', { amount: fmtTripMoney(trip, tbs.committedAhead) }) }));
    }
    return card;
  };

  // The budget is Home's headline; with none set, this spot asks for one
  const budgetHere = () => (bs ? budgetBlock(bs, { compact: heroTrip })
    : heroTrip ? null : (budgetSetupCard() || netHero()));

  // Top spending categories (compact) — full charts live in the Stats tab
  const topBlock = () => {
    const byCat = new Map();
    txs.filter((t) => t.type === 'expense').forEach((t) => {
      byCat.set(t.categoryId, (byCat.get(t.categoryId) || 0) + t.amount);
    });
    const items = [...byCat.entries()]
      .map(([id, value]) => ({ cat: DB.category(id), value }))
      .sort((a, b) => b.value - a.value)
      .slice(0, 5);

    const catCard = el('div', { class: 'card' }, [
      el('div', { class: 'card-head' }, [
        el('h2', { text: tr('Top spending') }),
        el('button', { class: 'btn small ghost', text: tr('All stats ›'), onclick: () => show('stats') })
      ])
    ]);
    if (items.length === 0) {
      catCard.append(el('div', { class: 'empty', html: '<span class="big">🍩</span>' + tr('Nothing spent yet this month') }));
    } else {
      const maxV = items[0].value;
      items.forEach(({ cat, value }) => {
        const color = U.colorOf(cat ? cat.color : 'blue');
        catCard.append(el('button', { class: 'catbar', onclick: () => openCategoryDetail(cat) }, [
          el('span', { class: 'catbar-icon', text: cat ? cat.icon : '❓',
            style: 'background:' + U.tintOf(cat ? cat.color : 'blue') }),
          el('div', { class: 'catbar-main' }, [
            el('div', { class: 'catbar-top' }, [
              el('span', { class: 'catbar-name', text: cat ? cat.name : tr('Uncategorized') }),
              el('span', { class: 'catbar-val', text: fmtEUR(value) })
            ]),
            el('div', { class: 'catbar-track' }, [
              el('div', { class: 'catbar-fill',
                style: 'width:' + (maxV > 0 ? (value / maxV) * 100 : 0) + '%;background:' + color })
            ])
          ]),
          el('span', { class: 'catbar-chev', text: '›' })
        ]));
      });
    }
    return catCard;
  };

  renderBlocks(root, 'dashboard', {
    trip: tripBlock, budget: budgetHere, top: topBlock
  });

  // Getting started — only until the first transaction (see setupSteps). Below the
  // budget: that's still the first thing Home asks about.
  const setup = setupCard();
  if (setup) root.append(setup);

  /* At most one notice, below everything: things to categorise first (they change
     your numbers), else a backup reminder. It used to be a banner at the top plus a
     checklist row plus a popup — three asks for the same thing. */
  const pending = reviewCount();
  const uncategorized = reviewQueue().length;
  if (pending > 0) {
    root.append(el('div', { class: 'notice-row' }, [
      el('span', { class: 'n-main', text: pending === uncategorized
        ? trn(pending, '{n} imported transaction needs a category', '{n} imported transactions need a category')
        : trn(pending, '{n} import question waiting for you', '{n} import questions waiting for you') }),
      el('button', { class: 'btn small ghost', text: tr('Review'), onclick: openReviewSheet })
    ]));
  } else if (hasUnsaved()) {
    const last = DB.state.meta.lastBackup;
    const changes = DB.state.meta.changesSinceBackup || 0;
    root.append(el('div', { class: 'notice-row' }, [
      el('span', { class: 'n-main', text: !last ? tr('Not backed up yet')
        : trn(changes, '{n} change since your last backup', '{n} changes since your last backup') }),
      el('button', { class: 'btn small ghost', text: tr('Back up'), onclick: exportJSON })
    ]));
  }
}

/** Tap a Top-spending / All-categories row: Uncategorized opens the review queue;
    any other category opens a light summary sheet for the given period, with
    date/amount/place views and an "Open in Activity" escape hatch. */
function openCategoryDetail(cat, range, rangeLabel) {
  const uc = uncategorizedCat();
  if (cat && uc && cat.id === uc.id) { openReviewSheet(); return; }
  const r = range || periodRange();
  const label = rangeLabel || periodLabel();
  const catId = cat ? cat.id : null;
  let sort = 'date';
  const openPlaces = new Set();

  openSheet((cat ? cat.icon + ' ' + cat.name : tr('Uncategorized')), (body, api) => {
    api.refresh = () => {
      const txs = ledger();                 // net of linked refunds
      const all = txs.filter((t) => t.categoryId === catId && inRange(t, r));
      const expenses = all.filter((t) => t.type === 'expense');
      const spent = expenses.reduce((s, t) => s + t.amount, 0);
      const income = all.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
      const monthExp = txs
        .filter((t) => t.type === 'expense' && inRange(t, r))
        .reduce((s, t) => s + t.amount, 0);
      const pct = monthExp > 0 ? Math.round((spent / monthExp) * 100) : 0;
      const avg = expenses.length ? spent / expenses.length : 0;
      const biggest = expenses.reduce((mx, t) => (!mx || t.amount > mx.amount ? t : mx), null);
      body.innerHTML = '';
      body.append(el('div', { class: 'cat-detail-head' }, [
        el('div', { class: 'cat-detail-total' + (spent === 0 && income > 0 ? ' pos' : ''),
          text: fmtEUR(spent > 0 || income === 0 ? spent : income) }),
        el('div', { class: 'muted', text:
          label + ' · ' + trn(all.length, '{n} transaction', '{n} transactions') +
          (pct ? ' · ' + tr('{pct}% of spending', { pct }) : '') })
      ]));

      // Per-category limit, if one is set for this category
      const cb = catId ? catBudgetStatus(catId, r) : null;
      if (cb) {
        body.append(el('div', { class: 'catbudget' }, [
          el('div', { class: 'budget-line' }, [
            el('span', { text: tr('Monthly limit') }),
            el('span', { class: cb.over ? 'neg' : 'pos',
              text: fmtEUR(cb.spent) + ' / ' + fmtEUR(cb.limit) })
          ]),
          meter(cb.spent, cb.limit),
          el('div', { class: 'muted', style: 'margin-top:6px', text: cb.over
            ? tr('{amount} over the limit', { amount: fmtEUR(-cb.remaining) })
            : tr('{amount} left this month', { amount: fmtEUR(cb.remaining) }) })
        ]));
      }

      if (all.length > 1 && biggest) {
        body.append(el('div', { class: 'cat-detail-stats' }, [
          el('div', { class: 'tile' }, [
            el('div', { class: 't-label', text: tr('Average') }),
            el('div', { class: 't-value', style: 'font-size:1.1rem', text: fmtEUR(avg) })
          ]),
          // Biggest is tappable — jumps to that specific transaction.
          el('button', { class: 'tile tile-btn', onclick: () => openTxSheet(biggest) }, [
            el('div', { class: 't-label', text: tr('Biggest ›') }),
            el('div', { class: 't-value', style: 'font-size:1.1rem', text: fmtEUR(biggest.amount) })
          ])
        ]));
      }

      const seg = el('div', { class: 'seg seg-4', style: 'margin:14px 0 10px' });
      const bDate = el('button', { text: tr('Date') });
      const bAmt = el('button', { text: tr('Amount') });
      const bPlace = el('button', { text: tr('By place') });
      const listWrap = el('div');
      const syncSeg = () => {
        bDate.className = sort === 'date' ? 'active' : '';
        bAmt.className = sort === 'amount' ? 'active' : '';
        bPlace.className = sort === 'place' ? 'active' : '';
      };

      const txRowEl = (t) => {
        const acct = DB.account(t.accountId);
        return el('button', { class: 'cat-tx', onclick: () => openTxSheet(t) }, [
          el('div', { class: 'cat-tx-main' }, [
            el('div', { class: 'cat-tx-note', text: t.note || (cat ? cat.name : tr('Transaction')) }),
            el('div', { class: 'cat-tx-sub', text: txWhen(t) + (acct ? ' · ' + acct.name : '') }),
            refundTag(t)
          ]),
          // The amount as charged; the totals above are net of refunds
          el('div', { class: 'cat-tx-amt' + (t.type === 'income' ? ' pos' : ''),
            text: (t.type === 'income' ? '+ ' : '− ') + fmtEUR(rawTx(t).amount) })
        ]);
      };

      const drawList = () => {
        listWrap.innerHTML = '';
        if (sort === 'place') {
          const groups = groupByMerchant(all);
          groups.forEach((g) => {
            const sub = el('div', { class: 'place-sub' });
            let open = false;
            const row = el('button', { class: 'place-row', onclick: () => {
              open = !open;
              sub.classList.toggle('show', open);
              row.querySelector('.place-chev').textContent = open ? '⌄' : '›';
            } }, [
              el('div', { class: 'place-main' }, [
                el('div', { class: 'place-name', text: g.label }),
                el('div', { class: 'place-count', text:
                  trn(g.count, '{n} transaction', '{n} transactions') })
              ]),
              el('div', { class: 'place-total', text: fmtEUR(Math.abs(g.total)) }),
              el('span', { class: 'place-chev', text: '›' })
            ]);
            g.txs.forEach((t) => sub.append(txRowEl(t)));
            listWrap.append(el('div', { class: 'place-group' }, [row, sub]));
          });
          return;
        }
        const sorted = [...all].sort(sort === 'amount'
          ? (a, b) => b.amount - a.amount
          : (a, b) => b.date.localeCompare(a.date));
        sorted.forEach((t) => listWrap.append(txRowEl(t)));
      };

      bDate.addEventListener('click', () => { sort = 'date'; syncSeg(); drawList(); });
      bAmt.addEventListener('click', () => { sort = 'amount'; syncSeg(); drawList(); });
      bPlace.addEventListener('click', () => { sort = 'place'; syncSeg(); drawList(); });
      syncSeg(); seg.append(bDate, bAmt, bPlace);
      body.append(seg, listWrap);
      drawList();

      body.append(el('button', {
        class: 'btn block ghost', style: 'margin-top:14px', text: tr('Open in Activity ›'),
        onclick: () => {
          api.close();
          ui.tx.q = ''; ui.tx.accountId = ''; ui.tx.categoryId = catId || '';
          ui.tx.from = r.from; ui.tx.to = r.to; ui.tx.limit = 100;
          show('transactions');
        }
      }));
    };
    api.refresh();
  }, { tall: true });
}

/** Home's ⋯: Search, Hide amounts and Arrange, which used to be icons in the title
    row. Wallet sync keeps its own button there. */
function openHomeMenu() {
  openSheet(tr('Home'), (body, api) => {
    const item = (icon, label, fn) => el('button', { class: 'pick-row', onclick: () => { api.close(); fn(); } }, [
      el('span', { class: 'menu-icon', text: icon }), el('span', { text: label })]);
    body.append(
      item('🔍', tr('Search'), openGlobalSearch),
      item(privacyCfg().on ? '👁' : '🙈', privacyCfg().on ? tr('Show amounts') : tr('Hide amounts'), togglePrivacy),
      item('↕️', tr('Arrange Home'), () => openArrangeSheet('dashboard'))
    );
  });
}
