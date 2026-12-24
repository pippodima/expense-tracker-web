/* Importing a yearly sheet: a budget spreadsheet's Uscite / Entrate grid, or the
   app's own "The year" export, turned into one transaction per filled cell.

   Detect.detectGrid (js/detect.js) finds the grid; everything here decides what it
   becomes:
     · each file group becomes an app group (matched by name), each line with an
       amount a category in it (matched by name, or through a small it↔en table);
       a name that repeats across groups gets its group in brackets ("Altro (Casa)");
     · each cell is either a month's total (`monthly: true`, dated the 1st) or one
       payment on a day you pick;
     · `externalId` makes a re-import an update, and removes rows whose cell is now
       empty;
     · months that already hold detailed transactions are skipped by default, so
       the same spending isn't counted twice.
   The planning functions are pure so the tests can run them. The wizard is two
   sheets: the file (year, type, account, what a cell is, months), then categories.
   See docs/design/annual-overview.md §5. */
'use strict';

/** A month total imported from a yearly sheet, not a purchase on the 1st. Views that
    work by day or by merchant leave these out; month-level numbers count them. */
function isMonthlyTotal(t) {
  return !!(t && t.monthly);
}

/** "March 2025" for a month total. */
function monthOfTx(t) {
  return U.monthLabel(Number(t.date.slice(0, 4)), Number(t.date.slice(5, 7)) - 1);
}

/** When a transaction happened, as a row's subtitle reads it. */
function txWhen(t) {
  return isMonthlyTotal(t) ? tr('Monthly total · {month}', { month: monthOfTx(t) }) : U.fmtDate(t.date);
}

/** Seeded English names and their usual Italian spreadsheet lines, both ways. */
const GRID_SYNONYMS = [
  ['groceries', 'supermercato', 'spesa', 'alimentari', 'spesa alimentare'],
  ['dining', 'ristoranti', 'ristorante', 'pranzi e cene', 'cene fuori'],
  ['transport', 'trasporti', 'trasporto'],
  ['shopping', 'acquisti'],
  ['bills', 'bollette', 'utenze'],
  ['health', 'salute', 'spese mediche', 'farmacia e salute'],
  ['entertainment', 'divertimento', 'intrattenimento', 'svago'],
  ['salary', 'salario', 'stipendio', 'busta paga'],
  ['rent', 'affitto', 'casa', 'housing'],
  ['car', 'auto', 'macchina', 'automobile'],
  ['other', 'altro', 'altri', 'varie', 'spese varie']
];

