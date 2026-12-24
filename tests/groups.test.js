/* Category groups (js/app/groups.js) are opt-in: with none in use nothing may look
   different. Runs the real hasGroups / groupOf / groupSections, the backup payload,
   and mergeBackup's group handling. */
const vm = require('vm');
const { lang } = require('./app-source');
const { src } = require('./app-source');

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

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? '  — got ' + JSON.stringify(got) : '')); }
};

function world(cats, groups, txs) {
  let seq = 0;
  const DB = {
    state: { categories: cats, accounts: [], rules: [], presets: [], transactions: txs || [],
      meta: groups ? { categoryGroups: groups } : {} },
    dupKey: (d, s, n) => d + '|' + s.toFixed(2) + '|' + String(n || '').toLowerCase(),
    dupMatcher: () => ({ take: () => null, use() {} }),
    async put(store, o) {
      if (!o.id) o.id = 'n' + (++seq);
      const list = this.state[store];
      const i = list.findIndex((x) => x.id === o.id);
      if (i >= 0) list[i] = o; else list.push(o);
      return o;
    },
    async bulkPut(store, l) { for (const o of l) await this.put(store, o); },
    async setMeta(k, v) { this.state.meta[k] = v; }
  };
  const ctx = vm.createContext({ ...lang, console, Map, Set, Array, Object, String, Date, DB,
    U: { uid: () => 'g' + (++seq) }, bumpChanges: async () => {} });
  vm.runInContext([
    line('const categoryGroups ='), extract('groupById'), line('const groupOf ='),
    extract('hasGroups'), extract('groupSections'),
    src.slice(src.indexOf('const BACKUP_VERSION ='), src.indexOf('/* About this device.')),
    extract('buildBackupPayload'), extract('mergeTrips'), 'async ' + extract('mergeBackup'),
    'globalThis.api = { hasGroups, groupOf, groupSections, buildBackupPayload, mergeBackup };'
  ].join('\n'), ctx);
  return { api: ctx.api, DB };
}

const CASA = { id: 'gc', name: 'Casa', icon: '🏠', color: 'yellow' };
const AUTO = { id: 'ga', name: 'Auto', icon: '🚗', color: 'blue' };
const cats = () => [
  { id: 'c1', name: 'Affitto', icon: '🏠', color: 'yellow' },
  { id: 'c2', name: 'Condominio', icon: '🏢', color: 'yellow' },
  { id: 'c3', name: 'Benzina', icon: '⛽', color: 'blue' },
  { id: 'c4', name: 'Groceries', icon: '🛒', color: 'green' }
];

console.log('opt-in: nothing in use, nothing different');
{
  ok('no groups at all', world(cats()).api.hasGroups() === false);
  ok('groups defined but no category in one', world(cats(), [CASA]).api.hasGroups() === false);
  const stale = cats(); stale[0].groupId = 'deleted';
  ok('a category pointing at a deleted group doesn\'t count', world(stale, [CASA]).api.hasGroups() === false);
  ok('...and has no group', world(stale, [CASA]).api.groupOf(stale[0]) === null);
}

console.log('in use');
{
  const c = cats(); c[0].groupId = 'gc'; c[1].groupId = 'gc'; c[2].groupId = 'ga';
  const { api } = world(c, [AUTO, CASA]);
  ok('hasGroups once a category is in one', api.hasGroups() === true);
  const secs = api.groupSections(c);
  ok('sections follow the group order, ungrouped last',
    secs.map((s) => s.group ? s.group.name : '—').join(',') === 'Auto,Casa,—',
    secs.map((s) => s.group ? s.group.name : '—'));
  ok('each section holds its categories', secs[1].cats.map((x) => x.name).join(',') === 'Affitto,Condominio');
  const withEmpty = world(c, [AUTO, CASA, { id: 'gx', name: 'Empty' }]).api;
  ok('empty groups hidden by default', withEmpty.groupSections(c).length === 3);
  ok('...shown when asked', withEmpty.groupSections(c, true).length === 4);
}

console.log('backup');
{
  const { api } = world(cats(), [CASA]);
  const p = api.buildBackupPayload();
  ok('groups travel in the backup', p.meta.categoryGroups && p.meta.categoryGroups[0].name === 'Casa');
  ok('no groups: the key is null, as before', world(cats()).api.buildBackupPayload().meta.categoryGroups === null);
}

console.log('merge');
(async () => {
  {
    // This device: no groups. Backup: Casa holding Affitto (exists here) and Mutuo (new).
    const { api, DB } = world(cats());
    await api.mergeBackup({
      categories: [{ id: 'b1', name: 'Affitto', groupId: 'bg' }, { id: 'b2', name: 'Mutuo', groupId: 'bg' }],
      meta: { categoryGroups: [{ id: 'bg', name: 'Casa', icon: '🏠', color: 'yellow' }] }
    });
    const g = DB.state.meta.categoryGroups;
    ok('the group arrives with a new id', g && g.length === 1 && g[0].name === 'Casa' && g[0].id !== 'bg', g);
    const mutuo = DB.state.categories.find((c) => c.name === 'Mutuo');
    ok('a new category joins it', mutuo && mutuo.groupId === g[0].id, mutuo);
    const affitto = DB.state.categories.find((c) => c.name === 'Affitto');
    ok('an existing ungrouped category joins it too', affitto.groupId === g[0].id, affitto);
  }
  {
    // This device already has Casa (other id) and Affitto in Auto, oddly.
    const c = cats(); c[0].groupId = 'ga';
    const { api, DB } = world(c, [CASA, AUTO]);
    await api.mergeBackup({
      categories: [{ id: 'b1', name: 'Affitto', groupId: 'bg' }, { id: 'b2', name: 'Mutuo', groupId: 'bg' }],
      meta: { categoryGroups: [{ id: 'bg', name: 'casa', icon: '🏠', color: 'yellow' }] }
    });
    ok('a group matched by name isn\'t duplicated', DB.state.meta.categoryGroups.length === 2);
    ok('the new category joins the existing Casa',
      DB.state.categories.find((x) => x.name === 'Mutuo').groupId === 'gc');
    ok('a category grouped here keeps its group',
      DB.state.categories.find((x) => x.name === 'Affitto').groupId === 'ga');
  }
  {
    const { api, DB } = world(cats());
    await api.mergeBackup({ categories: [{ id: 'b1', name: 'Mutuo' }], meta: {} });
    ok('a backup without groups adds none', !DB.state.meta.categoryGroups);
  }
  console.log('\n' + (fails ? fails + ' FAILED' : 'all checks passed'));
  process.exit(fails ? 1 : 0);
})();
