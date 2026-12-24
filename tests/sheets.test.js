/* Bottom sheets vs the keyboard. On an iPhone you lower the keyboard by swiping down
   or by tapping above the sheet, and both used to close the sheet: a fully filled
   "New transaction" was gone the moment you pushed the keyboard away to press Add.
   Runs the real openSheet / enableDragClose / typingIn from js/app/core/sheets.js on
   a fake DOM, plus the rule suggestion in the review queue's assign sheet. */
const vm = require('vm');
const { lang } = require('./app-source');
const { src } = require('./app-source');

function slice(startIdx) {
  let depth = 0;
  for (let j = src.indexOf('{', startIdx); j < src.length; j++) {
    if (src[j] === '{') depth++;
    else if (src[j] === '}') { depth--; if (depth === 0) return src.slice(startIdx, j + 1); }
  }
  throw new Error('unbalanced at ' + startIdx);
}
const fn = (name) => {
  const i = src.indexOf('function ' + name + '(');
  if (i < 0) throw new Error('no function ' + name);
  return slice(i);
};
const line = (prefix) => {
  const i = src.indexOf(prefix);
  if (i < 0) throw new Error('no ' + prefix);
  return src.slice(i, src.indexOf('\n', i));
};

/* ---------- fake DOM: just enough tree, focus and events ---------- */
function makeWorld() {
  const doc = { activeElement: null, listeners: {},
    addEventListener: (t, f) => { doc.listeners[t] = f; }, querySelectorAll: () => doc.page };
  let timers = 0;
  function node(tag, attrs = {}, children = []) {
    const n = {
      attrs, tagName: tag.toUpperCase(), type: attrs.type || '', value: attrs.value, text: attrs.text,
      children: [], parent: null, listeners: {}, style: {}, scrollTop: 0, isContentEditable: false,
      _cls: new Set(String(attrs.class || '').split(' ').filter(Boolean)),
      get classList() {
        const s = n._cls;
        return { add: (c) => s.add(c), remove: (c) => s.delete(c), contains: (c) => s.has(c) };
      },
      append(...cs) {
        cs.flat().forEach((c) => { if (c && typeof c === 'object') { c.parent = n; n.children.push(c); } });
      },
      addEventListener(t, f) { (n.listeners[t] = n.listeners[t] || []).push(f); },
      fire(t, e = {}) {
        (n.listeners[t] || []).forEach((f) => f(Object.assign({ target: n, preventDefault() {} }, e)));
      },
      contains(x) { for (let c = x; c; c = c.parent) if (c === n) return true; return false; },
      all() { return [n, ...n.children.flatMap((c) => c.all())]; },
      querySelector(tagName) { return n.all().slice(1).find((c) => c.tagName === tagName.toUpperCase()) || null; },
      // As in a browser: nothing inside an inert element, or out of the page, takes the focus
      focus() {
        if (!n.isConnected) return;
        for (let c = n; c; c = c.parent) if (c.inert) return;
        doc.activeElement = n;
      },
      get isConnected() { for (let c = n; c; c = c.parent) { if (c.removed) return false; if (c === doc.body) return true; } return false; },
      closest(sel) { for (let c = n; c; c = c.parent) if (sel.split(', ').includes(c.tagName.toLowerCase())) return c; return null; },
      setAttribute(k, v) { attrs[k] = v; },
      blur() { if (doc.activeElement === n) doc.activeElement = doc.body; },
      remove() { n.removed = true; },
      set innerHTML(v) { n.children = []; }
    };
    if (attrs.onclick) n.addEventListener('click', attrs.onclick);
    n.append(children);
    return n;
  }
  doc.body = node('body');
  doc.activeElement = doc.body;
  /* The page under the sheets, with the button that opens one */
  const opener = node('button', { text: 'Open' }), main = node('main', {}, [opener]), nav = node('nav');
  doc.body.append(main, nav);
  doc.page = [main, nav];
  const window = {};
  const ctx = vm.createContext({ ...lang, window, toast() {},
    document: doc, ui: { sheetZ: 50 }, Math, String, Object, Set,
    el: node, requestAnimationFrame: (f) => f(), setTimeout: (f) => { timers++; f(); }
  });
  vm.runInContext([line('const openSheets = '), line('const NO_KEYBOARD = '), fn('typingIn'), fn('lowerKeyboard'),
    fn('enableDragClose'), fn('openSheet'), fn('confirmSheet'), fn('askPassword'),
    ...['onlyTopSheet', 'focusFrom', 'focusBack', 'escCloses'].map(fn)].join('\n') +
    '\nObject.assign(globalThis, { openSheet, confirmSheet, askPassword, escCloses });', ctx);

  /* A "New transaction"-like sheet: a text field, a number field, a checkbox. */
  let note, amount, check;
  const api = ctx.openSheet('New transaction', (body) => {
    note = node('input', { type: 'text' });
    amount = node('input', { type: 'text' });
    check = node('input', { type: 'checkbox' });
    body.append(amount, note, check);
  });
  const [backdrop, sheet] = doc.body.children.slice(-2);
  const open = () => sheet.classList.contains('show') && !sheet.removed;
  const swipe = (target, dy, dx = 0) => {
    sheet.fire('touchstart', { target, touches: [{ clientX: 100, clientY: 300 }] });
    for (let s = 1; s <= 5; s++) {
      sheet.fire('touchmove', { target, touches: [{ clientX: 100 + dx * s / 5, clientY: 300 + dy * s / 5 }] });
    }
    sheet.fire('touchend', { target });
  };
  const esc = (e = {}) => ctx.escCloses(Object.assign({ key: 'Escape' }, e));
  /** Run `f` as the handler of a tap on `target`. Safari gives a tapped button no focus. */
  const tap = (target, f) => { window.event = { type: 'click', detail: 1, target }; const r = f(); window.event = undefined; return r; };
  const tapBackdrop = () => { backdrop.fire('pointerdown'); backdrop.fire('click'); };
  /* What a question answers when it's left in one of the ways a sheet can be left */
  const ask = async (leave, question = () => ctx.confirmSheet('Sure?', 'Yes', true)) => {
    let answer = 'none';
    question().then((v) => { answer = v; });
    const [back, sh] = doc.body.children.slice(-2);
    const press = (text) => sh.all().find((c) => c.tagName === 'BUTTON' && c.text === text).fire('click');
    leave({ press, back, esc, fields: sh.all().filter((c) => c.tagName === 'INPUT'), swipe: () => {
      sh.fire('touchstart', { touches: [{ clientX: 100, clientY: 300 }] });
      for (let i = 1; i <= 5; i++) sh.fire('touchmove', { touches: [{ clientX: 100, clientY: 300 + 40 * i }] });
      sh.fire('touchend');
    } });
    await new Promise((r) => setImmediate(r));
    return answer;
  };
  return { ctx, ask, esc, tap, opener, main, nav, node, top: () => doc.body.children[doc.body.children.length - 1], closed: () => timers, doc, api, note, amount, check, sheet, backdrop, open, swipe, tapBackdrop,
    closeBtn: sheet.all().find((c) => c.tagName === 'BUTTON' && c.text === 'Close') };
}