/** URL-ish form of a name for externalIds: "Spese quotidiane" → "spese-quotidiane". */
function gridSlug(s) {
  return catKey(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/** The existing category a file line should land in by name alone, or null. */
function gridMatchCategory(name, cats) {
  const k = catKey(name);
  const exact = cats.find((c) => catKey(c.name) === k);
  if (exact) return exact;
  const role = builtinRole(name);
  const own = role && cats.find((c) => c.role === role);
  if (own) return own;
  const syn = GRID_SYNONYMS.find((list) => list.includes(k));
  if (!syn) return null;
  return cats.find((c) => syn.includes(catKey(c.name))) || null;
}

/**
 * Lines of the chosen sections, each with the category it would become.
 *   sections: [{ type, lines }] (only the ones being imported)
 * Returns [{ key, sec, type, group, name, values, placeholder,
 *            ownName, ownCatId, target: null, mode: null }]
 * `ownName` is the category name this line gets on its own; `ownCatId` the
 * existing category with that name, if any. `target` (a category id) and `mode`
 * ('monthly' | 'payment') are per-line overrides the mapping sheet sets.
 */
function planGridLines(sections, cats) {
  // A name that appears under more than one group needs the group to stay unique
  const groupsOf = new Map();
  sections.forEach((s) => s.lines.forEach((l) => {
    const k = catKey(l.name);
    if (!groupsOf.has(k)) groupsOf.set(k, new Set());
    groupsOf.get(k).add(catKey(l.group || ''));
  }));
  const used = new Set();
  const out = [];
  sections.forEach((s, sec) => s.lines.forEach((l) => {
    const repeats = groupsOf.get(catKey(l.name)).size > 1;
    const bracket = repeats && l.group && catKey(l.group) !== catKey(l.name);
    const ownName = bracket ? l.name + ' (' + l.group + ')' : l.name;
    const match = bracket
      ? cats.find((c) => catKey(c.name) === catKey(ownName)) || null
      : gridMatchCategory(ownName, cats);
    // The same group + line twice in one file still needs two ids
    let key = s.type + ':' + gridSlug(l.group || '') + '/' + gridSlug(l.name);
    for (let n = 2; used.has(key); n++) key = key.replace(/~\d+$/, '') + '~' + n;
    used.add(key);
    out.push({ key, sec, type: s.type, group: l.group || null, name: l.name, values: l.values,
      refunds: l.refunds || new Array(12).fill(null),
      placeholder: !!l.placeholder, ownName, ownCatId: match ? match.id : null,
      target: null, mode: null });
  }));
  return out;
}

/** What the import would create: groups and categories, by name, in file order.
    A group is needed only by a line that keeps its own category and doesn't
    already sit in a group. */
function gridCreations(lines, cats, groups) {
  const newGroups = [], newCats = [], adopt = [];
  const seenG = new Set(), seenC = new Set(), seenA = new Set();
  const hasGroup = (name) => groups.some((g) => catKey(g.name) === catKey(name));
  for (const l of lines) {
    if (l.target) continue;
    const existing = l.ownCatId ? cats.find((c) => c.id === l.ownCatId) : null;
    if (existing && existing.groupId && groups.some((g) => g.id === existing.groupId)) continue;
    if (l.group && !hasGroup(l.group) && !seenG.has(catKey(l.group))) {
      seenG.add(catKey(l.group)); newGroups.push(l.group);
    }
    if (existing) {
      if (l.group && !seenA.has(existing.id)) { seenA.add(existing.id); adopt.push({ id: existing.id, group: l.group }); }
    } else if (!seenC.has(catKey(l.ownName))) {
      seenC.add(catKey(l.ownName)); newCats.push({ name: l.ownName, group: l.group, line: l.name });
    }
  }
  return { newGroups, newCats, adopt };
}

const GRID_PREFIX = 'grid:';
/** "grid:2025-03:expense:casa/affitto" → { y, m (0-based), type } */
function gridIdParts(externalId) {
  const mt = /^grid:(\d{4})-(\d{2}):(expense|income):/.exec(String(externalId || ''));
  return mt ? { y: Number(mt[1]), m: Number(mt[2]) - 1, type: mt[3] } : null;
}

/**
 * The transactions a plan makes, one per filled cell of an included month.
 *   opts: { year, accountId, mode ('monthly' | 'payment'), day, skip: Set('type:m'),
 *           catFor(line) → categoryId }
 */
function gridTransactions(lines, opts) {
  const out = [];
  const pad = (n) => String(n).padStart(2, '0');
  for (const l of lines) {
    const mode = l.mode || opts.mode;
    const dateOf = (m) => {
      const D = new Date(opts.year, m + 1, 0).getDate();
      const day = mode === 'payment' ? Math.min(Math.max(1, opts.day || 1), D) : 1;
      return opts.year + '-' + pad(m + 1) + '-' + pad(day);
    };
    const extOf = (m) => GRID_PREFIX + opts.year + '-' + pad(m + 1) + ':' + l.key;
    const row = (type, v, m) => {
      const t = {
        id: null, type, amount: Math.round(v * 100) / 100, date: dateOf(m),
        accountId: opts.accountId, categoryId: opts.catFor(l), note: l.name, externalId: extOf(m)
      };
      if (mode !== 'payment') t.monthly = true;
      return t;
    };
    l.values.forEach((v, m) => {
      if (v == null || v <= 0 || opts.skip.has(l.type + ':' + m)) return;
      out.push(row(l.type, v, m));
    });
    /* A minus cell on a spending line is money back, which the sheet's SUM takes off.
       Here it is a refund of the line's latest earlier spending: `refundOfExt` names
       that month's row, and gridLinkRefunds() turns it into the refundOf link. Like
       any linked refund it then counts in the month it refunds, on the same line.
       With no earlier spending on the line it stays plain income. A minus cell on an
       income line has nothing to undo and is left out. */
    if (l.type !== 'expense') continue;
    (l.refunds || []).forEach((v, m) => {
      if (!v || opts.skip.has('expense:' + m)) return;
      const t = row('income', v, m);
      for (let k = m - 1; k >= 0; k--) {
        if (l.values[k] > 0 && !opts.skip.has('expense:' + k)) { t.refundOfExt = extOf(k); break; }
      }
      out.push(t);
    });
  }
  return out;
}

/** Minus cells in the lines being imported: [refunds on spending lines, cells left
    out on income lines]. */
function gridMinusCells(lines) {
  let refunds = 0, skipped = 0;
  for (const l of lines) {
    const n = (l.refunds || []).filter((v) => v).length;
    if (l.type === 'expense') refunds += n; else skipped += n;
  }
  return [refunds, skipped];
}

/** What a line comes to over the year, as the sheet adds it: money back comes off
    a spending line. */
function gridLineTotal(l, type) {
  const sum = (a) => (a || []).reduce((s, v) => s + (v || 0), 0);
  return sum(l.values) - ((type || l.type) === 'expense' ? sum(l.refunds) : 0);
}

/** Turns each row's `refundOfExt` (the externalId of the month it refunds) into
    `refundOf`, that row's id: one already stored, or one being added now, which
    gets its id here so the link exists before anything is saved. A row the file
    no longer links loses its link. Returns `rows`. */
function gridLinkRefunds(rows, existing) {
  rows.forEach((t) => { if (!t.id) t.id = U.uid(); });
  const byExt = new Map();
  for (const t of existing) if (t.externalId && t.type === 'expense') byExt.set(t.externalId, t.id);
  for (const t of rows) {
    if (!t.externalId) continue;
    if (t.type === 'expense') byExt.set(t.externalId, t.id);
    else if (byExt.get(t.externalId) === t.id) byExt.delete(t.externalId);   // a month that turned into money back
  }
  for (const t of rows) {
    const id = t.refundOfExt ? byExt.get(t.refundOfExt) : null;
    if (id && t.type === 'income') t.refundOf = id; else delete t.refundOf;
    delete t.refundOfExt;
  }
  return rows;
}

/**
 * New rows against what earlier imports of the same year left.
 *   { add: [tx], update: [tx], same: n, remove: [id], out: [tx] }
 * An existing grid row keeps its id; its amount, date and whether it's a month
 * total follow the file unless you edited them yourself (`userEdited`), and its
 * category follows the mapping you just confirmed, unless you changed that row's own.
 * `out` are rows you deleted in the app (opts.gone): they stay out. Removal only touches grid rows
 * of this year, of an imported type, in a month being imported.
 */
function gridDiff(fresh, existing, opts) {
  const byExt = new Map(), extById = new Map();
  for (const t of existing) if (t.externalId && t.externalId.startsWith(GRID_PREFIX)) {
    byExt.set(t.externalId, t); extById.set(t.id, t.externalId);
  }
  const add = [], update = [], out = [];
  let same = 0;
  const seen = new Set();
  for (const t of fresh) {
    seen.add(t.externalId);
    const old = byExt.get(t.externalId);
    if (!old) {
      if (opts.gone && opts.gone[t.externalId]) out.push(t); else add.push(t);
      continue;
    }
    const mine = old.userFields || [];       // the category or account you chose in the app
    const next = { ...old,
      categoryId: mine.includes('categoryId') ? old.categoryId : t.categoryId,
      accountId: mine.includes('accountId') ? old.accountId : t.accountId };
    if (!old.userEdited) {
      next.amount = t.amount; next.date = t.date; next.type = t.type;
      if (t.monthly) next.monthly = true; else delete next.monthly;
    }
    // A refund's link follows the file too (gridLinkRefunds makes it an id)
    const oldLink = old.refundOf ? extById.get(old.refundOf) || null : null;
    const newLink = next.type === 'income' ? t.refundOfExt || null : null;
    if (newLink) next.refundOfExt = newLink; else delete next.refundOfExt;
    const changed = ['amount', 'date', 'type', 'categoryId', 'accountId', 'monthly']
      .some((k) => next[k] !== old[k]) || oldLink !== newLink;
    if (changed) update.push(next); else same++;
  }
  const remove = [];
  for (const [ext, t] of byExt) {
    if (seen.has(ext)) continue;
    const p = gridIdParts(ext);
    if (!p || p.y !== opts.year || !opts.types.includes(p.type) || opts.skip.has(p.type + ':' + p.m)) continue;
    remove.push(t.id);
  }
  return { add, update, same, remove, out };
}

/** Months of `year` that already hold `type` transactions that didn't come from a
    yearly sheet: [{ m, count, total }]. Importing a total there would count twice. */
function gridBusyMonths(txs, year, type) {
  const out = new Map();
  for (const t of txs) {
    if (t.type !== type || t.date.slice(0, 4) !== String(year)) continue;
    if (t.externalId && String(t.externalId).startsWith(GRID_PREFIX)) continue;
    const m = Number(t.date.slice(5, 7)) - 1;
    if (!out.has(m)) out.set(m, { m, count: 0, total: 0 });
    const o = out.get(m); o.count++; o.total += t.amount;
  }
  return [...out.values()].sort((a, b) => a.m - b.m);
}

/** A spreadsheet file rather than text: .xlsx is a zip, an old .xls an OLE file.
    Either reads as noise if decoded as text. */
function isExcelFile(bytes, filename) {
  const b = bytes ? new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength)) : [];
  const zip = b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
  const ole = b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0;
  return zip || ole || /\.(xlsx|xlsm|xls|ods|numbers)$/i.test(String(filename || ''));
}

