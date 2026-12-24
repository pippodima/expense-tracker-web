/* Shared utilities: ids, EUR formatting (it-IT), dates (in the interface's language), palette, tiny DOM helpers. */
'use strict';

const U = (() => {
  /* Italian formatting leaves the thousands dot off 4-digit numbers ("2278,69 €" next
     to "14.055,16 €"), which reads as two different formats side by side, so grouping
     is forced on. An engine that only knows true/false reads 'always' as true and
     falls back to the locale's default, which is harmless. Negatives get a real minus
     sign (U+2212) instead of Intl's hyphen, the same width as a plus. */
  const G = { useGrouping: 'always' };
  const eurFmt = new Intl.NumberFormat('it-IT', Object.assign({ style: 'currency', currency: 'EUR' }, G));
  const eurFmtNoCents = new Intl.NumberFormat('it-IT', Object.assign({
    style: 'currency', currency: 'EUR', maximumFractionDigits: 0
  }, G));
  const numFmt = new Intl.NumberFormat('it-IT', Object.assign({ maximumFractionDigits: 0 }, G));
  const minus = (s) => s.replace('-', '\u2212');

  function uid() {
    if (crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  const fmtEUR = (n) => minus(eurFmt.format(n || 0));
  /** Format in any ISO currency code (falls back to "12,34 XYZ" if unknown). */
  const curCache = {};
  function fmtCur(n, code) {
    if (!code || code === 'EUR') return fmtEUR(n);
    try {
      if (!curCache[code]) {
        curCache[code] = new Intl.NumberFormat('it-IT',
          Object.assign({ style: 'currency', currency: code }, G));
      }
      return minus(curCache[code].format(n || 0));
    } catch {
      return minus(new Intl.NumberFormat('it-IT', Object.assign({ minimumFractionDigits: 2 }, G))
        .format(n || 0)) + ' ' + code;
    }
  }
  const fmtEURShort = (n) => (Math.abs(n) >= 1000 ? minus(eurFmtNoCents.format(n)) : fmtEUR(n));
  const fmtNum = (n) => minus(numFmt.format(n || 0));

  /** Parse an exchange rate. Unlike money, a rate never groups thousands, so
      both '.' and ',' are decimal points — "0.018" must stay 0,018 and not
      become 18 the way a money parser would read "1.234" as 1234. */
  function parseRate(str) {
    let s = String(str == null ? '' : str).trim().replace(/\s/g, '');
    if (!s) return null;
    const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
    if (lastSep >= 0) {
      s = s.slice(0, lastSep).replace(/[.,]/g, '') + '.' + s.slice(lastSep + 1);
    }
    const n = Number(s);
    return isFinite(n) && n > 0 ? n : null;
  }

  /** 'YYYY-MM-DD' for today (local time). */
  function todayISO() {
    const d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' +
      String(d.getDate()).padStart(2, '0');
  }

  /** The language dates are written in. Amounts are Italian in both: 1.234,56 €. */
  const locale = () => (I18N.lang === 'it' ? 'it-IT' : 'en-GB');

  /** ISO date string -> localized label like "sab 19 lug" or "19 luglio 2026". */
  function fmtDate(iso, opts) {
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    return date.toLocaleDateString(locale(), opts || { weekday: 'short', day: 'numeric', month: 'short' });
  }

  function monthLabel(year, month0) {
    const s = new Date(year, month0, 1).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function monthRange(year, month0) {
    const from = year + '-' + String(month0 + 1).padStart(2, '0') + '-01';
    const lastDay = new Date(year, month0 + 1, 0).getDate();
    const to = year + '-' + String(month0 + 1).padStart(2, '0') + '-' + String(lastDay).padStart(2, '0');
    return { from, to };
  }

  /* Categorical palette (validated, fixed slot order — see dataviz reference). */
  const PALETTE_ORDER = ['blue', 'green', 'magenta', 'yellow', 'aqua', 'orange', 'violet', 'red'];
  const PALETTE = {
    blue:    { light: '#2a78d6', dark: '#3987e5' },
    green:   { light: '#008300', dark: '#008300' },
    magenta: { light: '#e87ba4', dark: '#d55181' },
    yellow:  { light: '#eda100', dark: '#c98500' },
    aqua:    { light: '#1baf7a', dark: '#199e70' },
    orange:  { light: '#eb6834', dark: '#d95926' },
    violet:  { light: '#4a3aa7', dark: '#9085e9' },
    red:     { light: '#e34948', dark: '#e66767' }
  };

  function isDark() {
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  }

  /** Resolve a stored color key (or legacy hex) to a hex for the current theme. */
  function colorOf(key) {
    const mode = isDark() ? 'dark' : 'light';
    if (PALETTE[key]) return PALETTE[key][mode];
    return key || PALETTE.blue[mode];
  }

  /** Tinted background for category icons. */
  function tintOf(key) {
    return colorOf(key) + (isDark() ? '3d' : '26'); // ~24/15% alpha
  }

  /* DOM helpers */
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (k === 'class') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'html') node.innerHTML = v;
        else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
        else if (k === 'style') node.style.cssText = v;
        else node.setAttribute(k, v);
      }
    }
    (children || []).forEach((c) => c && node.appendChild(c));
    if (attrs && attrs.class === 'field') nameField(children || []);
    return node;
  }

  /* In a field the label sits above its input, not around it: say which one it names, or a
     screen reader only says "date" or "menu". */
  let labels = 0;
  function nameField(parts) {
    const label = parts.find((c) => c && c.tagName === 'LABEL');
    const input = parts.find((c) => c && ['INPUT', 'SELECT', 'TEXTAREA'].includes(c.tagName));
    if (!label || !input || input.getAttribute('aria-label')) return;
    const id = 'label-' + (++labels);
    label.setAttribute('id', id);
    input.setAttribute('aria-labelledby', id);
  }

  /** A tap handler that ignores taps while it's still working: the second of two quick taps
      on Save would save twice. */
  function oneTap(fn) {
    let busy = false;
    return async (...args) => {
      if (busy) return;
      busy = true;
      try { await fn(...args); } finally { busy = false; }
    };
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function toast(msg, ms) {
    let t = $('#toast');
    if (!t) {
      t = el('div', { id: 'toast', class: 'toast', role: 'status' });
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), ms || 2200);
  }

  /** Toast with an action button (used for Undo instead of confirm dialogs). */
  function toastAction(msg, actionLabel, onAction, ms) {
    const old = $('#toast-action');
    if (old) old.remove();
    const btn = el('button', { class: 'ta-btn', text: actionLabel });
    const words = el('span');
    const t = el('div', { id: 'toast-action', class: 'toast toast-action', role: 'status' }, [words, btn]);
    document.body.appendChild(t);
    // The words come a frame later: a screen reader reads what changes in there, not what's born with it
    requestAnimationFrame(() => { words.textContent = msg; t.classList.add('show'); });
    const dismiss = () => { t.classList.remove('show'); setTimeout(() => t.remove(), 250); };
    const timer = setTimeout(dismiss, ms || 6000);
    btn.addEventListener('click', () => { clearTimeout(timer); dismiss(); onAction(); });
    return dismiss;
  }

  /** Trigger a client-side file download (iOS Safari opens the share sheet). */
  function download(filename, text, mime) {
    const blob = new Blob([text], { type: mime || 'application/octet-stream' });
    const url = URL.createObjectURL(blob);
    const a = el('a', { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
  }

  /* On iPhone a plain download lands in Safari's Downloads folder and duplicate
     names get silently numbered — which is how you end up with twenty backups.
     The share sheet instead lets you pick the folder, and saving over a file of
     the same name offers "Replace". Desktop keeps the normal download (a share
     sheet there would be worse), detected by the pointer + missing save picker. */
  const wantsShare = () => !!(
    navigator.canShare && navigator.share &&
    typeof window.showSaveFilePicker !== 'function' &&
    window.matchMedia && window.matchMedia('(pointer: coarse)').matches
  );

  /** Returns 'shared' | 'downloaded' | 'cancelled'. */
  async function saveFile(filename, text, mime) {
    const type = mime || 'application/octet-stream';
    if (wantsShare()) {
      try {
        const file = new File([text], filename, { type });
        if (navigator.canShare({ files: [file] })) {
          await navigator.share({ files: [file] });
          return 'shared';
        }
      } catch (e) {
        // Cancelling the sheet is a decision, not a failure — don't also download.
        if (e && (e.name === 'AbortError' || e.name === 'NotAllowedError')) {
          return e.name === 'AbortError' ? 'cancelled' : (download(filename, text, mime), 'downloaded');
        }
      }
    }
    download(filename, text, mime);
    return 'downloaded';
  }

  return {
    uid, parseRate, fmtEUR, fmtCur, fmtEURShort, fmtNum, todayISO, fmtDate, locale, monthLabel, monthRange,
    PALETTE, PALETTE_ORDER, colorOf, tintOf, isDark,
    $, $$, el, esc, oneTap, toast, toastAction, download, saveFile, wantsShare
  };
})();
