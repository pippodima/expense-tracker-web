/* The DOM's own append() prints a null as the text "null" (el() drops it instead).
   This reads every append/prepend/replaceChildren call in js/app/ and fails on a direct
   argument that can be null: `cond ? node : null`, or a variable declared `let x = null`. */
const fs = require('fs');
const path = require('path');
const APP = path.resolve(__dirname, '..', 'js', 'app');

const files = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? files(path.join(dir, e.name)) : e.name.endsWith('.js') ? [path.join(dir, e.name)] : []);

/** The top-level arguments of the call whose "(" ends just before `i`. */
function argsAt(s, i) {
  const args = [];
  let depth = 0, quote = null, arg = '';
  for (; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      arg += c;
      if (c === '\\') arg += s[++i];
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '/' && s[i + 1] === '/') { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c)) { if (!depth) break; depth--; }
    else if (c === ',' && !depth) { args.push(arg.trim()); arg = ''; continue; }
    arg += c;
  }
  return args.concat(arg.trim());
}

function nullArgs(src) {
  const bad = [];
  for (const m of src.matchAll(/\.(?:append|prepend|replaceChildren)\(/g)) {
    for (const a of argsAt(src, m.index + m[0].length)) {
      const startsNull = /^\w+$/.test(a) && new RegExp('\\blet ' + a + ' = null;').test(src);
      if (startsNull || /:\s*(?:null|undefined)$/.test(a)) {
        bad.push({ line: src.slice(0, m.index).split('\n').length, arg: a.replace(/\s+/g, ' ').slice(0, 60) });
      }
    }
  }
  return bad;
}

let fails = 0;
const ok = (label, cond, got) => {
  if (cond) console.log('  ✓ ' + label);
  else { fails++; console.log('  ✗ ' + label + (got !== undefined ? ' — got ' + JSON.stringify(got) : '')); }
};

// The check itself: what it must catch, and what it must leave alone
ok('catches a ternary that ends in null', nullArgs("b.append(x, on ? el('p', { a: 1 }) : null);").length === 1);
ok('catches a variable that starts null', nullArgs('let block = null;\nb.append(save, block);').length === 1);
ok('leaves nulls inside el() alone', nullArgs("b.append(el('p', {}, [on ? x : null]));").length === 0);
ok('leaves a guarded variable alone', nullArgs("let block = null;\nb.append(block || '');").length === 0);

const found = files(APP).flatMap((f) => nullArgs(fs.readFileSync(f, 'utf8'))
  .map((b) => path.relative(APP, f) + ':' + b.line + ' ' + b.arg));
ok('no append() in js/app/ can print "null"', !found.length, found);

process.exit(fails ? 1 : 0);
