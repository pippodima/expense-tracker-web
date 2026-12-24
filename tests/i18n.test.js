/* The interface in Italian (js/i18n.js, js/i18n-it.js).

   English is the source: every user-facing string sits in the code in English, inside
   tr() or trn(), and that English text is the key of its Italian entry. So what can go
   wrong is a string nobody wrapped, a key nobody translated, or an {amount} lost in
   translation, and this test looks for all three. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { ROOT, scripts, src } = require('./app-source');
const { strings } = require('./js-strings');

let fails = 0;
const ok = (n, c, extra) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (extra !== undefined ? ' — ' + JSON.stringify(extra, null, 1) : '')); }
};
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

/* ---------- the engine ---------- */
const engine = (navigator) => {
  const ctx = vm.createContext({ navigator });
  vm.runInContext(read('js/i18n.js') + '\nglobalThis.api = { I18N, tr, trn };', ctx);
  return ctx.api;
};
const SAMPLE = {
  Close: 'Chiudi',
  'Move {n} to {name}': 'Sposta in {name}: {n}',
  '{n} day': '{n} giorno',
  '{n} days': '{n} giorni',
  'None|group': 'Nessuno'
};

console.log('tr');
{
  const { I18N, tr, trn } = engine({ language: 'it-IT' });
  I18N.IT = SAMPLE;
  ok('starts in English until boot() picks a language', tr('Close') === 'Close');
  I18N.use('it');
  ok('gives the Italian text', tr('Close') === 'Chiudi');
  ok('a missing entry falls back to English', tr('Open') === 'Open');
  ok('params are filled in wherever Italian puts them',
    tr('Move {n} to {name}', { n: 3, name: 'Casa' }) === 'Sposta in Casa: 3');
  ok('a param holding braces or $ is left alone',
    tr('Move {n} to {name}', { n: 1, name: '{n} $& ' }) === 'Sposta in {n} $& : 1');
  ok('one', trn(1, '{n} day', '{n} days') === '1 giorno');
  ok('many', trn(4, '{n} day', '{n} days') === '4 giorni');
  ok('zero is plural', trn(0, '{n} day', '{n} days') === '0 giorni');
  ok('a context after | picks another translation', tr('None|group') === 'Nessuno');
  I18N.use('en');
  ok('English drops the context', tr('None|group') === 'None');
  ok('English fills params too', tr('Move {n} to {name}', { n: 3, name: 'Casa' }) === 'Move 3 to Casa');
  ok('English plural', trn(1, '{n} day', '{n} days') + trn(2, '{n} day', '{n} days') === '1 day2 days');
}

console.log('choosing the language');
{
  const pick = (nav, choice) => { const { I18N } = engine(nav); I18N.use(choice); return I18N.lang; };
  ok('Automatic follows an Italian phone', pick({ language: 'it-IT' }, 'auto') === 'it');
  ok('… and plain "it"', pick({ language: 'it' }, 'auto') === 'it');
  ok('any other phone language is English', pick({ language: 'de-DE' }, 'auto') === 'en');
  ok('no choice yet means Automatic', pick({ language: 'it-IT' }, undefined) === 'it');
  ok('an explicit choice wins over the phone', pick({ language: 'it-IT' }, 'en') === 'en' &&
    pick({ language: 'en-GB' }, 'it') === 'it');
  ok('something unknown in a backup is Automatic', pick({ language: 'it' }, 'xx') === 'it');
  ok('no navigator.language is English', pick({}, 'auto') === 'en');
}

/* ---------- the Italian list against the code ---------- */
const I18N_FILES = ['js/i18n.js', 'js/i18n-it.js'];
const code = scripts.filter((f) => !I18N_FILES.includes(f));
const IT = (() => {
  const ctx = vm.createContext({ I18N: {} });
  vm.runInContext(read('js/i18n-it.js') + '\nglobalThis.IT = I18N.IT;', ctx);
  return ctx.IT;
})();
const html = read('index.html');
const lineOf = (text, at) => text.slice(0, at).split('\n').length;

