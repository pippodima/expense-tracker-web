/* CSV / JSON import wizard: categories from the file, column mapping, and the preview. */
'use strict';

/* ======================= CSV import wizard ======================= */

/* ---- Categories carried by the file itself ----
   An export from another money app usually already has a category column, and it
   is better evidence than our keyword rules: it is what the user actually filed
   the transaction under. Names that match a category here are reused; the rest can
   be created, so importing a year of history doesn't land wholesale in "Other". */

/** Comparison form for a category name: case, accents and spacing don't count. */
function catKey(s) {
  return String(s == null ? '' : s).trim().toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
}

/** A plausible icon for a category we've never seen, in Italian or English.
    Only a guess — the user can change it in Settings like any other category. */
function catEmojiFor(name) {
  const TABLE = [
    [/spesa|spese|grocer|supermerc|alimentar/, '🛒'],
    [/ristorant|restaurant|pizz|trattoria|sushi|mensa/, '🍽️'],
    [/^bar$|caffe|caff\b|coffee|colazione/, '☕'],
    [/intrattenim|entertain|svago|cinema|concert|musica|music/, '🎬'],
    [/giochi|gioco|gaming|videogame|game/, '🎮'],
    [/benzina|carburant|fuel|rifornim/, '⛽'],
    [/auto|macchina|\bcar\b|parcheg|parking/, '🚗'],
    [/trasport|transport|viaggi|treno|train|taxi|\bbus\b|metro/, '🚌'],
    [/shopping|abbigliam|vestit|clothes|clothing/, '🛍️'],
    [/bollett|utenz|utilit|bills?|luce|energia|gas\b/, '💡'],
    [/casa|affitto|rent|home|house|mutuo/, '🏠'],
    [/telefon|phone|mobile|internet|wifi/, '📱'],
    [/salute|sanita|health|farmac|medic|dottore|dentist/, '💊'],
    [/sport|palestra|\bgym\b|fitness|benessere/, '❤️'],
    [/libri|book|scuola|school|corso|course/, '📚'],
    [/volo|flight|aereo|airline/, '✈️'],
    [/vacanz|holiday|vacation|hotel/, '🏖️'],
    [/regal|gift/, '🎁'],
    [/stipendio|salary|salari|paycheck|entrate|income/, '💰'],
    [/lavoro|work|business|freelance/, '💼'],
    [/investim|invest|risparmi|saving/, '📈'],
    [/animal|\bpet\b|cane|gatto/, '🐾'],
    [/bambin|bimb|child|baby|figli/, '👶'],
    [/universit|studi|educaz|educat/, '🎓'],
    [/ripar|repair|manutenz|maintenance/, '🔧']
  ];
  const n = catKey(name);
  for (const [re, icon] of TABLE) if (re.test(n)) return icon;
  return '📦';
}

/** Match a file's category names against the app's own.
    Returns { existing: Map(key → categoryId), fresh: [{ key, name, icon, color, count }] },
    `fresh` in first-seen order, each with a colour that continues the palette rather
    than repeating one. */
function planImportCategories(rawNames, cats) {
  const existing = new Map();
  for (const c of cats) {
    const k = catKey(c.name);
    if (k && !existing.has(k)) existing.set(k, c.id);
  }
  // The app's own two match in either language: "Other" in the file is your "Altro"
  for (const c of cats) {
    for (const k of BUILTIN_NAMES[c.role] || []) if (!existing.has(k)) existing.set(k, c.id);
  }
  const fresh = new Map();
  for (const raw of rawNames) {
    const k = catKey(raw);
    if (!k || existing.has(k)) continue;
    if (fresh.has(k)) { fresh.get(k).count++; continue; }
    fresh.set(k, {
      key: k, name: String(raw).trim(), icon: catEmojiFor(raw), count: 1,
      color: U.PALETTE_ORDER[(cats.length + fresh.size) % U.PALETTE_ORDER.length]
    });
  }
  return { existing, fresh: [...fresh.values()] };
}

/** Import any bank CSV or another app's JSON export: the shape is worked out
    from the header names *and* the values, then shown for confirmation. */
/* ---- One way in for every file ----
   The app already recognises what a file is by its contents, so there's one
   "Import a file" button instead of five. Each kind goes to the importer it always
   had: a Wallet notification log, a bank-sync statement, an app backup, a yearly
   budget sheet (Excel or CSV), or any other bank or app export (Excel, CSV or JSON),
   which opens the column mapper. */
// Named rather than quoted inside importKind: the tests find a function's end by
// counting braces, and a quoted one would throw the count off
const OPEN_BRACE = String.fromCharCode(123);
const IMPORT_ACCEPT = '.csv,.json,.txt,.xlsx,text/csv,application/json,text/plain';

function importAnyFile() {
  pickFile(IMPORT_ACCEPT, (text, filename, bytes) => routeImportFile(text, filename, bytes));
}

/** A Wallet notification log: blocks of "Titolo:/Corpo:/Data:" lines (or English). */
const looksLikeWalletLog = (text) =>
  /^\s*(?:titolo|title|corpo|body)\s*:/im.test(text) && /^\s*(?:data|date)\s*:/im.test(text);

