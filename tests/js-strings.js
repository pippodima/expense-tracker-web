/* A small JavaScript reader for i18n.test.js: it finds every string the source contains
   and what surrounds it, so the test can tell a translated label from a CSS class.
   No dependencies, like the app; it understands the subset of syntax the app uses
   (strings, nested template literals, comments, regex literals).

     strings(src) → [{ start, end, text, glued, tpl, call, arg, key, prev, next }]
       text   — the decoded string; pieces joined with + ('a ' + 'b') are one entry
       glued  — a + joins it to something that isn't a string, so it is part of a sentence
       tpl    — it is one fixed piece of a template literal that has ${…} in it
       call   — name of the function whose argument it is, '' when it isn't one
       arg    — which argument (0-based)
       key    — the object key it is the value of ('text', 'class', …), if any, also through
                brackets that only group: class: 'a' + (on ? ' b' : '')
       prev, next — the neighbouring tokens */
'use strict';

const REGEX_AFTER = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new',
  'else', 'do', 'await', 'yield']);

function decode(raw) {
  return raw.replace(/\\(u\{([0-9a-fA-F]+)\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|\r?\n|[\s\S])/g,
    (_, all, a, b, c) => {
      if (a || b || c) return String.fromCodePoint(parseInt(a || b || c, 16));
      if (all === 'n') return '\n';
      if (all === 't') return '\t';
      if (all === 'r') return '\r';
      if (/^\r?\n$/.test(all)) return '';
      return all;
    });
}

/** Flat token list. A template with ${…} becomes: tplStart, piece, …tokens…, piece, tplEnd. */
function tokenize(src) {
  const out = [];
  const tplDepth = [];          // brace depth at which each open ${ closes
  let depth = 0, i = 0;
  const push = (type, start, end, text) => out.push({ type, start, end, text });
  const readPiece = (from) => { // from just after ` or }, to ` or ${
    let j = from;
    while (j < src.length && src[j] !== '`' && !(src[j] === '$' && src[j + 1] === '{')) {
      j += src[j] === '\\' ? 2 : 1;
    }
    return j;
  };
  const template = (from, first) => {
    const j = readPiece(from);
    if (first && src[j] === '`') { push('str', from - 1, j + 1, decode(src.slice(from, j))); return j + 1; }
    if (first) push('tplStart', from - 1, from, '`');
    push('piece', from, j, decode(src.slice(from, j)));
    if (src[j] === '`') { push('tplEnd', j, j + 1, '`'); return j + 1; }
    tplDepth.push(depth);
    push('punct', j, j + 2, '${');
    return j + 2;
  };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      while (src[j] !== c) j += src[j] === '\\' ? 2 : 1;
      push('str', i, j + 1, decode(src.slice(i + 1, j)));
      i = j + 1; continue;
    }
    if (c === '`') { i = template(i + 1, true); continue; }
    if (c === '}' && tplDepth.length && tplDepth[tplDepth.length - 1] === depth) {
      tplDepth.pop(); push('punct', i, i + 1, '$}');
      i = template(i + 1, false); continue;
    }
    if (c === '/') {
      const p = out[out.length - 1];
      const regex = !p || (p.type === 'punct' && !/^[)\]}]$/.test(p.text)) ||
        (p.type === 'word' && REGEX_AFTER.has(p.text));
      if (regex) {
        let j = i + 1, inClass = false;
        while (src[j] !== '/' || inClass) {
          if (src[j] === '\\') j++;
          else if (src[j] === '[') inClass = true;
          else if (src[j] === ']') inClass = false;
          j++;
        }
        j++;
        while (/[a-z]/.test(src[j] || '')) j++;
        push('regex', i, j, src.slice(i, j)); i = j; continue;
      }
    }
    const w = /^[\w$]+/.exec(src.slice(i, i + 80));
    if (w) { push('word', i, i + w[0].length, w[0]); i += w[0].length; continue; }
    const op = /^(=>|===|!==|==|!=|&&|\|\||\?\?|\+=|\+\+|\.\.\.)/.exec(src.slice(i, i + 3));
    const text = op ? op[0] : c;
    if (text === '{') depth++;
    if (text === '}') depth--;
    push('punct', i, i + text.length, text);
    i += text.length;
  }
  return out;
}

function strings(src) {
  const toks = tokenize(src);
  const out = [];
  const stack = [];             // open brackets: { open, call, arg, key }
  const top = () => stack[stack.length - 1] || {};
  for (let i = 0; i < toks.length; i++) {
    const k = toks[i];
    if (k.type === 'punct') {
      const p = toks[i - 1];
      if (k.text === '(') {
        stack.push({ open: '(', call: p && p.type === 'word' ? p.text : '', arg: 0 });
      } else if (k.text === '[' || k.text === '{' || k.text === '${') {
        stack.push({ open: k.text, call: '', arg: 0, outer: top() });
      } else if (/^([)\]}]|\$\})$/.test(k.text)) stack.pop();
      else if (k.text === ',') { const t = top(); t.arg++; t.key = undefined; }
      else if (k.text === ':' && top().open === '{' && p) {
        if (top().key === undefined) top().key = p.text;
      }
      continue;
    }
    if (k.type !== 'str' && k.type !== 'piece') continue;
    const next = toks[i + 1];
    // An object key, not a value
    if (k.type === 'str' && next && next.text === ':' && top().open === '{' && top().key === undefined &&
        next.type === 'punct' && ['{', ','].includes((toks[i - 1] || {}).text)) continue;
    let j = i, text = k.text;
    if (k.type === 'str') {
      while (toks[j + 1] && toks[j + 1].text === '+' && toks[j + 1].type === 'punct' &&
             toks[j + 2] && toks[j + 2].type === 'str') { j += 2; text += toks[j].text; }
    }
    const before = toks[i - 1] || {}, after = toks[j + 1] || {};
    const plus = (x) => x.type === 'punct' && (x.text === '+' || x.text === '+=');
    const t = top();
    let key;
    for (let n = stack.length - 1; n >= 0; n--) {
      const s = stack[n];
      if (s.open === '{') { key = s.key; break; }
      if (s.open === '(' ? s.call : s.open !== '${') break;
    }
    out.push({
      start: k.start, end: toks[j].end, text, tpl: k.type === 'piece',
      glued: k.type === 'piece' || plus(before) || plus(after),
      call: t.open === '(' ? t.call : '', arg: t.arg || 0, key,
      list: t.open === '[', prev: before.text, prevType: before.type, prev2: (toks[i - 2] || {}).text,
      next: after.text
    });
    i = j;
  }
  return out;
}

module.exports = { strings, tokenize };
