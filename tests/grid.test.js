/* Importing a yearly sheet: Detect.detectGrid (js/detect.js) and the planning in
   js/app/data/grid-import.js, run for real. The fixture has the shape of a Google
   Sheets "Budget annuale": a blank preamble row, months as date serials, groups in
   column A on their "Totali mensili:" row, lines in column C, Totale / Media after
   December. The round trip at the end exports a year from the real year table and
   reads it back. Also checks that month totals stay out of the daily allowance and
   out of trips. */
const fs = require('fs');
const vm = require('vm');
const { lang } = require('./app-source');
const path = require('path');
const { src, refundCore } = require('./app-source');
const ROOT = path.resolve(__dirname, '..');

function extract(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('not found: ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + name);
}
const line = (prefix) => {
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('not found: ' + prefix);
  return src.slice(i, src.indexOf('\n', i));
};
const block = (prefix) => {           // a top-level const spanning several lines
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('not found: ' + prefix);
  return src.slice(i, src.indexOf('];', i) + 2);
};

const lib = vm.createContext({ ...lang, Intl, Date, Math, Number, String, Array, Object, Map, Set, JSON });
vm.runInContext(['util.js', 'csv.js', 'detect.js'].map((f) =>
  fs.readFileSync(path.join(ROOT, 'js', f), 'utf8')).join('\n') +
  '\nglobalThis.U = U; globalThis.CSV = CSV; globalThis.Detect = Detect;', lib);
const { U, CSV, Detect } = lib;

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? '  — got ' + JSON.stringify(got) : '')); }
};
const near = (a, b) => Math.abs(a - b) < 0.005;
const sum = (a) => a.reduce((s, v) => s + (v || 0), 0);

const PLAN_FNS = ['catKey', 'isMonthlyTotal', 'gridSlug', 'gridMatchCategory', 'planGridLines',
  'gridMinusCells', 'gridLineTotal', 'gridLinkRefunds',
  'gridCreations', 'gridIdParts', 'gridTransactions', 'gridDiff', 'gridBusyMonths'];
function planner() {
  let n = 0;
  const ctx = vm.createContext({ ...lang, Date, Math, Number, String, Array, Object, Map, Set, U: { uid: () => 'new' + (++n) } });
  vm.runInContext([block('const GRID_SYNONYMS ='), line('const GRID_PREFIX ='),
    ...PLAN_FNS.map(extract), 'globalThis.api = { ' + PLAN_FNS.join(', ') + ' };'].join('\n'), ctx);
  return ctx.api;
}
const P = planner();

/* ---------------- The fixture ---------------- */
const SERIALS = Array.from({ length: 12 }, (_, m) =>
  String((Date.UTC(2000, m, 1) - Date.UTC(1899, 11, 30)) / 86400000) + '.0');
const row = (a, c, vals, tail) => [a, '', c, ...vals.map((v) => (v == null ? '' : String(v))), ...(tail || [])];
const blank12 = new Array(12).fill(null);
const USCITE = [
  new Array(17).fill(''),
  ['', '', 'Uscite', ...SERIALS, 'Totale', 'Media'],
  row('Figli', 'Totali mensili:', new Array(12).fill(0), ['0', '0']),
  row('', 'Attività', blank12, ['0', '0']),
  row('', 'Altro', blank12, ['0', '0']),
  new Array(17).fill(''),
  row('Casa', 'Totali mensili:', [1162.89, 1162.89, 650.42, 650.42, 0, 0, 0, 0, 0, 0, 0, 0]),
  row('', 'Affitto/mutuo', [650.42, 650.42, 650.42, 650.42, null, null, null, null, null, null, null, null]),
  row('', 'Condominio', [512.47, 512.47, null, null, null, null, null, null, null, null, null, null]),
  row('', 'Altro', [null, 1.95, null, null, null, null, null, null, null, null, null, null]),
  row('Spese quotidiane', 'Totali mensili:', [154.45, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]),
  row('', 'Supermercato', [154.45, 154.5, null, null, null, null, null, null, null, null, null, 199.58]),
  row('', 'Altro', [null, 20, null, null, null, null, null, null, null, null, null, -5]),
  row('', '[Categoria 1]', [10, null, null, null, null, null, null, null, null, null, null, null])
];

