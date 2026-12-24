/* The app is many plain scripts sharing one global scope (see js/app/core/state.js).
   That brings failure modes `node --check` can't see, file by file:
     · two files declaring the same top-level name — a SyntaxError at load;
     · a file using another file's const at load time, before that file has run;
     · a script missing from sw.js — fine online, broken offline.
   So: load every <script> from index.html, in order, into ONE context (as the browser
   does), and compare the list against the service worker's. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const { ROOT, scripts } = require('./app-source');

let fails = 0;
const ok = (n, c, extra) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
};

console.log('index.html');
const missingOnDisk = scripts.filter((s) => !fs.existsSync(path.join(ROOT, s)));
ok('every script exists', !missingOnDisk.length, missingOnDisk);
ok('boot.js loads last', scripts[scripts.length - 1] === 'js/app/boot.js', scripts.slice(-1));
ok('no script listed twice', new Set(scripts).size === scripts.length);

console.log('the page runs its own files and nothing else');
const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const csp = Object.fromEntries(((page.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)"/) || [])[1] || '')
  .split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...from]) => [name, from.join(' ')]));
ok('it has a policy', csp['default-src'] === "'none'", csp);
const cspAt = page.indexOf('Content-Security-Policy');
ok('before anything it could apply to', cspAt > 0 && cspAt < page.search(/<(link|script|style|body)\b/), cspAt);
ok('scripts only from here, never inline', csp['script-src'] === "'self'", csp['script-src']);
ok('data can’t be sent anywhere', csp['connect-src'] === "'self'" && csp['form-action'] === "'none'" && !/https?:|\*/.test(JSON.stringify(csp)), csp);
/* After a policy the browser stops looking ahead in the page: plain scripts are fetched one
   at a time, each waiting for the one before. `defer` asks for all of them at once, and
   still runs them in order. */
const waiting = (page.match(/<script\b[^>]*>/g) || []).filter((t) => !/\sdefer\b/.test(t));
ok('all scripts are fetched together', !waiting.length, waiting.length + ' one at a time');
const code = page + scripts.map((s) => fs.readFileSync(path.join(ROOT, s), 'utf8')).join('\n');
const blocked = (code.match(/<script(?![^>]*\bsrc=)[^>]*>|<[a-z][^>]*\son[a-z]+\s*=|\beval\(|new Function\(|javascript:/g) || []);
ok('and nothing here needs what it forbids', !blocked.length, blocked);

console.log('everyone can use it');
ok('the page can be enlarged', !/user-scalable|maximum-scale/.test(page));
ok('there’s a place where messages are read out', /<div id="toast"[^>]*role="status"/.test(page));
const css = fs.readFileSync(path.join(ROOT, 'css/style.css'), 'utf8');
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };
const themes = css.split('@media (prefers-color-scheme: dark)').slice(0, 2).map((t) => (n) => t.match(new RegExp('--' + n + ': (#[0-9a-f]{6})'))[1]);
for (const [name, theme] of [['light', themes[0]], ['dark', themes[1]]]) {
  const worst = Math.min(...['page', 'surface', 'surface-2'].map((bg) => contrast(theme('muted'), theme(bg))));
  ok('small gray text can be read, ' + name, worst >= 4.5, worst.toFixed(2));
}

console.log('sw.js');
const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
const assets = [...sw.matchAll(/'\.\/([^']+)'/g)].map((m) => m[1]);
const uncached = scripts.filter((s) => !assets.includes(s));
ok('every script is cached for offline', !uncached.length, uncached);
const stale = assets.filter((a) => a.endsWith('.js') && !scripts.includes(a));
ok('no cached script that the page no longer loads', !stale.length, stale);

console.log('loading in one shared scope');
const listeners = [];
const ctx = vm.createContext({
  console, Intl, Date, Math, Number, String, Array, Object, JSON, Map, Set, Promise,
  setTimeout, clearTimeout, crypto: { randomUUID: () => 'x' },
  window: { matchMedia: () => ({ matches: false }), addEventListener() {} },
  document: { addEventListener: (type, fn) => listeners.push(type),
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {} }),
    querySelector: () => null, body: {} },
  navigator: {}, location: { search: '' }
});
let loaded = 0;
for (const s of scripts) {
  try {
    new vm.Script(fs.readFileSync(path.join(ROOT, s), 'utf8'), { filename: s }).runInContext(ctx);
    loaded++;
  } catch (e) {
    ok(s + ' loads', false, e.message);
  }
}
ok('all ' + scripts.length + ' scripts load without throwing', loaded === scripts.length);
ok('boot waits for DOMContentLoaded', listeners.includes('DOMContentLoaded'), listeners);
ok('boot is reachable from the shared scope', vm.runInContext('typeof boot', ctx) === 'function');

if (fails) { console.log(fails + ' failed'); process.exit(1); }