/** What kind of file this is, from its contents alone. Pure, so it's tested:
    'excel' | 'backup' | 'bank-sync' | 'json' | 'bad-json' | 'notify' | 'wallet' | 'csv'. */
function importKind(text, filename, bytes) {
  if (isExcelFile(bytes, filename)) return 'excel';
  const trimmed = String(text || '').trim();
  if (trimmed.charAt(0) === OPEN_BRACE || trimmed.charAt(0) === '[') {
    let json;
    try { json = JSON.parse(trimmed); } catch { return 'bad-json'; }
    if (json && (json.app === 'expense-tracker' || json.app === ENC_MAGIC)) return 'backup';
    if (json && json.kind === 'bank-sync') return 'bank-sync';
    return 'json';
  }
  if (Notify.looksLikeLog(trimmed)) return 'notify';
  if (looksLikeWalletLog(trimmed)) return 'wallet';
  return 'csv';
}

/** The paragraphs each import button used to carry, kept for whoever wants them. */
function openImportHelp() {
  openSheet(tr('What can I import?'), (body) => {
    const item = (title, text) => [el('div', { class: 'help-h', text: title }),
      el('p', { class: 'help-p muted', text })];
    body.append(
      ...item(tr('Any bank or app export'), tr('A CSV, Excel or JSON file from almost any bank or ' +
        'money app. The columns are recognised for you; check them once and save the ' +
        'mapping for next time. Rows you already have are skipped.')),
      ...item(tr('Wallet notifications'), tr('The text file your Wallet notifications are saved to. ' +
        'Only new payments are added, so import the same file as often as you like. Each card ' +
        'goes to the account with its name, created the first time a card shows up.')),
      ...item(tr('Phone notifications (MacroDroid)'), tr('The text file MacroDroid writes your ' +
        'payment notifications to, one line each: App ~ ticker ~ text ~ sub text ~ title ~ ' +
        'text lines ~ date. Each app goes to an account; Google Wallet isn\u2019t one, so its ' +
        'payments go to the card that paid. A payment announced twice (Wallet and the bank, ' +
        'PayPal and the card) is added once; if that isn\u2019t certain, Review asks you.')),
      ...item(tr('A yearly budget sheet'), tr('A spreadsheet with your categories down the side and ' +
        'the months across: an Excel workbook, a sheet saved as CSV, or a year exported from ' +
        'Stats. Each amount becomes a month\u2019s total.')),
      ...item(tr('A year\u2019s plan'), tr('A spreadsheet with a row per month (a Mese or Month ' +
        'column) and your planned income and spending across, as a budget planner makes ' +
        'it. It becomes your plan by month; nothing is added to your transactions.')),
      ...item(tr('A statement file'), tr('Your bank statement pasted into a text file and converted ' +
        'with sync/paste_to_sync.py (it runs on this phone in a-Shell; see sync/README.md). ' +
        'Re-imports merge, never duplicate.')),
      ...item(tr('A backup'), tr('A backup exported from this app, plain or encrypted. You choose ' +
        'whether to merge it with what\u2019s here or replace everything.'))
    );
  });
}

async function routeImportFile(text, filename, bytes) {
  const kind = importKind(text, filename, bytes);
  if (kind === 'backup') return handleBackupText(text);
  if (kind === 'wallet') return handleWalletText(text);
  if (kind === 'notify') return handleNotifyText(text);
  if (kind === 'bad-json') return toast(tr('That JSON could not be read'));

  // A year's plan (a row per month) adds no transactions, so it needs no account:
  // it's looked for before anything that does
  let sheets = null, parsed = null;
  if (kind === 'excel') {
    sheets = await readWorkbook(bytes, filename);
    if (!sheets) return;
    const plan = Detect.detectWorkbookPlan(sheets, filename);
    if (plan) {
      const grid = DB.state.accounts.length ? Detect.detectWorkbookGrid(sheets, filename) : null;
      return openPlanImportSheet(plan, filename, grid ? () => openGridWizard(grid, filename) : null);
    }
  } else if (kind === 'csv') {
    parsed = CSV.parse(text);
    const plan = parsed.rows.length ? Detect.detectPlanTable(parsed.rows, filename) : null;
    if (plan) return openPlanImportSheet(plan, filename);
  }

  if (DB.state.accounts.length === 0) return toast(tr('Create an account first'));
  if (kind === 'bank-sync') return handleBankSyncData(JSON.parse(text.trim()));

  let rows = null;
  if (kind === 'excel') {
    // A yearly budget has its own wizard; otherwise the first sheet with data is
    // a list of transactions, read like a CSV
    const grid = Detect.detectWorkbookGrid(sheets, filename);
    if (grid) return openGridWizard(grid, filename);
    const sheet = sheets.find((s) => s.rows.some((r) => r.filter((c) => c !== '').length >= 2));
    if (!sheet) return toast(tr('That workbook has no rows to import'));
    rows = sheet.rows.map((r) => r.map((c) => String(c)))
      .filter((r) => r.some((c) => c.trim() !== ''));
    const hdr = Detect.findHeaderRow(rows);
    if (hdr.headerIndex > 0) rows = rows.slice(hdr.headerIndex);
    else if (!hdr.hasHeader) rows = [rows[0].map((_, i) => tr('Column {n}', { n: i + 1 })), ...rows];
  } else if (kind === 'json') {
    const json = JSON.parse(text.trim());
    const records = Detect.findRecordArray(json);
    if (!records || !records.length) return toast(tr('No transactions found in that JSON'));
    // Flatten objects to rows so the same mapping UI works for JSON and CSV
    const keys = [...records.reduce((set, r) => {
      Object.keys(r || {}).forEach((k) => {
        if (r[k] === null || typeof r[k] !== 'object') set.add(k);
      });
      return set;
    }, new Set())];
    rows = [keys, ...records.map((r) => keys.map((k) => (r && r[k] != null ? String(r[k]) : '')))];
  } else {
    if (!parsed.rows.length) return toast(tr('Could not read that file'));
    // A yearly sheet (categories × months) has its own wizard
    const grid = Detect.detectGrid(parsed.rows, filename);
    if (grid) return openGridWizard(grid, filename);
    rows = parsed.rows;
    // Drop preamble junk above the real header (many banks add account info)
    const hdr = Detect.findHeaderRow(rows);
    if (hdr.headerIndex > 0) rows = rows.slice(hdr.headerIndex);
    else if (!hdr.hasHeader) rows = [rows[0].map((_, i) => tr('Column {n}', { n: i + 1 })), ...rows];
  }

  if (!rows || rows.length < 2 || rows[0].length < 2) {
    return toast(tr('Could not find columns in that file'));
  }
  openMappingSheet(rows, filename);
}