let fails = 0;
const ok = (n, c, extra) => {
  if (c) console.log('  ✓ ' + n);
  else { fails++; console.log('  ✗ ' + n + (extra !== undefined ? ' — ' + JSON.stringify(extra) : '')); }
};

console.log('closing');
{
  const w = makeWorld();
  ok('open: it takes taps', !w.sheet.inert);
  w.api.close();
  ok('closed: from the first moment it takes no more', w.sheet.inert === true && !w.open());
  w.api.close();
  ok('closing twice is closing once', w.closed() === 1, w.closed());
}

console.log('for a screen reader');
{
  const w = makeWorld(), a = w.sheet.attrs;
  const title = w.sheet.all().find((c) => c.tagName === 'H2');
  ok('a sheet is a dialog', a.role === 'dialog' && a['aria-modal'] === 'true', a);
  ok('called by its title', !!title.attrs.id && a['aria-labelledby'] === title.attrs.id, a);
  w.ctx.openSheet('Second', () => {});
  const other = w.top().all().find((c) => c.tagName === 'H2');
  ok('each by its own', other.attrs.id !== title.attrs.id);
}
{
  const saved = [];
  const el = (tag) => { const n = { tagName: tag.toUpperCase(), attrs: {}, kids: [], classList: { add() {}, remove() {} }, style: {},
    setAttribute(k, v) { n.attrs[k] = v; }, getAttribute: (k) => n.attrs[k] || null, appendChild(c) { n.kids.push(c); }, addEventListener() {} }; return n; };
  const frames = [];
  const ctx = vm.createContext({ ...lang, Intl, window: {}, navigator: {}, setTimeout: () => 0, clearTimeout() {}, requestAnimationFrame: (f) => frames.push(f),
    document: { createElement: el, querySelector: () => null, body: { appendChild: (n) => saved.push(n) } } });
  vm.runInContext(require('fs').readFileSync(require('path').join(__dirname, '..', 'js/util.js'), 'utf8') + '\nglobalThis.U = U;', ctx);
  ctx.U.toast('Saved');
  ok('a message is read out', saved[0].attrs.role === 'status', saved[0].attrs);
  ctx.U.toastAction('Deleted', 'Undo', () => {});
  const t = saved[1];
  ok('one with Undo too', t.attrs.role === 'status', t.attrs);
  const before = t.kids[0].textContent; frames.forEach((f) => f());
  ok('its words come after it, or they aren’t noticed', !before && t.kids[0].textContent === 'Deleted', before);
  const { U } = ctx;
  const label = U.el('label', { text: 'Date' }), input = U.el('input', { type: 'date' });
  U.el('div', { class: 'field' }, [label, input]);
  ok('a field is called by the label above it', !!label.attrs.id && input.attrs['aria-labelledby'] === label.attrs.id, input.attrs);
  const own = U.el('select', { 'aria-label': 'Bank' });
  U.el('div', { class: 'field' }, [U.el('label', { text: 'x' }), own]);
  ok('unless it has a name of its own', !own.attrs['aria-labelledby'], own.attrs);
}

