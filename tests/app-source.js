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
                  any test that runs them needs it. The context must provide DB, Map, Set. */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script\s+src="([^"]+)"/g)].map((m) => m[1]);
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

module.exports = { ROOT, src, files, scripts, refundCore };