const isKey = (s) => (s.call === 'tr' && s.arg === 0) || (s.call === 'trn' && (s.arg === 1 || s.arg === 2));
const used = new Map();                                   // English → where it's used
const singular = new Set();                               // the "one" side of a trn()
const glued = [];
const found = [];                                         // every string, with its file and line
for (const f of code) {
  const text = read(f);
  for (const s of strings(text)) {
    const at = f + ':' + lineOf(text, s.start);
    found.push({ ...s, f, at });
    if (!isKey(s)) continue;
    if (s.call === 'trn' && s.arg === 1) singular.add(s.text);
    if (s.glued || s.tpl) glued.push(at + ' ' + s.text);
    if (!used.has(s.text)) used.set(s.text, at);
  }
}
/* Labels kept in top-level constants, which are read before the language is known: they
   sit there in English and are translated when drawn. */
const table = (start) => {
  const at = src.indexOf(start);
  return src.slice(at, src.indexOf('\n};', at) > 0 ? Math.min(...['\n};', '\n];']
    .map((e) => src.indexOf(e, at)).filter((i) => i > 0)) : undefined);
};
const blockTitles = strings(table('const BLOCKS =')).filter((s) => s.key === 'title').map((s) => s.text);
const accountTypes = [...table('const ACCOUNT_TYPES =').matchAll(/\['\w+', '([^']+)'/g)].map((m) => m[1]);
blockTitles.forEach((x) => used.set(x, 'BLOCKS'));
accountTypes.forEach((x) => used.set(x, 'ACCOUNT_TYPES'));
[...html.matchAll(/data-i18n(?:-label)?="([^"]+)"/g)].forEach((m) => used.set(m[1], 'index.html'));
['Expense Tracker', 'Expenses|app name'].forEach((x) => used.set(x, 'applyLanguage'));

console.log('every text has its Italian');
ok('found the texts (' + used.size + ')', used.size > 1000 && blockTitles.length > 10 && accountTypes.length > 3,
  { used: used.size, blockTitles, accountTypes });
const untranslated = [...used].filter(([k]) => !Object.prototype.hasOwnProperty.call(IT, k)).map(([k, at]) => at + ' ' + k);
ok('no key without an Italian entry', !untranslated.length, untranslated);
const unusedKeys = Object.keys(IT).filter((k) => !used.has(k));
ok('no Italian entry that nothing uses', !unusedKeys.length, unusedKeys);
ok('no key is a sentence cut in pieces', !glued.length, glued);
const names = (s) => [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort().join();
// "Il suo movimento passerà a…": where there is one, Italian may leave the number out
const sameParams = (k, v) => names(k) === names(v) ||
  (singular.has(k) && names(k.replace(/\{n\}/g, '')) === names(v));
const badParams = Object.entries(IT).filter(([k, v]) => !sameParams(k, v)).map(([k, v]) => k + ' → ' + v);
ok('the {params} are the same on both sides', !badParams.length, badParams);
const tags = (s) => [...s.matchAll(/<[^>]+>/g)].map((m) => m[0]).sort().join('');
const badTags = Object.entries(IT).filter(([k, v]) => tags(k) !== tags(v)).map(([k]) => k);
ok('and so are the tags', !badTags.length, badTags);
const blank = Object.entries(IT).filter(([, v]) => !v.trim()).map(([k]) => k);
ok('no empty translation', !blank.length, blank);

/* tr() given something other than a text: only where a table's labels are drawn. */
const dynamic = [];
for (const f of code) {
  const text = read(f);
  for (const m of text.matchAll(/\btr\((?!\s*['"`])/g)) dynamic.push(f + ' ' + text.slice(m.index, m.index + 24));
}
ok('tr() gets a text, or a label from a known table', dynamic.length === 2 &&
  dynamic.every((d) => /blocks\.js tr\(def\.title|accounts\.js tr\(\(ACCOUNT_TYPES/.test(d)), dynamic);

/* ---------- nothing left in English ---------- */
const QUIET_KEYS = new Set(['class', 'style', 'type', 'id', 'autocomplete', 'autocapitalize', 'autocorrect',
  'inputmode', 'spellcheck', 'd', 'viewBox', 'weekday', 'day', 'month', 'year', 'href', 'accept', 'rel',
  'for', 'role', 'pattern', 'enterkeyhint', 'light', 'dark', 'currency', 'kdf', 'hash']);
const QUIET_CALLS = new Set(['$', '$$', 'querySelector', 'querySelectorAll', 'closest', 'addEventListener',
  'removeEventListener', 'createElement', 'createElementNS', 'setMeta', 'matches', 'matchMedia', 'warn', 'RegExp',
  'setProperty', 'test', 'add', 'remove', 'toggle', 'contains', 'startsWith', 'endsWith', 'replace', 'split',
  'join', 'getElementById', 'setAttribute', 'put', 'del', 'bulkPut', 'bulkDel', 'normalize', 'pickFile',
  'toLocaleDateString', 'toLocaleString', 'toLocaleTimeString', 'importKey', 'has', 'includes', 'Error',
  'saveFile', 'exportName', 'register', 'catFor']);
const SHOWN_KEYS = ['text', 'html', 'placeholder', 'title', 'label', 'hint', 'aria-label', 'sub', 'desc'];
/** Looks like words for a person, and isn't inside tr() or trn(). */
const looksShown = (s) => {
  if (isKey(s) || QUIET_KEYS.has(s.key) || QUIET_CALLS.has(s.call) || s.text === 'use strict') return false;
  if (s.call === 'el' && s.arg === 0) return false;
  if ([s.prev, s.next].some((x) => ['===', '!==', '==', '!='].includes(x)) || s.prev === 'case') return false;
  if (s.prev === '[' && s.next === ']') return false;
  const words = s.text.replace(/<[^>]*>?/g, ' ').replace(/^[^<]*>/, ' ').replace(/&\w+;/g, ' ');
  if (!/[A-Za-z]{2,}/.test(words)) return false;
  // one lowercase word is an id or a stored value, unless it lands in a label
  return !/^[a-z0-9_.:-]+$/.test(s.text) || s.glued || SHOWN_KEYS.includes(s.key);
};
/* What looks like words but isn't shown, or is the same in every language. */
const FINE = [
  /^[a-z]+[A-Z]\w*$/,                                     // accountId, tripSettings
  /^(translate[XY]\(.*|px\)|px|transform .*|background:|color-mix\(.*|%, transparent\)|var\(--.*)$/,
  /^(https?:|\.\/|\?action=|\.json|data:|image\/|application\/|0 auto)/,
  /^ ?(active( exp| inc)?|pos|neutral|refund|struck)$/,    // class names
  /^(csv|cat|new|expense|income|id|grid|year|sheet|expense-tracker)[:-]$/,
  /^(it-IT|English|Italiano|EUR|XXX| KB|regex|buddybank)$/
];
const NOT_SHOWN = {
  'js/util.js': /./, 'js/charts.js': /./, 'js/xlsx.js': /./, 'js/csv.js': /./,   // libraries: no texts of their own
  'js/detect.js': /./, 'js/wallet.js': /./, 'js/notify.js': /./,                 // the parsers' word lists
  'js/db.js': /^[A-Z0-9 ]+$|^idb|^no indexedDB/,                                 // merchants in the starter rules
  'js/app/merchants.js': /^[A-Z]+$/,
  'js/app/core/blocks.js': new RegExp('^(' + blockTitles.map((x) => x.replace(/[/()]/g, '\\$&')).join('|') + ')$'),
  'js/app/views/accounts.js': new RegExp('^(' + accountTypes.join('|') + ')$'),
  'js/app/categories.js': /^senza categoria$/,                                   // read from files
  'js/app/data/grid-import.js': /^(spesa alimentare|pranzi e cene|cene fuori|spese mediche|farmacia e salute|busta paga|spese varie)$/,
  'js/app/data/csv-wizard.js': /^\.csv,/, 'js/app/plan.js': /^\.csv,/,
  'js/app/data/encryption.js': /^(PBKDF2|AES-GCM|SHA-256|PBKDF2-SHA256)$/,
  // Exported files keep their English headers in both languages, so they import back
  'js/app/data/backup.js': /^(Date|Type|Amount|Category|Account|Note)$/,
  'js/app/views/stats-year.js': /^(Group|Total|Average|Uncategorized|Expenses|Income)$/
};
const bare = (list) => list.filter((s) => looksShown(s) && !FINE.some((re) => re.test(s.text)) &&
  !(NOT_SHOWN[s.f] || /(?!)/).test(s.text)).map((s) => s.at + ' ' + s.text);
console.log('nothing left in English');
ok('every text on screen goes through tr() or trn()', !bare(found).length, bare(found));
{
  const sees = (js) => bare(strings(js).map((s) => ({ ...s, f: 'x.js', at: 'x' }))).length;
  ok('the check does notice a bare label, toast, sentence piece and template',
    sees("el('p', { text: 'No trips yet' })") && sees("toast('Saved')") && sees("x = n + ' days left'") &&
    sees('y = `${n} days left`') && sees("el('b', { text: 'soon' })"));
  ok('and leaves classes and ids alone', !sees("el('p', { class: 'muted small' }); show('accounts')"));
}
const pageTexts = [...html.replace(/<(script|style|title)[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '')
  .matchAll(/<(\w+)([^>]*)>([^<]*[A-Za-z]{2,}[^<]*)</g)].filter((m) => !/data-i18n=/.test(m[2])).map((m) => m[3].trim());
ok('index.html: every text has data-i18n', !pageTexts.length, pageTexts);
const pageLabels = [...html.matchAll(/<\w+[^>]*aria-label=[^>]*>/g)].filter((m) => !/data-i18n-label=/.test(m[0])).map((m) => m[0]);
ok('index.html: every aria-label has data-i18n-label', !pageLabels.length, pageLabels);

/* ---------- stored values are never translated ----------
   These words are both a label and something saved: type: tr('expense') would store
   "spesa" and lose the transaction. */
console.log('stored values');
const STORED = ['expense', 'income', 'transfer', 'blue', 'green', 'magenta', 'yellow', 'aqua', 'orange',
  'violet', 'red', 'monthly', 'payment', 'daily', 'all', 'balances'];
const stored = [];
for (const f of code) {
  const text = read(f);
  for (const m of text.matchAll(/(\w+)(?:: | = |\()tr\('([a-z]+)'\)/g)) {
    if (STORED.includes(m[2]) && m[1] !== m[2]) stored.push(f + ':' + lineOf(text, m.index) + ' ' + m[0]);
  }
  for (const m of text.matchAll(/\[tr\('([a-z]+)'\)/g)) if (STORED.includes(m[1])) stored.push(f + ' ' + m[0]);
}
ok('no type, color or mode goes through tr()', !stored.length, stored);

/* ---------- the two categories the app uses ---------- */
const block = (name) => {
  let i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('no function ' + name);
  if (src.slice(i - 6, i) === 'async ') i -= 6;
  let depth = 0;
  for (let j = src.indexOf('{', i); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}' && --depth === 0) return src.slice(i, j + 1);
  }
};
const roleSrc = src.slice(src.indexOf('const roleCat ='), src.indexOf('/** Where imported rows wait'));
const world = (categories, language) => {
  const { I18N, tr, trn } = engine({ language });
  I18N.IT = IT; I18N.use('auto');
  let n = 0;
  const applied = [];
  const DB = {
    state: { categories, accounts: [], transactions: [], rules: [], presets: [], meta: {} },
    async put(store, o) { if (!o.id) o.id = 'n' + (++n); await DB.bulkPut(store, [o]); return o; },
    async bulkPut(store, l) {
      for (const o of l) {
        if (!o.id) o.id = 'n' + (++n);
        const at = DB.state[store].findIndex((x) => x.id === o.id);
        if (at < 0) DB.state[store].push(o); else DB.state[store][at] = o;
      }
    },
    async setMeta(k, v) { DB.state.meta[k] = v; },
    async replaceAll(d) { Object.assign(DB.state, JSON.parse(JSON.stringify(d))); }
  };
  const U = { uid: () => 'u' + (++n), PALETTE_ORDER: ['blue', 'green'] };
  const ctx = vm.createContext({ DB, U, tr, trn, console, applyLanguage: (l) => applied.push(l), repairAfterwards: async () => {},
    bumpChanges: async () => {}, categoryGroups: () => DB.state.meta.categoryGroups || [] });
  const synonyms = src.slice(src.indexOf('const GRID_SYNONYMS ='), src.indexOf('/** URL-ish form'));
  const backupMeta = src.slice(src.indexOf('const BACKUP_VERSION ='), src.indexOf('/* About this device.'));
  vm.runInContext([roleSrc, backupMeta, block('ensureUncategorized'), block('buildBackupPayload'), block('restoreAll'),
    block('mergeTrips'), block('mergeBackup'), block('catKey'), block('catEmojiFor'), block('planImportCategories'), synonyms,
    block('gridMatchCategory'),
    'globalThis.api = { roleCat, builtinRole, tagBuiltinCategories, ensureUncategorized, buildBackupPayload,' +
    ' restoreAll, mergeBackup, planImportCategories, gridMatchCategory };'].join('\n'), ctx);
  return { DB, applied, api: ctx.api };
};
const C = (id, name, role) => ({ id, name, icon: '📦', color: 'blue', ...(role ? { role } : {}) });

(async () => {
  console.log('"Other" and "Uncategorized", whatever they are called');
  {
    const { DB, api } = world([C('a', 'Groceries'), C('b', 'Other'), C('c', 'Uncategorized')], 'it-IT');
    await api.tagBuiltinCategories();
    ok('data from before: both are recognised by name', api.roleCat('other').id === 'b' && api.roleCat('uncategorized').id === 'c');
    ok('… and keep their names on an Italian phone', DB.state.categories.map((c) => c.name).join() === 'Groceries,Other,Uncategorized');
    ok('no second one is made', (await api.ensureUncategorized()).id === 'c' && DB.state.categories.length === 3);
    DB.state.categories[1] = { ...DB.state.categories[1], name: 'Varie' };
    await api.tagBuiltinCategories();
    ok('renamed, it is still the one', api.roleCat('other').id === 'b' && api.roleCat('other').name === 'Varie');
    DB.state.categories.push(C('d', 'Other'));
    await api.tagBuiltinCategories();
    ok('a new "Other" next to it is just a category', !DB.state.categories[3].role);
  }
  {
    const { DB, api } = world([C('a', 'Spesa')], 'it-IT');
    const c = await api.ensureUncategorized();
    ok('made in Italian when first needed', c.name === 'Senza categoria' && c.role === 'uncategorized' && c.color === 'blue', c);
    ok('made once', (await api.ensureUncategorized()).id === c.id && DB.state.categories.length === 2);
  }

  console.log('files in either language');
  {
    const { DB, api } = world([C('b', 'Altro', 'other'), C('c', 'Senza categoria', 'uncategorized'), C('s', 'Supermercato')], 'it-IT');
    const p = api.planImportCategories(['Other', 'uncategorized', 'altro', 'Nuova'], DB.state.categories);
    ok('a CSV exported in English finds the Italian ones', p.existing.get('other') === 'b' && p.existing.get('uncategorized') === 'c' &&
      p.existing.get('altro') === 'b' && p.fresh.map((f) => f.name).join() === 'Nuova', [...p.existing]);
    ok('a year exported in English too', (api.gridMatchCategory('Uncategorized', DB.state.categories) || {}).id === 'c' &&
      (api.gridMatchCategory('Groceries', DB.state.categories) || {}).id === 's');
    const en = world([C('b', 'Other', 'other'), C('x', 'Altro')], 'en-GB');
    ok('an exact name still comes first', en.api.planImportCategories(['Altro'], en.DB.state.categories).existing.get('altro') === 'x');
  }

  console.log('the language in backups');
  {
    const w = world([C('b', 'Altro', 'other')], 'it-IT');
    w.DB.state.meta.language = 'it';
    const payload = JSON.parse(JSON.stringify(w.api.buildBackupPayload()));
    ok('is in the backup', payload.meta.language === 'it');
    const other = world([C('z', 'Other', 'other')], 'en-GB');
    await other.api.restoreAll(payload);
    ok('a restore brings it', other.DB.state.meta.language === 'it' && other.applied.pop() === 'it');
    const old = world([], 'en-GB');
    old.DB.state.meta.language = 'it';
    await old.api.restoreAll({ categories: [], meta: {} });
    ok('a backup from before leaves your choice alone', old.DB.state.meta.language === 'it' && old.applied.pop() === 'it');
  }
  {
    const payload = { accounts: [], transactions: [{ id: 't', date: '2026-01-02', amount: 3, type: 'expense', categoryId: 'o', note: 'x' }],
      rules: [], presets: [], categories: [C('o', 'Other'), C('u', 'Uncategorized')], meta: { language: 'en' } };
    const w = world([C('b', 'Altro', 'other')], 'it-IT');
    w.DB.dupKey = () => 'k'; w.DB.dupMatcher = () => ({ take: () => null, use() {} });
    w.DB.state.meta.language = 'it';
    let err = null;
    try { await w.api.mergeBackup(payload); } catch (e) { err = e.message; }
    ok('merging an old English backup: its "Other" joins your "Altro"', !err && w.DB.state.categories.filter((c) => c.role === 'other').length === 1 &&
      (w.DB.state.transactions[0] || {}).categoryId === 'b', err || w.DB.state.categories);
    ok('… its "Uncategorized" keeps its name and its job', (w.api.roleCat('uncategorized') || {}).name === 'Uncategorized');
    ok('… and your language stays', w.DB.state.meta.language === 'it');
  }

  if (fails) { console.log(fails + ' failed'); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