/** Read a workbook (js/xlsx.js). Resolves to its sheets, or null after saying why
    it couldn't: an old .xls, a Numbers or LibreOffice file, or an iPhone too old to
    unzip (DecompressionStream arrived in iOS 16.4). */
async function readWorkbook(bytes, filename) {
  try {
    return (await XLSX.read(bytes)).sheets;
  } catch (e) {
    toast(e.code === 'no-inflate'
      ? tr('This iPhone can\'t open Excel files (it needs iOS 16.4). Save the sheets as CSV instead')
      : /\.xlsx?m?$/i.test(filename || '') || e.code === 'not-xlsx'
        ? tr('That file can\'t be read. Save it as .xlsx (Excel 2007 or later) or as CSV')
        : tr('Only .xlsx and CSV can be read. Save it in one of those'));
    return null;
  }
}

/* ======================= The wizard ======================= */

/** Import a file routes here when the file is a yearly sheet (see routeImportFile). */
function openGridWizard(grid, filename) {
  if (grid.summary) {
    return toast(tr('That looks like a summary sheet. Import the expenses and income sheets instead'));
  }
  const sections = grid.sections.filter((s) => s.lines.length);
  if (!sections.length) return toast(tr('The sheet has months but no amounts'));
  const accts = DB.state.accounts;
  const st = {
    year: grid.year || new Date().getFullYear() - 1,
    sections: sections.map((s) => ({ src: s, include: true, type: s.type })),
    accountId: (accts.find((a) => a.type === 'checking') || accts[0]).id,
    mode: 'monthly', day: 1,
    force: new Set(),                 // 'type:m' months with data, imported anyway
    startBal: grid.startingBalance != null
  };
  const types = () => [...new Set(st.sections.filter((s) => s.include).map((s) => s.type))];
  const skipSet = () => {
    const skip = new Set();
    for (const type of types()) {
      for (const b of gridBusyMonths(ledger(), st.year, type)) {
        if (!st.force.has(type + ':' + b.m)) skip.add(type + ':' + b.m);
      }
    }
    return skip;
  };

  openSheet(tr('Import a yearly sheet'), (body, api) => {
    const draw = () => {
      body.innerHTML = '';
      const nLines = st.sections.reduce((s, x) => s + (x.include ? x.src.lines.length : 0), 0);
      const emptyLines = sections.reduce((s, x) => s + x.emptyLines, 0);
      const [backs, minusOut] = gridMinusCells(st.sections.filter((x) => x.include)
        .flatMap((x) => x.src.lines.map((l) => ({ type: x.type, refunds: l.refunds }))));
      body.append(el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:12px', text:
        [filename,
          trn(nLines, '{n} line with amounts', '{n} lines with amounts'),
          emptyLines ? trn(emptyLines, '{n} empty line left out', '{n} empty lines left out') : '',
          backs ? trn(backs, '{n} minus cell imported as money back', '{n} minus cells imported as money back') : '',
          minusOut ? trn(minusOut, '{n} minus cell on income left out', '{n} minus cells on income left out') : '',
          // A workbook's other sheets, and why they're not imported
          ...(grid.skipped || []).map((s) => (s.why === 'summary'
            ? tr('{sheet}: a summary of the others, left out', { sheet: s.name })
            : tr('{sheet}: no months, left out', { sheet: s.name })))
        ].filter(Boolean).join(' · ') }));

      // Year: always confirmed, since templates often carry a placeholder year
      const yearIn = el('input', { type: 'number', inputmode: 'numeric', value: String(st.year),
        min: '1990', max: '2100', class: 'grid-year' });
      yearIn.addEventListener('change', () => {
        const y = Number(yearIn.value);
        if (y >= 1990 && y <= 2100) { st.year = y; st.force.clear(); draw(); }
      });
      const stepY = (d) => { st.year += d; st.force.clear(); draw(); };
      body.append(el('div', { class: 'field' }, [
        el('label', { text: tr('Year') }),
        el('div', { class: 'year-step' }, [
          el('button', { class: 'btn small ghost', text: '‹', 'aria-label': tr('Previous year'), onclick: () => stepY(-1) }),
          yearIn,
          el('button', { class: 'btn small ghost', text: '›', 'aria-label': tr('Next year'), onclick: () => stepY(1) })
        ]),
        el('div', { class: 'muted', style: 'font-size:0.8rem;margin-top:4px', text: !grid.yearFrom
          ? tr('The file doesn\'t say which year. Pick the one these amounts belong to.')
          : grid.yearFrom === 'file name'
            ? tr('From the file name. Check it: the file only says which months.')
            : tr('From the headers. Check it: the file only says which months.') })
      ]));

      // Sections: what each one holds
      st.sections.forEach((s) => {
        const total = s.src.lines.reduce((a, l) => a + gridLineTotal(l, s.type), 0);
        const seg = el('div', { class: 'seg', style: 'margin-top:8px' });
        [['expense', tr('Expenses')], ['income', tr('Income')]].forEach(([t, label]) => seg.append(el('button', {
          class: s.type === t ? 'active' : '', text: label,
          onclick: () => { s.type = t; st.force.clear(); draw(); }
        })));
        const inc = el('input', { type: 'checkbox' });
        inc.checked = s.include;
        inc.addEventListener('change', () => { s.include = inc.checked; draw(); });
        body.append(el('div', { class: 'card' }, [
          el('label', { class: 'switch-row' }, [
            el('div', { class: 's-main' }, [
              el('div', { text: s.src.title || tr('Sheet') }),
              el('div', { class: 's-sub', text: trn(s.src.lines.length, '{n} line', '{n} lines') + ' · ' + fmtEUR(total) +
                (s.src.typeFrom ? '' : ' · ' + tr('type not stated in the file')) })
            ]),
            st.sections.length > 1 ? inc : null
          ]),
          s.include ? seg : null
        ]));
      });

      // Where the money lands
      const acctSel = el('select', {}, accts.map((a) =>
        el('option', { value: a.id, text: acctIcon(a.type) + ' ' + a.name })));
      acctSel.value = st.accountId;
      acctSel.addEventListener('change', () => { st.accountId = acctSel.value; draw(); });
      body.append(el('div', { class: 'field' }, [el('label', { text: tr('Account') }), acctSel]));

      // What one cell is
      const modeSeg = el('div', { class: 'seg' });
      [['monthly', tr('A month\'s total')], ['payment', tr('One payment|cell')]].forEach(([m, label]) =>
        modeSeg.append(el('button', { class: st.mode === m ? 'active' : '', text: label,
          onclick: () => { st.mode = m; draw(); } })));
      const dayIn = el('input', { type: 'number', inputmode: 'numeric', min: '1', max: '31',
        value: String(st.day), class: 'grid-day' });
      dayIn.addEventListener('change', () => { st.day = Math.min(31, Math.max(1, Number(dayIn.value) || 1)); });
      body.append(el('div', { class: 'field' }, [
        el('label', { text: tr('Each amount is') }), modeSeg,
        el('div', { class: 'muted', style: 'font-size:0.8rem;margin-top:6px;line-height:1.45', text: st.mode === 'monthly'
          ? tr('The sum of many payments. It counts in every monthly total and is left out of ' +
            'anything that works by day, like the calendar or the weekday rhythm.')
          : tr('A single payment, like rent. It appears on that day like any other transaction.') }),
        st.mode === 'payment' ? el('label', { class: 'switch-row', style: 'margin-top:6px' }, [
          el('span', { class: 's-main', text: tr('Day of the month') }), dayIn]) : null
      ]));

      // Months that already have detailed transactions
      const busy = [];
      for (const type of types()) {
        gridBusyMonths(ledger(), st.year, type).forEach((b) => busy.push(Object.assign({ type }, b)));
      }
      if (busy.length) {
        const card = el('div', { class: 'card' }, [
          el('div', { class: 'card-head' }, [el('h2', { text: tr('Months you already track') })]),
          el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:8px', text:
            tr('These months already hold transactions. Importing their totals too would count ' +
            'the same money twice, so they\'re skipped. Tick one to import it anyway.') })
        ]);
        busy.forEach((b) => {
          const cb = el('input', { type: 'checkbox' });
          cb.checked = st.force.has(b.type + ':' + b.m);
          cb.addEventListener('change', () => {
            if (cb.checked) st.force.add(b.type + ':' + b.m); else st.force.delete(b.type + ':' + b.m);
          });
          card.append(el('label', { class: 'switch-row' }, [
            el('div', { class: 's-main' }, [
              el('div', { text: U.monthLabel(st.year, b.m) + (types().length > 1
                ? ' · ' + (b.type === 'income' ? tr('income') : tr('expenses')) : '') }),
              el('div', { class: 's-sub', text: trn(b.count, '{n} transaction', '{n} transactions') +
                ' · ' + fmtEUR(b.total) })
            ]), cb
          ]));
        });
        body.append(card);
      }

      // "Saldo iniziale" found in the file: only meaningful if nothing predates the year
      const acct = DB.account(st.accountId);
      const earlier = DB.state.transactions.some((t) => t.date < st.year + '-01-01' &&
        (t.accountId === st.accountId || t.toAccountId === st.accountId));
      if (grid.startingBalance != null && acct && !earlier) {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = st.startBal;
        cb.addEventListener('change', () => { st.startBal = cb.checked; });
        body.append(el('label', { class: 'switch-row card' }, [
          el('div', { class: 's-main' }, [
            el('div', { text: tr('Set {account}\'s starting balance to {amount}',
              { account: acct.name, amount: fmtEUR(grid.startingBalance) }) }),
            el('div', { class: 's-sub', text: tr('The file\'s starting balance. Now {amount}.',
              { amount: fmtEUR(acct.startingBalance || 0) }) })
          ]), cb
        ]));
      }
      st.canStartBal = grid.startingBalance != null && acct && !earlier;

      api.setFooter(nLines ? el('button', { class: 'btn block primary', text: tr('Next: categories'),
        onclick: () => openGridMapping(st, grid, skipSet(), () => api.close()) }) : null);
    };
    draw();
  }, { tall: true });
}