console.log('with a keyboard');
{
  const w = makeWorld();
  let second;
  w.ctx.openSheet('Second', (body) => { second = body; });
  const top = w.top();
  w.esc({ key: 'a' }); w.esc({ isComposing: true }); w.esc({ defaultPrevented: true });
  ok('other keys close nothing', top.classList.contains('show') && !!second);
  w.esc();
  ok('Esc closes the sheet in front', !top.classList.contains('show'));
  ok('and only that one', w.open());
  w.esc({ repeat: true });
  ok('also if you keep it pressed', w.open());
  w.esc();
  ok('Esc again: the next', !w.open());
  w.esc();
  ok('none left: nothing happens', !w.main.inert);
}
{
  const w = makeWorld();
  ok('what’s under a sheet can’t be reached', w.main.inert && w.nav.inert && !w.sheet.inert);
  const api = w.ctx.openSheet('Second', () => {});
  ok('nor the sheet below another', w.sheet.inert && w.main.inert && !w.top().inert);
  api.close();
  ok('back to the first: it can, the page still can’t', !w.sheet.inert && w.main.inert);
  w.api.close();
  ok('all closed: the page can', !w.main.inert && !w.nav.inert);
}
{
  const w = makeWorld();
  w.api.close();
  const { doc, opener, ctx } = w;
  let api = w.tap(opener, () => ctx.openSheet('Second', () => {}));
  ok('the focus goes into the sheet', doc.activeElement === w.top());
  api.close();
  ok('and back to the button that opened it', doc.activeElement === opener, doc.activeElement.tagName);
  opener.focus();
  api = ctx.openSheet('Second', () => {}); api.close();
  ok('also when it was opened with the keyboard', doc.activeElement === opener, doc.activeElement.tagName);

  const first = w.tap(opener, () => ctx.openSheet('First', () => {}));
  const next = ctx.openSheet('Next', () => {}), front = w.top();
  first.close();
  ok('a sheet closing under another leaves the focus there', doc.activeElement === front, doc.activeElement.tagName);
  next.close();
  opener.removed = true;
  const gone = w.tap(opener, () => ctx.openSheet('Third', () => {}));
  gone.close();
  ok('the button is gone: no error', true);
}
{
  const w = makeWorld();
  w.note.focus();
  const api = w.ctx.openSheet('Pick a place', () => {});
  api.close();
  ok('you were typing: the keyboard doesn’t jump back up', w.doc.activeElement === w.sheet, w.doc.activeElement.tagName);
}