console.log('month headers');
{
  const m = (s) => Detect.monthCandidates(s).map((c) => c.m + (c.y ? '/' + c.y : '')).join('|');
  ok('Italian short name', m('gen') === '0' && m('dic') === '11');
  ok('name with a year', m('Gen 2026') === '0/2026' && m("January '25") === '0/2025');
  ok('French, German, abbreviated with a dot', m('janv.') === '0' && m('Mär') === '2' && m('févr.') === '1');
  ok('numeric month/year and ISO', m('01/2025') === '0/2025' && m('2025-03') === '2/2025');
  ok('spreadsheet serial', m(SERIALS[0]) === '0/2000' && m(SERIALS[11]) === '11/2000');
  ok('a date reads both ways until the row decides', m('01/02/2000') === '1/2000|0/2000');
  ok('an amount is not a month', m('154.45') === '' && m('Totale') === '');
  ok('header row found after a label column',
    Detect.monthHeader(['', 'Spese', 'gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic', 'Totale']).start === 2);
  ok('US dates in a row (MM/DD) work too',
    Detect.monthHeader(Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0') + '/01/2026')).year === 2026);
  ok('eleven months are not a header', Detect.monthHeader(['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov']) === null);
}

console.log('detecting the spreadsheet');
const g = Detect.detectGrid(USCITE, 'Budget annuale 2025 - Uscite.csv');
{
  ok('one section, an expense one from its title', g.sections.length === 1 && g.sections[0].type === 'expense' &&
    g.sections[0].typeFrom === 'title');
  ok('year from the file name, not the template\'s 2000', g.year === 2025 && g.yearFrom === 'file name');
  const ls = g.sections[0].lines;
  ok('lines with amounts, totals and empty lines left out',
    ls.map((l) => l.name).join() === 'Affitto/mutuo,Condominio,Altro,Supermercato,Altro,[Categoria 1]', ls.map((l) => l.name));
  ok('empty lines counted', g.sections[0].emptyLines === 2, g.sections[0].emptyLines);
  ok('each line carries its group', ls.map((l) => l.group).join() ===
    'Casa,Casa,Casa,Spese quotidiane,Spese quotidiane,Spese quotidiane');
  ok('Totale and Media are not months', ls[0].values.length === 12 && near(sum(ls[0].values), 2601.68));
  ok('a minus cell is money back: out of values, into refunds, counted',
    ls[4].values[11] === null && ls[4].refunds[11] === 5 && g.sections[0].negatives === 1, ls[4].refunds);
  ok('placeholder lines flagged', ls[5].placeholder && !ls[0].placeholder);
  ok('not a summary', g.summary === false);

  const noName = Detect.detectGrid(USCITE, 'export.csv');
  ok('no year anywhere: left to the user', noName.year === null && noName.yearFrom === null);
  const entrate = USCITE.map((r, i) => (i === 1 ? ['', '', '', ...SERIALS] : r));
  ok('no title: type from the file name', Detect.detectGrid(entrate, 'Budget - Entrate.csv').sections[0].type === 'income');

  const eu = Detect.detectGrid([
    ['Categoria', 'gen 2026', 'feb 2026', 'mar 2026', 'apr 2026', 'mag 2026', 'giu 2026', 'lug 2026', 'ago 2026', 'set 2026', 'ott 2026', 'nov 2026', 'dic 2026'],
    ['Affitto', '1.234,56', '1.234,56', '', '', '', '', '', '', '', '', '', ''],
    ['Bar', '€ 12,50', '8,00', '', '', '', '', '', '', '', '', '', '']
  ], 'spese.csv');
  ok('EU amounts with thousands and €', eu.sections[0].lines[0].values[0] === 1234.56 &&
    eu.sections[0].lines[1].values[0] === 12.5);
  ok('year from headers that agree', eu.year === 2026 && eu.yearFrom === 'headers');
  ok('no group column: lines have no group', eu.sections[0].lines.every((l) => l.group === null));

  const riepilogo = Detect.detectGrid([
    ['', '', 'Riepilogo'],
    ['', '', '', ...SERIALS, 'Totale'],
    ['', '', 'Entrate', '3191,84', '2054,18', '', '', '', '', '', '', '', '', '', ''],
    ['', '', 'Uscite', '6674,39', '5080,76', '', '', '', '', '', '', '', '', '', ''],
    ['', '', 'Risparmi netti', '-3482,55', '-3026,58', '', '', '', '', '', '', '', '', '', ''],
    ['', '', 'Saldo finale:', '17160,45', '14133,87', '', '', '', '', '', '', '', '', '', '']
  ], 'Riepilogo.csv');
  ok('a summary sheet is recognised, so it isn\'t imported as categories', riepilogo.summary === true);

  const config = Detect.detectGrid([['', 'Saldo iniziale:', '20643,00'], ...USCITE], 'x.csv');
  ok('a starting balance in the file is found', config.startingBalance === 20643);
  ok('a bank CSV is not a grid', Detect.detectGrid([['Data', 'Descrizione', 'Importo'],
    ['01/03/2026', 'COOP', '-12,50']], 'bank.csv') === null);
}

console.log('Excel files are recognised, not misread');
{
  const ctx = vm.createContext({ ...lang, Uint8Array, String });
  vm.runInContext(extract('isExcelFile') + '\nglobalThis.f = isExcelFile;', ctx);
  const bytes = (arr) => new Uint8Array(arr).buffer;
  ok('an .xlsx by its zip signature, whatever the name', ctx.f(bytes([0x50, 0x4b, 0x03, 0x04, 0]), 'export.csv'));
  ok('an old .xls by its signature', ctx.f(bytes([0xd0, 0xcf, 0x11, 0xe0]), 'x'));
  ok('by extension when the bytes say nothing', ctx.f(bytes([]), 'Budget annuale 2025.xlsx'));
  ok('a CSV is not Excel', !ctx.f(bytes([0x3b, 0x3b, 0x55]), 'Budget annuale 2025 - Uscite.csv'));
}

console.log('lines to categories');
const CATS = [
  { id: 'gro', name: 'Groceries', icon: '🛒', color: 'green' },
  { id: 'oth', name: 'Other', icon: '📦', color: 'blue' },
  { id: 'cond', name: 'condominio', icon: '🏢', color: 'yellow', groupId: 'gHome' }
];
const GROUPS = [{ id: 'gHome', name: 'Casa', icon: '🏠', color: 'yellow' }];
const lines = P.planGridLines([{ type: 'expense', lines: g.sections[0].lines }], CATS);
{
  const by = (n) => lines.filter((l) => l.name === n);
  ok('a name repeated across groups gets its group', by('Altro').map((l) => l.ownName).join() ===
    'Altro (Casa),Altro (Spese quotidiane)');
  ok('a bracketed name doesn\'t fall back to Other', by('Altro').every((l) => l.ownCatId === null));
  ok('Supermercato lands in Groceries', by('Supermercato')[0].ownCatId === 'gro');
  ok('an exact name matches, case and accents aside', by('Condominio')[0].ownCatId === 'cond');
  ok('a new name stays new', by('Affitto/mutuo')[0].ownCatId === null && by('Affitto/mutuo')[0].ownName === 'Affitto/mutuo');
  ok('keys are stable and unique', new Set(lines.map((l) => l.key)).size === lines.length &&
    by('Affitto/mutuo')[0].key === 'expense:casa/affitto-mutuo', by('Affitto/mutuo')[0].key);

  const made = P.gridCreations(lines, CATS, GROUPS);
  ok('only the missing group is created', made.newGroups.join() === 'Spese quotidiane', made.newGroups);
  ok('new categories, in file order', made.newCats.map((c) => c.name).join() ===
    'Affitto/mutuo,Altro (Casa),Altro (Spese quotidiane),[Categoria 1]', made.newCats.map((c) => c.name));
  ok('an existing category with no group joins the file\'s', made.adopt.length === 1 &&
    made.adopt[0].id === 'gro' && made.adopt[0].group === 'Spese quotidiane');
  ok('one already grouped keeps its group', !made.adopt.some((a) => a.id === 'cond'));

  const again = P.planGridLines([{ type: 'expense', lines: g.sections[0].lines }],
    CATS.concat([{ id: 'ac', name: 'Altro (Casa)' }]));
  ok('a re-import finds the bracketed category it made', again.find((l) => l.ownName === 'Altro (Casa)').ownCatId === 'ac');

  const pointed = lines.map((l) => Object.assign({}, l, { target: l.group === 'Spese quotidiane' ? 'oth' : null }));
  const made2 = P.gridCreations(pointed, CATS, GROUPS);
  ok('a group sent to one category needs no group and no categories',
    made2.newGroups.length === 0 && !made2.newCats.some((c) => c.group === 'Spese quotidiane') && made2.adopt.length === 0);
}

console.log('cells to transactions');
const catFor = (l) => l.target || l.ownCatId || 'new:' + l.ownName;
const make = (opts) => P.gridTransactions(lines, Object.assign({ year: 2025, accountId: 'a', mode: 'monthly',
  day: 1, skip: new Set(), catFor }, opts));
{
  const txs = make();
  const cells = g.sections[0].lines.reduce((n, l) => n + l.values.filter((v) => v != null).length +
    l.refunds.filter((v) => v != null).length, 0);
  ok('one transaction per filled cell, minus cells included', txs.length === cells, [txs.length, cells]);
  ok('spending less money back adds up to the sheet\'s SUM', near(
    sum(txs.filter((t) => t.type === 'expense').map((t) => t.amount)) - sum(txs.filter((t) => t.type === 'income').map((t) => t.amount)),
    sum(g.sections[0].lines.map((l) => sum(l.values) - sum(l.refunds)))));
  const rent = txs.filter((t) => t.note === 'Affitto/mutuo');
  ok('a month total: dated the 1st, marked monthly', rent[1].date === '2025-02-01' && rent[1].monthly === true);
  ok('externalId names year, month, type, group and line',
    rent[1].externalId === 'grid:2025-02:expense:casa/affitto-mutuo', rent[1].externalId);
  ok('the line name is the note; the category comes from the plan', rent[0].note === 'Affitto/mutuo' &&
    rent[0].categoryId === 'new:Affitto/mutuo');

  const pay = make({ mode: 'payment', day: 31 });
  ok('one payment: no monthly flag, on the chosen day', !pay[0].monthly && pay[0].date === '2025-01-31');
  ok('the day is clipped to short months', pay.find((t) => t.date.startsWith('2025-02')).date === '2025-02-28');
  const perLine = P.gridTransactions(lines.map((l) => Object.assign({}, l, { mode: l.name === 'Affitto/mutuo' ? 'payment' : null })),
    { year: 2025, accountId: 'a', mode: 'monthly', day: 5, skip: new Set(), catFor });
  ok('a line can be a payment in a monthly import', perLine.filter((t) => t.note === 'Affitto/mutuo').every((t) => !t.monthly && t.date.endsWith('-05')) &&
    perLine.filter((t) => t.note === 'Supermercato').every((t) => t.monthly));
  const skipped = make({ skip: new Set(['expense:0']) });
  ok('a skipped month gets nothing', !skipped.some((t) => t.date.startsWith('2025-01')));
}

console.log('minus cells: money back');
{
  const txs = make();
  const back = txs.filter((t) => t.type === 'income');
  ok('a minus cell on a spending line becomes money back in its own month',
    back.length === 1 && back[0].amount === 5 && back[0].date === '2025-12-01' && back[0].note === 'Altro' &&
    back[0].externalId === 'grid:2025-12:expense:spese-quotidiane/altro', back);
  ok('…a refund of the line\'s latest earlier spending (February\'s 20)',
    back[0].refundOfExt === 'grid:2025-02:expense:spese-quotidiane/altro', back[0].refundOfExt);
  ok('…in the line\'s own category', back[0].categoryId === txs.find((t) => t.note === 'Altro' &&
    t.date === '2025-02-01' && t.group !== 'Casa' && t.externalId.includes('spese-quotidiane')).categoryId);
  const noEarlier = make({ skip: new Set(['expense:1']) }).find((t) => t.type === 'income');
  ok('with the earlier month skipped and nothing before it: plain income, no link', noEarlier && !noEarlier.refundOfExt, noEarlier);

  const only = P.planGridLines([{ type: 'expense', lines: [{ group: null, name: 'Resi', values: blank12.slice(),
    refunds: [null, null, null, 40, null, null, null, null, null, null, null, null] }] }], []);
  const t = P.gridTransactions(only, { year: 2025, accountId: 'a', mode: 'monthly', day: 1, skip: new Set(), catFor });
  ok('a line with only money back still imports', t.length === 1 && t[0].type === 'income' && t[0].amount === 40 && !t[0].refundOfExt);
  const asIncome = P.planGridLines([{ type: 'income', lines: [{ group: null, name: 'Altro', values: [100].concat(blank12.slice(1)),
    refunds: [null, 30].concat(blank12.slice(2)) }] }], []);
  ok('on an income line a minus cell has nothing to undo: left out',
    P.gridTransactions(asIncome, { year: 2025, accountId: 'a', mode: 'monthly', day: 1, skip: new Set(), catFor }).length === 1);
  ok('the wizard counts both kinds', P.gridMinusCells(lines).join() === '1,0' && P.gridMinusCells(asIncome).join() === '0,1');
  ok('a line\'s total is the sheet\'s: spending less money back',
    near(P.gridLineTotal(lines.find((l) => l.key === 'expense:spese-quotidiane/altro')), 15));

  // Linking: to a row being added now, and to one stored by an earlier import
  const linked = P.gridLinkRefunds(make().map((x) => Object.assign({}, x)), []);
  const r = linked.find((x) => x.type === 'income');
  const target = linked.find((x) => x.externalId === 'grid:2025-02:expense:spese-quotidiane/altro');
  ok('every new row gets an id, and the refund points at its month', linked.every((x) => x.id) &&
    r.refundOf === target.id && !('refundOfExt' in r), r);
  const stored = [{ id: 'old-feb', type: 'expense', externalId: 'grid:2025-02:expense:spese-quotidiane/altro' }];
  const onlyRefund = P.gridLinkRefunds([Object.assign({}, back[0])], stored);
  ok('…or at the row an earlier import stored', onlyRefund[0].refundOf === 'old-feb');
  const unlinked = P.gridLinkRefunds([Object.assign({}, back[0], { refundOf: 'gone', refundOfExt: undefined })], stored);
  ok('a refund the file no longer links loses its link', !('refundOf' in unlinked[0]));

  // Through the real ledger: it comes off February, as the year table counts it
  const DB = { state: { transactions: linked, categories: [], accounts: [], meta: {} } };
  const ctx = vm.createContext({ ...lang, Math, Map, Set, Number, String, Array, Object, DB });
  vm.runInContext(refundCore + '\nglobalThis.ledger = ledger;', ctx);
  const led = ctx.ledger();
  const feb = led.find((x) => x.externalId === 'grid:2025-02:expense:spese-quotidiane/altro');
  ok('the year\'s spending on the line is the sheet\'s 15', feb.amount === 15 && !led.some((x) => x.type === 'income'),
    [feb.amount, led.filter((x) => x.type === 'income').length]);
}

console.log('re-importing');
{
  const first = P.gridLinkRefunds(make().map((t, i) => Object.assign({}, t, { id: 'g' + i })), []);
  const opts = { year: 2025, types: ['expense'], skip: new Set() };
  const d0 = P.gridDiff(make(), first, opts);
  ok('the same file again changes nothing, refund link included', d0.add.length === 0 && d0.update.length === 0 &&
    d0.remove.length === 0 && d0.same === first.length, [d0.add.length, d0.update.length, d0.remove.length]);
  const relinked = first.map((t) => (t.type === 'income' ? Object.assign({}, t, { refundOf: 'elsewhere' }) : t));
  ok('a refund linked elsewhere is put back on the file\'s month', P.gridDiff(make(), relinked, opts).update.length === 1);

  const edited = g.sections[0].lines.map((l) => Object.assign({}, l, { values: l.values.slice() }));
  edited[0].values[0] = 700;                 // rent changed in January
  edited[1].values[1] = null;                // condominio emptied in February
  const lines2 = P.planGridLines([{ type: 'expense', lines: edited }], CATS);
  const fresh = P.gridTransactions(lines2, { year: 2025, accountId: 'a', mode: 'monthly', day: 1, skip: new Set(), catFor });
  const d1 = P.gridDiff(fresh, first, opts);
  ok('a changed cell updates its row, keeping the id', d1.update.length === 1 && d1.update[0].amount === 700 &&
    d1.update[0].id === first.find((t) => t.externalId === d1.update[0].externalId).id);
  ok('an emptied cell removes its row', d1.remove.length === 1 &&
    first.find((t) => t.id === d1.remove[0]).externalId === 'grid:2025-02:expense:casa/condominio');

  const mine = first.map((t) => (t.externalId === 'grid:2025-01:expense:casa/affitto-mutuo'
    ? Object.assign({}, t, { amount: 640, userEdited: true }) : t));
  const d2 = P.gridDiff(fresh, mine, opts);
  ok('an amount you edited yourself is kept', !d2.update.some((t) => t.externalId.includes('2025-01') &&
    t.externalId.endsWith('affitto-mutuo')));

  const d3 = P.gridDiff(fresh, first, Object.assign({}, opts, { skip: new Set(['expense:1']) }));
  ok('a skipped month is left alone, rows and all', d3.remove.length === 0);
  const other = first.concat([{ id: 'old', externalId: 'grid:2024-03:expense:casa/affitto-mutuo', type: 'expense' },
    { id: 'inc', externalId: 'grid:2025-03:income:salario/busta-paga', type: 'income' }]);
  const d4 = P.gridDiff(make(), other, opts);
  ok('another year or type is never removed', d4.remove.length === 0);

  const busy = P.gridBusyMonths(first.concat([
    { type: 'expense', date: '2025-03-14', amount: 20 }, { type: 'expense', date: '2025-03-20', amount: 5.5 },
    { type: 'income', date: '2025-04-27', amount: 1700 }, { type: 'expense', date: '2024-03-02', amount: 9 }
  ]), 2025, 'expense');
  ok('months already tracked, not counting earlier imports', busy.length === 1 && busy[0].m === 2 &&
    busy[0].count === 2 && near(busy[0].total, 25.5), busy);
}

console.log('round trip: the year export reads back');
{
  const cats = [
    { id: 'rent', name: 'Affitto', groupId: 'g1' }, { id: 'cond', name: 'Condominio', groupId: 'g1' },
    { id: 'food', name: 'Groceries' }, { id: 'sal', name: 'Salary' }, { id: 'bar', name: 'Bar' }
  ];
  const tx = (type, date, amount, categoryId) => ({ id: Math.random().toString(36).slice(2), type, date, amount, categoryId, accountId: 'a' });
  const txs = [tx('expense', '2026-01-05', 700, 'rent'), tx('expense', '2026-02-05', 700, 'rent'),
    tx('expense', '2026-03-10', 120.4, 'cond'), tx('expense', '2026-01-12', 80.5, 'food'),
    tx('expense', '2026-02-12', 1095.25, 'food'), tx('expense', '2026-02-13', 3.2, 'bar'),
    tx('income', '2026-01-27', 1700, 'sal'), tx('income', '2026-02-27', 1750.5, 'sal')];
  const DB = { state: { transactions: txs, categories: cats, accounts: [{ id: 'a', startingBalance: 0 }],
    meta: { trips: [], categoryGroups: [{ id: 'g1', name: 'Casa' }] } },
    category: (id) => cats.find((c) => c.id === id) || null };
  const ctx = vm.createContext({ ...lang, Date, Math, Number, String, Array, Object, Map, Set, DB,
    U: Object.assign(Object.create(null), U, { todayISO: () => '2026-04-15' }),
    merchantKey: (s) => String(s || '').toUpperCase() });
  vm.runInContext([refundCore,
    'const tripSettings = () => Object.assign({ excludeFromStats: true }, DB.state.meta.tripSettings || {});',
    ...['tripForDate', 'isProtectedRecurring', 'isMonthlyTotal', 'tripExpenseOf', 'budgetSkipCfg',
      'budgetSkipReason', 'countsInStats'].map(extract),
    line('const categoryGroups ='), extract('groupById'), line('const groupOf ='), extract('hasGroups'),
    extract('groupSections'), line('const YEAR_TRIPS ='), extract('yearElapsedMonths'), extract('balanceAt'),
    extract('yearData'), extract('yearCSVRows'), 'globalThis.api = { yearData, yearCSVRows };'].join('\n'), ctx);
  const csv = CSV.serialize(ctx.api.yearCSVRows(2026), ';');
  const back = Detect.detectGrid(CSV.parse(csv).rows, 'expense-tracker-year-2026.csv');
  ok('two sections: expenses, then income', back.sections.map((s) => s.type).join() === 'expense,income');
  ok('the year comes back from the file name and the headers', back.year === 2026);
  const exp = back.sections[0].lines;
  ok('every category, none of the group total rows', exp.map((l) => l.name).sort().join() ===
    'Affitto,Bar,Condominio,Groceries', exp.map((l) => l.name));
  ok('grouped lines keep their group', exp.filter((l) => l.group === 'Casa').map((l) => l.name).sort().join() === 'Affitto,Condominio');
  ok('ungrouped lines aren\'t swallowed by the last group', exp.filter((l) => !l.group).map((l) => l.name).sort().join() === 'Bar,Groceries',
    exp.map((l) => l.name + ':' + l.group));
  const d = ctx.api.yearData(2026);
  ok('the amounts match the year table, cent for cent', d.expense.every((v, m) =>
    near(v, sum(exp.map((l) => l.values[m] || 0)))) &&
    d.income.every((v, m) => near(v, sum(back.sections[1].lines.map((l) => l.values[m] || 0)))));
  const re = P.planGridLines(back.sections.map((s) => ({ type: s.type, lines: s.lines })), cats);
  ok('reading it back into the same app maps every line to its own category',
    re.every((l) => l.ownCatId), re.filter((l) => !l.ownCatId).map((l) => l.ownName));
}

console.log('month totals and the daily allowance');
{
  const run = (txs, today, meta) => {
    const DB = { state: { transactions: txs, categories: [], accounts: [],
      meta: Object.assign({ budget: { amount: 900, mode: 'daily' }, trips: [] }, meta || {}) } };
    const ctx = vm.createContext({ ...lang, Date, Math, Number, String, Array, Object, Map, Set, DB,
      U: Object.assign(Object.create(null), U, { todayISO: () => today }),
      ui: { period: { type: 'month', y: 2026, m0: 3 } }, merchantKey: (s) => String(s || '').toUpperCase() });
    vm.runInContext([refundCore, ...['isMonthlyTotal', 'tripForDate', 'isProtectedRecurring', 'tripExpenseOf',
      'budgetSkipCfg', 'budgetSkipReason', 'countsInBudget', 'budgetAmountFor', 'budgetStatus'].map(extract),
      'globalThis.api = { budgetStatus, tripExpenseOf };'].join('\n'), ctx);
    return ctx.api;
  };
  const total = { id: 'm', type: 'expense', date: '2026-04-01', amount: 300, monthly: true, accountId: 'a' };
  const s = run([total, { id: 'c', type: 'expense', date: '2026-04-01', amount: 12, accountId: 'a' }], '2026-04-01').budgetStatus();
  ok('on the 1st, a month total is not "spent today"', near(s.spentToday, 12) && near(s.spentBefore, 300), [s.spentToday, s.spentBefore]);
  ok('it still comes off the month', near(s.spentMonth, 312));
  ok('today\'s allowance spreads what\'s left after it', near(s.todayBudget, 600 / 30));
  const trip = { id: 't', name: 'Lisbon', from: '2026-04-01', to: '2026-04-05' };
  const api = run([total], '2026-04-10', { trips: [trip] });
  ok('a month total isn\'t trip spending', api.tripExpenseOf(total) === null &&
    api.tripExpenseOf(Object.assign({}, total, { monthly: false })) === trip);
}

/* ---------------- The wizard, end to end on a fake DOM ----------------
   The real openGridWizard / openGridMapping with an in-memory DB: open the file,
   press Next, press Import, look at what got written. Then import it again. */
function wizardWorld(seedTxs) {
  function node(tag, attrs = {}, children = []) {
    const n = { tagName: tag.toUpperCase(), attrs, text: attrs.text, value: attrs.value, checked: false,
      children: [], listeners: {}, style: {},
      append(...cs) { cs.flat().forEach((c) => { if (c && typeof c === 'object') n.children.push(c); }); },
      addEventListener(t, f) { (n.listeners[t] = n.listeners[t] || []).push(f); },
      all() { return [n, ...n.children.flatMap((c) => c.all())]; },
      set innerHTML(v) { n.children = []; n.html = v; }, get innerHTML() { return n.html || ''; } };
    if (attrs.onclick) n.addEventListener('click', attrs.onclick);
    if (attrs.html) n.html = attrs.html;
    n.append(children);
    return n;
  }
  const sheets = [];
  const state = { transactions: (seedTxs || []).slice(), accounts: [{ id: 'chk', name: 'Checking', type: 'checking', startingBalance: 0 }],
    categories: CATS.map((c) => Object.assign({}, c)), meta: { categoryGroups: GROUPS.slice(), trips: [] } };
  let n = 0;
  const DB = { state,
    category: (id) => state.categories.find((c) => c.id === id) || null,
    account: (id) => state.accounts.find((a) => a.id === id) || null,
    async bulkPut(store, objs) {
      for (const o of objs) {
        if (!o.id) o.id = store + (++n);
        const i = state[store].findIndex((x) => x.id === o.id);
        if (i >= 0) state[store][i] = o; else state[store].push(o);
      }
    },
    async put(store, o) { return DB.bulkPut(store, [o]); },
    async bulkDel(store, ids) { state[store] = state[store].filter((x) => !ids.includes(x.id)); },
    async setMeta(k, v) { state.meta[k] = v; },
    async setNote(k, v) { state.meta[k] = v; } };
  const log = { toasts: [], shown: [] };
  const ctx = vm.createContext({ ...lang, Date, Math, Number, String, Array, Object, Map, Set, JSON, DB,
    U: Object.assign(Object.create(null), U, { todayISO: () => '2026-04-15', uid: () => 'u' + (++n) }),
    Detect, CSV, el: node, fmtEUR: U.fmtEUR, acctIcon: () => '🏦', ui: { stats: {} },
    toast: (m) => log.toasts.push(m), show: (v) => log.shown.push(v), bumpChanges: async () => {},
    openCategoryPickSheet: () => {}, merchantKey: (s) => String(s || '').toUpperCase(),
    openSheet(title, build) {
      const s = { title, body: node('div'), foot: null, closed: false };
      const api = { body: s.body, close() { s.closed = true; }, setTitle() {}, setFooter(x) { s.foot = x; } };
      sheets.push(s); build(s.body, api); return api;
    } });
  vm.runInContext([refundCore, block('const GRID_SYNONYMS ='), line('const GRID_PREFIX ='),
    line('const categoryGroups ='), extract('catEmojiFor'),
    ...PLAN_FNS.map(extract), ...['monthOfTx', 'openGridWizard', 'openGridMapping'].map(extract),
    'globalThis.openGridWizard = openGridWizard;'].join('\n'), ctx);
  const button = (s, text) => [s.body, s.foot].filter(Boolean).flatMap((x) => x.all())
    .find((b) => b.tagName === 'BUTTON' && b.text === text);
  const press = (b) => Promise.all((b.listeners.click || []).map((f) => f()));
  return { ctx, state, sheets, log, button, press };
}

(async () => {
  console.log('the wizard, end to end');
  {
    const w = wizardWorld();
    w.ctx.openGridWizard(g, 'Budget annuale 2025 - Uscite.csv');
    const first = w.sheets[0];
    ok('the file step opens with the year from the file name', first.body.all().some((x) => x.tagName === 'INPUT' && x.value === '2025'));
    const intro = first.body.all().map((x) => x.text || '').join(' ');
    ok('…and says the minus cell comes in as money back', /1 minus cell imported as money back/.test(intro), intro.slice(0, 200));
    await w.press(w.button(first, 'Next: categories'));
    const map = w.sheets[1];
    const summary = map.body.all().map((x) => x.text || x.html || '').join(' ');
    ok('the categories step says what it will create', /Creates 1 group and 4 categories/.test(summary), summary);
    await w.press(w.button(map, 'Import'));
    const txs = w.state.transactions;
    const cells = g.sections[0].lines.reduce((k, l) => k + l.values.filter((v) => v != null).length +
      l.refunds.filter((v) => v != null).length, 0);
    ok('every filled cell is a transaction, the minus cell too', txs.length === cells, [txs.length, cells]);
    const back = txs.find((t) => t.type === 'income');
    const feb = txs.find((t) => t.externalId === 'grid:2025-02:expense:spese-quotidiane/altro');
    ok('the minus cell is saved as a refund of February\'s spending on its line',
      back && feb && back.refundOf === feb.id && back.amount === 5 && back.categoryId === feb.categoryId, back);
    ok('all month totals on the 1st, in the chosen account', txs.every((t) => t.monthly && t.date.endsWith('-01') && t.accountId === 'chk'));
    const sq = w.state.meta.categoryGroups.find((x) => x.name === 'Spese quotidiane');
    ok('the new group exists, after the existing ones', sq && w.state.meta.categoryGroups[0].name === 'Casa');
    const cat = (name) => w.state.categories.find((c) => c.name === name);
    ok('new categories sit in their groups', cat('Affitto/mutuo').groupId === 'gHome' &&
      cat('Altro (Spese quotidiane)').groupId === sq.id);
    ok('Groceries joined Spese quotidiane; condominio kept Casa', cat('Groceries').groupId === sq.id &&
      cat('condominio').groupId === 'gHome');
    ok('every row points at a real category', txs.every((t) => w.state.categories.some((c) => c.id === t.categoryId)));
    ok('both sheets closed, the year table shown', w.sheets.every((s) => s.closed) &&
      w.log.shown.join() === 'stats' && w.ctx.ui.stats.view === 'trends' && w.ctx.ui.stats.yearY === 2025);

    // Again, same file: nothing new, nothing duplicated
    w.ctx.openGridWizard(g, 'Budget annuale 2025 - Uscite.csv');
    await w.press(w.button(w.sheets[2], 'Next: categories'));
    const again = w.sheets[3].body.all().map((x) => x.text || x.html || '').join(' ');
    ok('a second import has nothing to add', /0 to add/.test(again) && /Uses only categories you have/.test(again), again);
    ok('…and offers nothing to change', !!w.button(w.sheets[3], 'Nothing to change'));
    await w.press(w.button(w.sheets[3], 'Nothing to change'));
    ok('no duplicates after importing twice', w.state.transactions.length === cells);
  }
  {
    // February already tracked by hand: its totals are skipped unless you tick it
    const w = wizardWorld([{ id: 'hand', type: 'expense', date: '2025-02-14', amount: 30, accountId: 'chk', categoryId: 'gro' }]);
    w.ctx.openGridWizard(g, 'Budget annuale 2025 - Uscite.csv');
    const text = w.sheets[0].body.all().map((x) => x.text || '').join(' ');
    ok('a month you already track is listed', /Months you already track/.test(text) && /1 transaction/.test(text));
    await w.press(w.button(w.sheets[0], 'Next: categories'));
    await w.press(w.button(w.sheets[1], 'Import'));
    ok('its totals are skipped by default', !w.state.transactions.some((t) => t.monthly && t.date.startsWith('2025-02')) &&
      w.state.transactions.some((t) => t.monthly && t.date.startsWith('2025-01')));
  }
  if (fails) { console.log('\n' + fails + ' failed'); process.exit(1); }
  console.log('\nall checks passed');
})().catch((e) => { console.error(e); process.exit(1); });