/** Step two: which category each line goes to, then the import itself. */
function openGridMapping(st, grid, skip, closeWizard) {
  const chosen = st.sections.filter((s) => s.include);
  const lines = planGridLines(chosen.map((s) => ({ type: s.type, lines: s.src.lines })), DB.state.categories);
  const open = new Set();

  openSheet(tr('Categories'), (body, api) => {
    const head = el('div', { class: 'import-summary card' });
    const list = el('div');
    body.append(head, el('p', { class: 'muted', style: 'line-height:1.5;margin:4px 0 12px', text:
      tr('Each line becomes a category in its group, so the year reads like your sheet. Tap a ' +
      'line to send it to a category you already have instead; its name is kept as the note.') }), list);

    const catLabel = (l) => {
      if (l.target) { const c = DB.category(l.target); return c ? c.icon + ' ' + c.name : '?'; }
      const c = l.ownCatId ? DB.category(l.ownCatId) : null;
      return c ? c.icon + ' ' + c.name : '＋ ' + l.ownName;
    };

    // Rows you deleted after an earlier import stay out, until you ask for them
    let withDeleted = false;
    const gone = () => (withDeleted ? null : DB.state.meta.deletedImports);

    const result = () => {
      const made = gridCreations(lines, DB.state.categories, categoryGroups());
      const fresh = gridTransactions(lines, { year: st.year, accountId: st.accountId, mode: st.mode,
        day: st.day, skip, catFor: (l) => l.target || l.ownCatId || 'new:' + catKey(l.ownName) });
      const diff = gridDiff(fresh, DB.state.transactions,
        { year: st.year, types: [...new Set(chosen.map((s) => s.type))], skip, gone: gone() });
      return { made, fresh, diff };
    };

    const drawHead = () => {
      const { made, diff } = result();
      const parts = [];
      if (made.newGroups.length) parts.push(trn(made.newGroups.length, '{n} group', '{n} groups'));
      if (made.newCats.length) parts.push(trn(made.newCats.length, '{n} category', '{n} categories'));
      const skipped = skip.size;
      head.innerHTML = '';
      // Through el(), which drops a null child: the DOM's own append() would print "null"
      head.append(el('div', {}, [
        el('div', { html: '<span class="ok">' + tr('{n} to add', { n: diff.add.length }) + '</span>' +
          (diff.update.length ? ' · ' + tr('{n} to update', { n: diff.update.length }) : '') +
          (diff.remove.length ? ' · ' + tr('{n} to remove (now empty)', { n: diff.remove.length }) : '') +
          (diff.same ? ' · ' + tr('{n} unchanged', { n: diff.same }) : '') }),
        el('div', { class: 'dup', text: parts.length ? tr('Creates {what}', { what: parts.join(tr(' and ')) })
          : tr('Uses only categories you have') }),
        skipped ? el('div', { class: 'dup', text: trn(skipped, '{n} month skipped: already tracked',
          '{n} months skipped: already tracked') }) : null,
        diff.out.length ? el('div', { class: 'dup' }, [
          el('span', { text: tr('{n} you had deleted left out', { n: diff.out.length }) + ' ' }),
          el('button', { class: 'btn small ghost', text: tr('Include'),
            onclick: () => { withDeleted = true; drawHead(); } })
        ]) : null
      ]));
      api.setFooter(el('button', { class: 'btn block primary',
        text: diff.add.length || diff.update.length || diff.remove.length ? tr('Import') : tr('Nothing to change'),
        onclick: () => commit() }));
    };

    const lineRow = (l) => {
      const total = gridLineTotal(l);
      const mode = l.mode || st.mode;
      const row = el('div', { class: 'grid-line' }, [
        el('button', { class: 'grid-line-main', onclick: () => openCategoryPickSheet(l.target || l.ownCatId, (c) => {
          l.target = c.id === l.ownCatId ? null : c.id; drawList(); drawHead();
        }) }, [
          el('span', { class: 'grid-line-name', text: l.name + (l.placeholder ? ' ⚠︎' : '') }),
          el('span', { class: 'grid-line-cat', text: '→ ' + catLabel(l) + ' · ' + fmtEUR(total) })
        ]),
        el('button', { class: 'chip small' + (l.mode ? ' active' : ''),
          text: mode === 'payment' ? tr('Payment') : tr('Total'),
          'aria-label': tr('Switch between a month\'s total and one payment'),
          onclick: () => {
            const next = mode === 'payment' ? 'monthly' : 'payment';
            l.mode = next === st.mode ? null : next; drawList(); drawHead();
          } }),
        l.target ? el('button', { class: 'btn small ghost', text: '↺', 'aria-label': tr('Back to its own category'),
          onclick: () => { l.target = null; drawList(); drawHead(); } }) : null
      ]);
      return row;
    };

    const drawList = () => {
      list.innerHTML = '';
      chosen.forEach((s, sec) => {
        const ofType = lines.filter((l) => l.sec === sec);
        if (chosen.length > 1) list.append(el('div', { class: 'year-label', text: (s.src.title || tr('Sheet')) }));
        const byGroup = new Map();
        ofType.forEach((l) => {
          const g = l.group || '';
          if (!byGroup.has(g)) byGroup.set(g, []);
          byGroup.get(g).push(l);
        });
        for (const [g, ls] of byGroup) {
          const id = sec + ':' + g;
          const isOpen = open.has(id) || !g;
          const total = ls.reduce((a, l) => a + gridLineTotal(l), 0);
          const known = g && categoryGroups().some((x) => catKey(x.name) === catKey(g));
          const card = el('div', { class: 'card grid-group' });
          if (g) {
            const allTo = ls.every((l) => l.target && l.target === ls[0].target) ? DB.category(ls[0].target) : null;
            card.append(el('div', { class: 'grid-group-head' }, [
              el('button', { class: 'grid-group-main', onclick: () => {
                if (open.has(id)) open.delete(id); else open.add(id); drawList();
              } }, [
                el('span', { class: 'grid-group-name', text: (isOpen ? '⌄ ' : '› ') + g }),
                el('span', { class: 'grid-line-cat', text: (allTo ? tr('all → {category}', { category: allTo.icon + ' ' + allTo.name })
                  : trn(ls.length, '{n} line', '{n} lines') + ' · ' + (known ? tr('your group') : tr('new group'))) +
                  ' · ' + fmtEUR(total) })
              ]),
              el('button', { class: 'btn small ghost', text: allTo ? tr('Split') : tr('Combine'),
                onclick: () => {
                  if (allTo) { ls.forEach((l) => { l.target = null; }); drawList(); drawHead(); return; }
                  openCategoryPickSheet(null, (c) => { ls.forEach((l) => { l.target = c.id; }); drawList(); drawHead(); });
                } })
            ]));
          }
          if (isOpen) ls.forEach((l) => card.append(lineRow(l)));
          list.append(card);
        }
      });
    };

    let busy = false;
    async function commit() {
      if (busy) return;
      busy = true;
      try {
        const { made } = result();
        // Groups first, then categories in them, then the rows that point at those
        let groups = categoryGroups();
        const groupId = (name) => (groups.find((g) => catKey(g.name) === catKey(name)) || {}).id;
        if (made.newGroups.length) {
          const add = made.newGroups.map((name, i) => ({ id: U.uid(), name, icon: catEmojiFor(name),
            color: U.PALETTE_ORDER[(groups.length + i) % U.PALETTE_ORDER.length] }));
          groups = [...groups, ...add];
          await DB.setMeta('categoryGroups', groups);
        }
        const catObjs = made.newCats.map((c, i) => {
          const icon = catEmojiFor(c.line) !== '📦' ? catEmojiFor(c.line) : catEmojiFor(c.group || c.line);
          const o = { id: null, name: c.name, icon,
            color: U.PALETTE_ORDER[(DB.state.categories.length + i) % U.PALETTE_ORDER.length] };
          if (c.group) o.groupId = groupId(c.group);
          return o;
        });
        const adopt = made.adopt.map((a) => ({ ...DB.category(a.id), groupId: groupId(a.group) }));
        if (catObjs.length || adopt.length) await DB.bulkPut('categories', [...catObjs, ...adopt]);
        // From here on they're yours: if a later step fails, trying again must find them
        const newId = new Map(catObjs.map((c) => [catKey(c.name), c.id]));
        lines.forEach((l) => { if (!l.ownCatId) l.ownCatId = newId.get(catKey(l.ownName)) || null; });

        const fresh = gridTransactions(lines, { year: st.year, accountId: st.accountId, mode: st.mode,
          day: st.day, skip, catFor: (l) => l.target || l.ownCatId });
        const diff = gridDiff(fresh, DB.state.transactions,
          { year: st.year, types: [...new Set(chosen.map((s) => s.type))], skip, gone: gone() });
        const put = gridLinkRefunds([...diff.add, ...diff.update], DB.state.transactions);
        if (withDeleted) await forgetDeleted(diff.add.map((t) => t.externalId));
        if (put.length) await DB.bulkPut('transactions', put);
        if (diff.remove.length) await DB.bulkDel('transactions', diff.remove);
        if (st.startBal && st.canStartBal) {
          await DB.put('accounts', { ...DB.account(st.accountId), startingBalance: grid.startingBalance });
        }
        await bumpChanges(put.length + diff.remove.length || 1);
        await DB.setNote('everImported', true);
        api.close(); closeWizard();
        toast(st.year + ': ' + [
          tr('{n} added', { n: diff.add.length }),
          diff.update.length ? tr('{n} updated', { n: diff.update.length }) : '',
          diff.remove.length ? tr('{n} removed', { n: diff.remove.length }) : ''
        ].filter(Boolean).join(', '));
        // Land on the year table, where the result can be checked against the sheet,
        // and point the period at that year's December so Overview and Calendar show
        // the imported months instead of an empty current month
        ui.stats.view = 'trends'; ui.stats.yearY = st.year;
        ui.stats.range = 'month'; ui.stats.y = st.year; ui.stats.m0 = 11; ui.stats.donutSel = null;
        show('stats');
      } finally { busy = false; }
    }

    drawList(); drawHead();
  }, { tall: true });
}
