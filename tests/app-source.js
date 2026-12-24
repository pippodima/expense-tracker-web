/* The app's source, as the browser sees it: every <script> under js/app/ in
   index.html, in load order, joined into one string. The files share one global
   scope at runtime, so tests extract functions from this text exactly as they did
   when it was a single js/app.js.

     const { src, files, scripts } = require('./app-source');
       src      — the joined js/app/ source
       files    — js/app/ paths, in load order
       scripts  — every local <script src> in index.html, in load order
       refundCore — the real ledger() and its helpers (js/app/refunds.js), ready to
                  run in a vm context. Stats, budgets and trips all read ledger(), so
                  any test that runs them needs it. The context must provide DB, Map, Set.
       lang     — tr() and trn() from js/i18n.js, in English: spread it into the context of
                  any function that shows text. Also builtinRole(), which knows "Other" and
                  "Uncategorized" in both languages. The tests all read the app in English;
                  i18n.test.js covers the Italian. */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map((m) => m[1]);
const files = scripts.filter((s) => s.startsWith('js/app/'));
if (!files.length) throw new Error('no js/app/ scripts found in index.html');

const src = files.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n\n');

function extractFn(name) {
  const start = src.indexOf('function ' + name + '(');
  if (start < 0) throw new Error('not found: ' + name);
  let depth = 0;
  for (let j = src.indexOf('{', start); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(start, j + 1); }
  }
  throw new Error('unbalanced: ' + name);
}
const lineOf = (prefix) => {
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('not found: ' + prefix);
  return src.slice(i, src.indexOf('\n', i));
};
const refundCore = [
  lineOf('const centsRound ='),
  extractFn('linkedRefundTarget'), extractFn('refundLinks'), extractFn('ledger'), extractFn('rawTx')
].join('\n');

const langCtx = vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/i18n.js'), 'utf8') +
  '\nglobalThis.lang = { I18N, tr, trn };', langCtx);
const builtins = src.slice(src.indexOf('const BUILTIN_NAMES ='), src.indexOf('/** Data from before roles existed'));
vm.runInContext(builtins + '\nglobalThis.builtins = { BUILTIN_NAMES, builtinRole };', langCtx);
const lang = { ...langCtx.lang, applyLanguage() {}, ...langCtx.builtins };

module.exports = { ROOT, src, files, scripts, refundCore, lang };