console.log('swipe down');
{
  const w = makeWorld();
  w.note.focus();
  w.swipe(w.note, 200);
  ok('while typing: the sheet stays open', w.open());
  ok('while typing: the keyboard goes down', w.doc.activeElement !== w.note);
  ok('while typing: the sheet is not dragged', !w.sheet.style.transform);
  w.swipe(w.note, 200);
  ok('keyboard already down: the same swipe closes it, as before', !w.open());
}
{
  const w = makeWorld();
  w.swipe(w.note, 200);
  ok('never typed: a swipe down closes, as before', !w.open());
}
{
  const w = makeWorld();
  w.note.focus();
  w.swipe(w.note, -200);
  ok('swipe up while typing: keyboard stays, sheet stays', w.open() && w.doc.activeElement === w.note);
}
{
  const w = makeWorld();
  w.note.focus();
  w.swipe(w.note, 20, 200);
  ok('sideways swipe while typing: keyboard stays', w.open() && w.doc.activeElement === w.note);
}
{
  const w = makeWorld();
  w.check.focus();
  w.swipe(w.note, 200);
  ok('a focused checkbox has no keyboard: swipe closes, as before', !w.open());
}

console.log('tap above the sheet');
{
  const w = makeWorld();
  w.amount.focus();
  w.tapBackdrop();
  ok('while typing: the sheet stays open', w.open());
  ok('while typing: the keyboard goes down', w.doc.activeElement !== w.amount);
  w.tapBackdrop();
  ok('keyboard already down: the next tap closes, as before', !w.open());
}
{
  const w = makeWorld();
  w.note.focus();
  w.backdrop.fire('pointerdown');
  w.note.blur();                            // the browser moved focus between down and click
  w.backdrop.fire('click');
  ok('focus lost before the click still counts as typing', w.open());
}
{
  const w = makeWorld();
  w.tapBackdrop();
  ok('never typed: a tap closes, as before', !w.open());
}
{
  const w = makeWorld();
  w.note.focus();
  w.closeBtn.fire('click');
  ok('the Close button always closes, even while typing', !w.open());
}

console.log('rule suggestion in the review queue');
{
  const fields = [];
  const node = (tag, attrs = {}, children = []) => {
    const n = { tag, attrs, children: [], value: attrs.value, checked: false,
      append(...cs) { cs.flat().forEach((c) => c && typeof c === 'object' && n.children.push(c)); },
      addEventListener() {}, set innerHTML(v) { n.children = []; } };
    if (tag === 'input') fields.push(n);
    n.append(children);
    return n;
  };
  const ctx = vm.createContext({ ...lang,
    el: node, toast() {}, fmtEUR: (n) => n + ' €', orderedCategories: () => [],
    U: { colorOf: () => '', fmtDate: (d) => d },
    openSheet: (title, build) => build(node('div'), { close() {} })
  });
  vm.runInContext(fn('openAssignSheet') + '\nglobalThis.openAssignSheet = openAssignSheet;', ctx);
  const suggest = (note) => {
    fields.length = 0;
    ctx.openAssignSheet({ note, date: '2026-11-17', amount: 5, type: 'expense' }, () => {});
    const [ruleToggle, pattern] = fields;
    return { value: pattern.value, on: ruleToggle.checked };
  };
  const a = suggest('Esselunga Canova Firenze');
  ok('the suggested rule is the whole description, as written', a.value === 'Esselunga Canova Firenze', a);
  ok('…and the rule toggle starts on', a.on === true);
  ok('surrounding spaces are trimmed', suggest('  Bar Mario  ').value === 'Bar Mario');
  const b = suggest('');
  ok('no description: empty suggestion, toggle off', b.value === '' && b.on === false, b);
}

(async () => {
  console.log('a question always gets an answer');
  const ask = (leave) => makeWorld().ask(leave);
  const password = (leave) => { const w = makeWorld(); return w.ask(leave, () => w.ctx.askPassword('Backup', 'Password?', 'Open')); };
  ok('the button: yes', await ask((q) => q.press('Yes')) === true);
  ok('Cancel: no', await ask((q) => q.press('Cancel')) === false);
  ok('a password: what you typed', await password((q) => { q.fields[0].value = 'abc'; q.press('Open'); }) === 'abc');
  for (const [how, leave] of [['Close', (q) => q.press('Close')], ['a swipe', (q) => q.swipe()],
    ['a tap outside', (q) => { q.back.fire('pointerdown'); q.back.fire('click'); }], ['Esc', (q) => q.esc()]]) {
    const got = await ask(leave);
    ok(how + ': no, so what was waiting isn’t stuck', got === false, got);
    const typed = await password((q) => { q.fields[0].blur(); leave(q); });     // the keyboard is down
    ok(how + ': no password', typed === null, typed);
  }
  if (fails) { console.log(fails + ' failed'); process.exit(1); }
})().catch((e) => { console.error(e); process.exit(1); });