function openMappingSheet(rows, filename) {
  const st = {
    hasHeader: true,
    dateCol: 0, descCol: 1, mode: 'single',
    amountCol: Math.max(rows[0].length - 1, 2), debitCol: 2, creditCol: 3,
    invert: false,
    catCol: null,
    accountId: DB.state.accounts[0].id
  };
  // Detection: header names + what the values actually look like
  const dataRows = rows.slice(1);
  const guess = Detect.detectColumns(rows[0], dataRows);
  if (guess.date) st.dateCol = guess.date.i;
  if (guess.description) st.descCol = guess.description.i;
  if (guess.amount) st.amountCol = guess.amount.i;
  if (guess.category) st.catCol = guess.category.i;
  if (guess.pair) {
    st.mode = 'double';
    st.debitCol = guess.debit.i;
    st.creditCol = guess.credit.i;
  }
  // Unsigned amount + a separate Uscita/Entrata (or Debit/Credit) column?
  if (!guess.pair) {
    const skip = new Set([st.dateCol, st.amountCol, st.descCol]);
    const dir = Detect.detectDirectionColumn(rows[0], dataRows, skip);
    if (dir) {
      st.mode = 'typed';
      st.typeCol = dir.i;
      st.typeMap = {};
      dir.values.forEach((v) => { st.typeMap[v] = Detect.classifyDirection(v) || 'expense'; });
    }
  }
  // Date convention (DD/MM vs MM/DD vs ISO) and decimal convention
  const dateVals = dataRows.map((r) => r[st.dateCol]);
  st.dateFmt = Detect.detectDateFormat(dateVals);
  const amtVals = dataRows.map((r) => r[st.mode === 'double' ? st.debitCol : st.amountCol]);
  st.amtFmt = Detect.detectAmountFormat(amtVals);
  st.detected = guess;

  openSheet(tr('Check the columns'), (body, api) => {
    const colOptions = (selected) => {
      const sel = el('select');
      rows[0].forEach((h, i) => sel.append(el('option', {
        value: String(i),
        text: (st.hasHeader ? h || tr('(column {n})', { n: i + 1 }) : tr('Column {n}', { n: i + 1 }))
      })));
      sel.value = String(selected);
      return sel;
    };

    function draw() {
      body.innerHTML = '';

      // Preset picker
      if (DB.state.presets.length) {
        const pre = el('select', {}, [el('option', { value: '', text: tr('Bank preset…') })]);
        DB.state.presets.forEach((p) => pre.append(el('option', { value: p.id, text: p.name })));
        pre.addEventListener('change', () => {
          const p = DB.state.presets.find((x) => x.id === pre.value);
          if (!p) return;
          const m = p.mapping;
          // Prefer header-name matching; fall back to stored indices
          const byName = (nm, idx) => {
            if (nm != null) {
              const i = rows[0].findIndex((h) => h.trim().toLowerCase() === String(nm).trim().toLowerCase());
              if (i >= 0) return i;
            }
            return Math.min(idx || 0, rows[0].length - 1);
          };
          st.hasHeader = m.hasHeader !== false;
          st.mode = m.mode || 'single';
          if (m.typeCol != null) st.typeCol = m.typeCol;
          if (m.typeMap) st.typeMap = Object.assign({}, m.typeMap);
          st.invert = !!m.invert;
          st.dateCol = byName(m.dateName, m.dateCol);
          st.descCol = byName(m.descName, m.descCol);
          st.amountCol = byName(m.amountName, m.amountCol);
          st.debitCol = byName(m.debitName, m.debitCol);
          st.creditCol = byName(m.creditName, m.creditCol);
          // A preset saved before category columns existed simply has none
          st.catCol = m.catCol == null ? null : byName(m.catName, m.catCol);
          draw();
        });
        body.append(el('div', { class: 'field' }, [pre]));
      }

      const headerToggle = el('input', { type: 'checkbox' });
      headerToggle.checked = st.hasHeader;
      headerToggle.addEventListener('change', () => { st.hasHeader = headerToggle.checked; draw(); });

      const dateSel = colOptions(st.dateCol);
      const descSel = colOptions(st.descCol);
      dateSel.addEventListener('change', () => { st.dateCol = +dateSel.value; });
      descSel.addEventListener('change', () => { st.descCol = +descSel.value; });

      // Optional: a column already holding the category, as other money apps export
      const catSel = colOptions(st.catCol == null ? 0 : st.catCol);
      catSel.prepend(el('option', { value: '', text: tr('None — use my keyword rules') }));
      catSel.value = st.catCol == null ? '' : String(st.catCol);
      catSel.addEventListener('change', () => {
        st.catCol = catSel.value === '' ? null : +catSel.value;
      });

      const modeSeg = el('div', { class: 'seg seg-4' });
      const bSingle = el('button', { text: tr('Signed amount'), class: st.mode === 'single' ? 'active' : '' });
      const bDouble = el('button', { text: tr('Debit + credit'), class: st.mode === 'double' ? 'active' : '' });
      const bTyped = el('button', { text: tr('Amount + type'), class: st.mode === 'typed' ? 'active' : '' });
      bSingle.addEventListener('click', () => { st.mode = 'single'; draw(); });
      bDouble.addEventListener('click', () => { st.mode = 'double'; draw(); });
      bTyped.addEventListener('click', () => {
        st.mode = 'typed';
        if (st.typeCol == null) {
          const skip = new Set([st.dateCol, st.amountCol, st.descCol]);
          const dir = Detect.detectDirectionColumn(rows[0], rows.slice(1), skip);
          st.typeCol = dir ? dir.i : rows[0].findIndex((_, i) => !skip.has(i));
        }
        if (!st.typeMap) st.typeMap = {};
        draw();
      });
      modeSeg.append(bSingle, bDouble, bTyped);

      const acctSel = el('select', {}, DB.state.accounts.map((a) =>
        el('option', { value: a.id, text: acctIcon(a.type) + ' ' + a.name })));
      acctSel.value = st.accountId;
      acctSel.addEventListener('change', () => { st.accountId = acctSel.value; });

      const amountFields = el('div');
      if (st.mode === 'single') {
        const amtSel = colOptions(st.amountCol);
        amtSel.addEventListener('change', () => { st.amountCol = +amtSel.value; });
        const inv = el('input', { type: 'checkbox' });
        inv.checked = st.invert;
        inv.addEventListener('change', () => { st.invert = inv.checked; });
        amountFields.append(
          el('div', { class: 'field' }, [el('label', { text: tr('Amount column (negative = expense)') }), amtSel]),
          el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:14px' },
            [inv, el('span', { text: tr('Invert sign (positive numbers are expenses)') })])
        );
      } else if (st.mode === 'typed') {
        const amtSel = colOptions(st.amountCol);
        amtSel.addEventListener('change', () => { st.amountCol = +amtSel.value; draw(); });
        const typeSel = colOptions(st.typeCol);
        typeSel.addEventListener('change', () => {
          st.typeCol = +typeSel.value; st.typeMap = {}; draw();
        });
        amountFields.append(
          el('div', { class: 'field' }, [
            el('label', { text: tr('Amount column (always positive)') }), amtSel]),
          el('div', { class: 'field' }, [
            el('label', { text: tr('Expense / income column') }), typeSel])
        );
        // Map each distinct label to a direction — works for any wording
        const labels = [...new Set(rows.slice(1)
          .map((r) => Detect.directionLabel(r[st.typeCol]))
          .filter((v) => v))].slice(0, 8);
        if (!st.typeMap) st.typeMap = {};
        labels.forEach((v) => {
          if (!st.typeMap[v]) st.typeMap[v] = Detect.classifyDirection(v) || 'expense';
        });
        const mapWrap = el('div', { class: 'field' }, [
          el('label', { text: tr('What each label means') })]);
        labels.forEach((v) => {
          const seg2 = el('div', { class: 'seg', style: 'flex:0 0 auto' });
          const be = el('button', { text: tr('Expense') });
          const bi = el('button', { text: tr('Income|one') });
          const sync = () => {
            be.className = st.typeMap[v] === 'expense' ? 'active exp' : '';
            bi.className = st.typeMap[v] === 'income' ? 'active inc' : '';
          };
          be.addEventListener('click', () => { st.typeMap[v] = 'expense'; sync(); });
          bi.addEventListener('click', () => { st.typeMap[v] = 'income'; sync(); });
          sync(); seg2.append(be, bi);
          mapWrap.append(el('div', { class: 'typemap-row' }, [
            el('span', { class: 'typemap-label', text: v || tr('(empty)') }), seg2
          ]));
        });
        amountFields.append(mapWrap);
      } else {
        const debSel = colOptions(st.debitCol);
        const creSel = colOptions(st.creditCol);
        debSel.addEventListener('change', () => { st.debitCol = +debSel.value; });
        creSel.addEventListener('change', () => { st.creditCol = +creSel.value; });
        amountFields.append(
          el('div', { class: 'field-row' }, [
            el('div', { class: 'field' }, [el('label', { text: tr('Debit (expenses)') }), debSel]),
            el('div', { class: 'field' }, [el('label', { text: tr('Credit (income)') }), creSel])
          ])
        );
      }

      // First-rows preview
      const prev = el('div', { class: 'csv-preview' });
      const table = el('table');
      const preview = rows.slice(0, 4);
      preview.forEach((r0, ri) => {
        const row = el('tr');
        r0.forEach((cell) => row.append(el(ri === 0 && st.hasHeader ? 'th' : 'td',
          { text: String(cell).slice(0, 26) })));
        table.append(row);
      });
      prev.append(table);

      const presetName = el('input', { type: 'text', placeholder: tr('e.g. Intesa, Fineco (optional)') });

      const dfSel = el('select', {}, [
        el('option', { value: 'dmy', text: tr('Day/Month/Year (31/12/2026)') }),
        el('option', { value: 'mdy', text: tr('Month/Day/Year (12/31/2026)') }),
        el('option', { value: 'iso', text: tr('Year-Month-Day (2026-12-31)') }),
        el('option', { value: 'text', text: tr('With month name (3 luglio 2026)') })
      ]);
      dfSel.value = (st.dateFmt && st.dateFmt.format) || 'dmy';
      dfSel.addEventListener('change', () => {
        st.dateFmt = { format: dfSel.value, ambiguous: false, confidence: 1 };
        draw();
      });
      const fmtRow = el('div', { class: 'field' }, [el('label', { text: tr('Date format') }), dfSel]);
      if (st.dateFmt && st.dateFmt.ambiguous) {
        fmtRow.append(el('div', { class: 'note-suggest', text:
          tr('Every date fits both readings (no day above 12), so check this is right.') }));
      }

      const detectedNote = el('p', { class: 'muted', style: 'margin-bottom:10px', text:
        filename + ' · ' + trn(rows.length - 1, '{n} row', '{n} rows') + ' · ' +
        (st.mode === 'double' ? tr('detected debit/credit columns')
          : st.mode === 'typed' ? tr('detected an amount column plus an expense/income column')
          : tr('detected a single signed amount column')) +
        (st.amtFmt ? tr(', {example} numbers',
          { example: st.amtFmt.format === 'eu' ? '1.234,56' : '1,234.56' }) : '') });

      body.append(
        detectedNote,
        prev,
        el('label', { style: 'display:flex;gap:8px;align-items:center;font-size:0.85rem;margin-bottom:14px' },
          [headerToggle, el('span', { text: tr('First row is a header') })]),
        el('div', { class: 'field' }, [el('label', { text: tr('Date column') }), dateSel]),
        fmtRow,
        el('div', { class: 'field' }, [el('label', { text: tr('Description column') }), descSel]),
        el('div', { class: 'field' }, [
          el('label', { text: tr('Category column (optional)') }), catSel,
          el('div', { class: 'note-suggest', text:
            tr('Names matching your categories are reused; the rest can be created in the ' +
            'next step. Leave as None to categorize from your keyword rules instead.') })
        ]),
        el('div', { class: 'field' }, [el('label', { text: tr('Amount layout') }), modeSeg]),
        amountFields,
        el('div', { class: 'field' }, [el('label', { text: tr('Import into account') }), acctSel]),
        el('div', { class: 'field' }, [el('label', { text: tr('Save mapping as preset') }), presetName]),
        el('button', {
          class: 'btn block primary', text: tr('Preview import'),
          onclick: async () => {
            if (presetName.value.trim()) {
              await DB.put('presets', {
                id: null, name: presetName.value.trim(),
                mapping: {
                  hasHeader: st.hasHeader, mode: st.mode, invert: st.invert,
                  typeCol: st.typeCol, typeMap: st.typeMap,
                  dateCol: st.dateCol, descCol: st.descCol, amountCol: st.amountCol,
                  debitCol: st.debitCol, creditCol: st.creditCol, catCol: st.catCol,
                  dateName: st.hasHeader ? rows[0][st.dateCol] : null,
                  descName: st.hasHeader ? rows[0][st.descCol] : null,
                  amountName: st.hasHeader ? rows[0][st.amountCol] : null,
                  debitName: st.hasHeader ? rows[0][st.debitCol] : null,
                  creditName: st.hasHeader ? rows[0][st.creditCol] : null,
                  catName: st.hasHeader && st.catCol != null ? rows[0][st.catCol] : null
                }
              });
            }
            api.close();
            openImportPreview(rows, st);
          }
        })
      );
    }
    draw();
  });
}

function openImportPreview(rows, st, withDeleted) {
  const dataRows = st.hasHeader ? rows.slice(1) : rows;
  const match = DB.dupMatcher();
  const seen = new Set();
  const good = [], dups = [];
  let invalid = 0, stayedOut = 0, transfers = 0;
  // Only in the app's own export: in a bank's file a transfer is money that really moved
  const own = st.hasHeader && rows[0].join(';') === CSV_HEADER.join(';');

  for (const r of dataRows) {
    if (own && r[1] === 'transfer') { transfers++; continue; }
    const dateISO = st.dateFmt
      ? Detect.parseDateSmart(r[st.dateCol], st.dateFmt.format)
      : CSV.parseDate(r[st.dateCol]);
    const desc = String(r[st.descCol] || '').trim();
    let signed = null;
    const money = (v) => (st.amtFmt
      ? Detect.parseAmountSmart(v, st.amtFmt.format) : CSV.parseAmount(v));
    if (st.mode === 'typed') {
      const val = money(r[st.amountCol]);
      if (val != null) {
        const dir = st.typeMap[Detect.directionLabel(r[st.typeCol])] ||
          Detect.classifyDirection(r[st.typeCol]) || 'expense';
        signed = dir === 'income' ? Math.abs(val) : -Math.abs(val);
      }
    } else if (st.mode === 'single') {
      signed = money(r[st.amountCol]);
      if (signed != null && st.invert) signed = -signed;
    } else {
      const deb = money(r[st.debitCol]);
      const cre = money(r[st.creditCol]);
      if (deb != null && deb !== 0) signed = -Math.abs(deb);
      else if (cre != null && cre !== 0) signed = Math.abs(cre);
    }
    if (!dateISO || signed == null || signed === 0) { invalid++; continue; }
    signed = Math.round(signed * 100) / 100;

    const key = DB.dupKey(dateISO, signed, desc);
    const again = seen.has(key);
    seen.add(key);
    if (match.take(key)) { dups.push(r); continue; }
    // You deleted it after an earlier import: it stays out unless you ask for it
    if (!withDeleted && wasDeleted(['csv:' + key])) { stayedOut++; continue; }

    good.push({
      id: null,
      date: dateISO,
      amount: Math.abs(signed),
      type: signed >= 0 ? 'income' : 'expense',
      categoryId: null,                       // resolved below, once the plan is known
      accountId: st.accountId,
      note: desc,
      importKey: key,                         // finds this row again after you edit it
      _again: again,                          // the file already had one just like it
      _rawCat: st.catCol == null ? '' : String(r[st.catCol] || '').trim(),
      // Money leaving the bank with a withdrawal wording: probably cash, not spending
      _withdrawal: signed < 0 && Detect.looksWithdrawal(desc)
    });
  }

  /* Two equal rows in one file are usually two payments (two coffees), so they come in
     unless you switch them off. */
  const repeats = good.filter((g) => g._again).length;
  let keepRepeats = true;
  const taken = () => (keepRepeats ? good : good.filter((g) => !g._again));

  /* Categories can't be assigned row by row above: the ones the file names but the
     app doesn't have yet don't exist until the user agrees to create them. */
  const plan = st.catCol == null
    ? { existing: new Map(), fresh: [] }
    : planImportCategories(good.map((g) => g._rawCat), DB.state.categories);
  const toCreate = new Set(plan.fresh.map((f) => f.key));   // every new name, on by default
  const freshByKey = new Map(plan.fresh.map((f) => [f.key, f]));

  /* Precedence: the file's own category beats a keyword rule, because it's what the
     user actually filed the transaction under rather than something we inferred. */
  function assignCategories() {
    const fallback = roleCat('other') || DB.state.categories[0];
    for (const g of good) {
      const k = catKey(g._rawCat);
      if (k && plan.existing.has(k)) { g.categoryId = plan.existing.get(k); g._catSource = 'file'; }
      else if (k && toCreate.has(k)) { g.categoryId = null; g._catSource = 'new'; }
      else {
        const c = DB.suggestCategory(g.note);
        g.categoryId = (c || fallback).id;
        g._catSource = c ? 'rule' : 'fallback';
      }
    }
  }
  assignCategories();

  /** What the Category cell should read, including categories not created yet. */
  const catLabel = (g) => {
    if (g._catSource === 'new') {
      const f = freshByKey.get(catKey(g._rawCat));
      return f ? tr('{category} · new', { category: f.icon + ' ' + f.name }) : '';
    }
    const c = DB.category(g.categoryId);
    return c ? c.icon + ' ' + c.name : '';
  };

  openSheet(tr('Confirm import'), (body, api) => {
    const summary = el('div', { class: 'import-summary card' });
    const drawSummary = () => {
      const list = taken(), skipped = dups.length + good.length - list.length;
      const fromFile = list.filter((g) => g._catSource === 'file' || g._catSource === 'new').length;
      summary.innerHTML =
        trn(list.length, '<span class="ok">{n} new transaction</span> ready to import',
          '<span class="ok">{n} new transactions</span> ready to import') + '<br>' +
        '<span class="dup">' + trn(skipped, '{n} duplicate skipped (same date + amount + description)',
          '{n} duplicates skipped (same date + amount + description)') + '</span><br>' +
        (invalid ? '<span class="dup">' + trn(invalid, '{n} row skipped (no valid date/amount)',
          '{n} rows skipped (no valid date/amount)') + '</span><br>' : '') +
        (transfers ? '<span class="dup">' + trn(transfers,
          '{n} transfer left out: a CSV doesn’t say where it went. Use a backup to move everything.',
          '{n} transfers left out: a CSV doesn’t say where they went. Use a backup to move everything.') + '</span><br>' : '') +
        (st.catCol == null ? ''
          : '<span class="dup">' + tr('{n} categorized from the file', { n: fromFile }) + '</span><br>') +
        '<span class="dup">' + tr('{n} auto-categorized by your rules',
          { n: list.filter((g) => g._catSource === 'rule').length }) + '</span>';
    };
    drawSummary();
    body.append(summary);
    if (stayedOut) {
      body.append(el('p', { class: 'muted', style: 'margin:0 0 8px;line-height:1.5', text:
        trn(stayedOut, '{n} you had deleted is left out.', '{n} you had deleted are left out.') }),
      el('button', { class: 'btn small', style: 'margin-bottom:14px',
        text: stayedOut === 1 ? tr('Include it') : tr('Include them'),
        onclick: () => { api.close(); openImportPreview(rows, st, true); } }));
    }

    if (repeats) {
      const cb = el('input', { type: 'checkbox' });
      cb.checked = true;
      cb.addEventListener('change', () => { keepRepeats = cb.checked; drawSummary(); drawPreview(); syncGo(); });
      body.append(el('label', { class: 'switch-row', style: 'margin-bottom:14px' }, [
        el('div', { class: 's-main' }, [
          el('div', { text: trn(repeats, 'Import {n} repeated row', 'Import {n} repeated rows') }),
          el('div', { class: 's-sub', text: tr('Same date, amount and description: usually separate payments.') })
        ]),
        cb
      ]));
    }

    // --- Cash withdrawals: offer to book them as transfers to a cash account ---
    const cashAccts = DB.state.accounts.filter((a) => a.type === 'cash');
    const wset = Object.assign({ mode: 'transfer', toAccountId: (cashAccts[0] || {}).id },
      DB.state.meta.withdrawalSettings || {});
    const withdrawals = good.filter((g) => g._withdrawal);
    if (withdrawals.length) {
      const card = el('div', { class: 'card' }, [
        el('div', { class: 'card-head' }, [
          el('h2', { text: tr('Cash withdrawals') }),
          el('span', { class: 'muted', text: tr('{n} found', { n: withdrawals.length }) })
        ]),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
          tr('These look like cash coming out of the bank rather than money spent. Booking ' +
          'them as transfers keeps your balances right and avoids counting the same money ' +
          'twice when you log what the cash was spent on.') })
      ]);
      const seg = el('div', { class: 'seg', style: 'margin-bottom:10px' });
      const bT = el('button', { text: tr('Transfer to cash') });
      const bE = el('button', { text: tr('Treat as expense') });
      const acctSel = el('select', {}, DB.state.accounts.map((a) =>
        el('option', { value: a.id, text: acctIcon(a.type) + ' ' + a.name })));
      if (wset.toAccountId) acctSel.value = wset.toAccountId;
      acctSel.addEventListener('change', () => { wset.toAccountId = acctSel.value; });
      const acctField = el('div', { class: 'field' },
        [el('label', { text: tr('Cash goes to') }), acctSel]);
      const syncW = () => {
        bT.className = wset.mode === 'transfer' ? 'active' : '';
        bE.className = wset.mode === 'expense' ? 'active' : '';
        acctField.style.display = wset.mode === 'transfer' ? '' : 'none';
      };
      bT.addEventListener('click', () => { wset.mode = 'transfer'; syncW(); });
      bE.addEventListener('click', () => { wset.mode = 'expense'; syncW(); });
      syncW(); seg.append(bT, bE);
      card.append(seg, acctField);
      // Each row can be opted out — protects against a false positive
      withdrawals.forEach((g) => {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = true;
        cb.addEventListener('change', () => { g._withdrawal = cb.checked; });
        card.append(el('label', { class: 'switch-row' }, [
          el('div', { class: 's-main' }, [
            el('div', { text: g.note.slice(0, 34) || tr('Withdrawal') }),
            el('div', { class: 's-sub', text: U.fmtDate(g.date) + ' · ' + fmtEUR(g.amount) })
          ]),
          cb
        ]));
      });
      body.append(card);
      st._wset = wset;
    }

    // --- Categories the file names but this app doesn't have yet ---
    const previewWrap = el('div');
    const drawPreview = () => {
      previewWrap.innerHTML = '';
      const list = taken();
      if (!list.length) return;
      const prev = el('div', { class: 'csv-preview' });
      const table = el('table');
      table.append(el('tr', {}, [tr('Date'), tr('Description'), tr('Amount'), tr('Category')]
        .map((h) => el('th', { text: h }))));
      list.slice(0, 8).forEach((g) => {
        const row = el('tr');
        row.append(
          el('td', { text: U.fmtDate(g.date, { day: '2-digit', month: '2-digit', year: 'numeric' }) }),
          el('td', { text: g.note.slice(0, 30) }),
          el('td', { text: (g.type === 'income' ? '+' : '−') + fmtEUR(g.amount) }),
          el('td', { text: catLabel(g) })
        );
        table.append(row);
      });
      prev.append(table);
      previewWrap.append(prev);
      if (list.length > 8) {
        previewWrap.append(el('p', { class: 'muted', text: tr('…and {n} more', { n: list.length - 8 }) }));
      }
    };

    if (plan.fresh.length) {
      const matched = new Set(good.filter((g) => g._catSource === 'file')
        .map((g) => catKey(g._rawCat))).size;
      const card = el('div', { class: 'card' }, [
        el('div', { class: 'card-head' }, [
          el('h2', { text: tr('New categories') }),
          el('span', { class: 'muted', text: tr('{n} found|categories', { n: plan.fresh.length }) })
        ]),
        el('p', { class: 'muted', style: 'line-height:1.5;margin-bottom:10px', text:
          tr('The file files these transactions under names you don\'t have yet{matched}. ' +
            'Create them and the history keeps its own categories; leave one off and ' +
            'those rows fall back to your keyword rules. You can rename or re-icon any of ' +
            'them later in Settings.', { matched: !matched ? '' : ' (' + trn(matched,
            '{n} other name already matched your categories',
            '{n} other names already matched your categories') + ')' }) })
      ]);
      plan.fresh.forEach((f) => {
        const cb = el('input', { type: 'checkbox' });
        cb.checked = true;
        cb.addEventListener('change', () => {
          if (cb.checked) toCreate.add(f.key); else toCreate.delete(f.key);
          assignCategories(); drawSummary(); drawPreview();
        });
        card.append(el('label', { class: 'switch-row' }, [
          el('span', { class: 'tx-icon', text: f.icon, style: 'background:' + U.tintOf(f.color) }),
          el('div', { class: 's-main' }, [
            el('div', { text: f.name }),
            el('div', { class: 's-sub', text: trn(f.count, '{n} transaction', '{n} transactions') })
          ]),
          cb
        ]));
      });
      body.append(card);
    }

    drawPreview();
    body.append(previewWrap);

    const go = el('button', { class: 'btn block primary', onclick: U.oneTap(async () => {
      const list = taken();
      if (!list.length) return;
      /* Create first, then re-resolve: the withdrawal pass below clears the
         category on rows it turns into transfers, so it has to run after this. */
      const named = new Set(list.map((g) => catKey(g._rawCat)));
      const creating = plan.fresh.filter((f) => toCreate.has(f.key) && named.has(f.key) && !plan.existing.has(f.key));
      if (creating.length) {
        const objs = creating.map((f) => ({ id: null, name: f.name, icon: f.icon, color: f.color }));
        await DB.bulkPut('categories', objs);        // bulkPut fills in each id
        creating.forEach((f, i) => plan.existing.set(f.key, objs[i].id));
        assignCategories();
      }
      /* Saved from copies, with ids given here: if a step below fails, the rows on
         screen are still whole, and importing again writes the same ones. */
      const put = list.map((g) => {
        if (!g.id) g.id = U.uid();
        const t = { ...g };
        delete t._withdrawal; delete t._rawCat; delete t._catSource; delete t._again;
        return t;
      });
      const wcfg = st._wset;
      if (wcfg && wcfg.mode === 'transfer' && wcfg.toAccountId) {
        put.forEach((t, i) => {
          if (!list[i]._withdrawal || t.type !== 'expense') return;
          if (wcfg.toAccountId === t.accountId) return;   // can't transfer to itself
          t.type = 'transfer';
          t.toAccountId = wcfg.toAccountId;
          t.categoryId = null;
          delete t.needsReview;
        });
        await DB.setMeta('withdrawalSettings',
          { mode: wcfg.mode, toAccountId: wcfg.toAccountId });
      } else if (wcfg) {
        await DB.setMeta('withdrawalSettings', { mode: 'expense' });
      }
      if (withDeleted) await forgetDeleted(list.map((g) => 'csv:' + g.importKey));
      await DB.bulkPut('transactions', put);
      await bumpChanges(list.length);
      await DB.setNote('everImported', true);   // ticks the setup checklist
      api.close();
      toast(trn(list.length, '{n} transaction imported', '{n} transactions imported'));
      show('transactions');
    }) });
    const syncGo = () => {
      const n = taken().length;
      go.textContent = n ? trn(n, 'Import {n} transaction', 'Import {n} transactions') : tr('Nothing to import');
    };
    syncGo();
    body.append(el('div', { class: 'spacer' }), go);
  });
}
