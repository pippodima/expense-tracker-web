/* Any app's notifications → transactions (MacroDroid log).

   On Android, MacroDroid appends every notification of the chosen apps to a text file,
   one record each, fields separated by " ~ ":

     App ~ ticker ~ notification ~ sub_text ~ title ~ text_lines ~ 2026-12-19 17:05:16
     PayPal ~  ~ Hai inviato 1,00 € EUR a Filippo ~  ~ PayPal ~  ~ 2026-12-19 17:05:16

   A record ends at " ~ YYYY-MM-DD HH:MM:SS" at the end of a line: a text can span lines
   ("…💳⏎Saldo EUR: 153,63 €"). Older lines in the " - " format carry no app name and are
   skipped. The apps change over time, so nothing here is one app's template: a record is
   read by its words (pagato / ricevuto / …) and its amounts.

   The app name is the account. One payment often notifies twice — PayPal and the card
   that paid it — so notifications from different apps with the same amount a few minutes
   apart are one payment: merged when it's clear, asked about in Review when it isn't.
   See docs/design/notification-log.md. */
'use strict';

const Notify = (() => {
  const END_RE = / ~ (\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\s*$/;
  const OLD_END_RE = / - \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}\s*$/;

  const SYMBOLS = { '€': 'EUR', '$': 'USD', '£': 'GBP', '¥': 'JPY', '₹': 'INR' };
  const CODES = 'EUR|USD|GBP|CHF|JPY|CAD|AUD|SEK|NOK|DKK|PLN|CZK|HUF|RON|BGN|TRY|CNY|HKD|SGD|INR|BRL|MXN|ZAR|AED';
  const CUR = '(?:[€$£¥₹]|\\b(?:' + CODES + ')\\b)';
  const NUM = '\\d{1,3}(?:[.\\s\\u00a0\\u202f]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?';
  const MONEY_RE = new RegExp(
    '(' + CUR + ')?\\s?([+\\-−]\\s?)?(' + NUM + ')(?!\\d)(?:\\s?(' + CUR + '))?', 'g');

  // Lines that state a balance, never an amount paid
  const BALANCE_RE = /\b(?:saldo|balance|disponibil|available)/i;
  // What happened, by its words. Checked in this order.
  const IGNORE_RE = /richiest|ti ha chiesto|\brequest|in sospeso|\bpending|rifiutat|declined|non (?:è )?riuscit|\bfailed|annullat|cancell|\bcodice|\bcode\b|\botp\b|accesso|\blogin|accedi|promo|offert|cashback|verific/i;
  const TRANSFER_RE = /trasferit|trasferiment|ricaric|top[- ]?up|added money|aggiunt[oi] (?:denaro|fondi)|prelev|withdraw/i;
  const INCOME_RE = /ricevut|accredit|rimbors|incassat|\breceived|\brefund|\bcredited/i;
  const EXPENSE_RE = /pagat|pagament|spes[oa]\b|inviat|addebit|acquist|\bpaid|\bspent|\bsent\b|payment|purchase|charged/i;

  const pad = (n) => String(n).padStart(2, '0');
  const slug = (s, n) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, n);
  const appKey = (app) => 'app:' + String(app || '').trim().toLowerCase();
  const pairKey = (a, b) => [a, b].sort().join('|');

  /** "1.234,56" / "1,06" / "1.06" / "1 234" → cents. The last separator followed by one
      or two digits is the decimal mark; any other is a thousands separator. */
  function toCents(s) {
    const t = String(s).replace(/[\s  ]/g, '');
    const m = /^(.*?)(?:[.,](\d{1,2}))?$/.exec(t);
    const int = m[1].replace(/[.,]/g, '') || '0';
    const cents = Number(int) * 100 + Number((m[2] || '0').padEnd(2, '0'));
    return isFinite(cents) ? cents : 0;
  }

  /** Every amount that carries a currency, in reading order: [{ cur, cents, neg }]. */
  function amounts(text) {
    const out = [];
    MONEY_RE.lastIndex = 0;
    let m;
    while ((m = MONEY_RE.exec(text))) {
      const mark = m[1] || m[4];
      if (!mark) continue;
      const cents = toCents(m[3]);
      if (!cents) continue;
      out.push({ cur: SYMBOLS[mark] || mark.toUpperCase(), cents, neg: !!m[2] && m[2].trim() !== '+' });
    }
    return out;
  }

  /** Clean a merchant or person: no emoji, no amounts, no "con Visa …" tail. */
  function cleanName(s) {
    let t = String(s || '').split('\n')[0];
    t = t.split(/\s+(?:con|with|tramite|via)\s+/i)[0].replace(/\s+(?:il|on)\s+\d.*$/i, '');
    t = t.replace(new RegExp(CUR + '\\s?(?:' + NUM + ')|(?:' + NUM + ')\\s?' + CUR, 'g'), ' ');
    t = t.replace(/[^\p{L}\p{N}*&'’.\-\/ ]/gu, ' ').replace(/\s+/g, ' ').trim();
    return t.replace(/^[.\-\s]+|[.\-\s]+$/g, '');
  }

  /** Who got or sent the money: { who, person }. */
  function counterpart(text, title, app, kind) {
    const tries = [
      [/\b(?:presso|c\/o|at)\s+([^\n]+)/i, false],
      [/\b(?:inviat[oi]|mandat[oi]|sent)\b[^\n]*?\s(?:a|to)\s+([^\n]+)/i, true],
      [/\b(?:ricevut[oi]|received)\b[^\n]*?\s(?:da|from)\s+([^\n]+)/i, true],
      [/^(?:da|from)\s+([^\n]+)/im, kind === 'income'],
      [/\b(?:pagat[oi]|paid)\b[^\n]*?\s(?:a|to|da)\s+([^\n]+)/i, false]
    ];
    for (const [re, person] of tries) {
      const m = re.exec(text);
      const who = m && cleanName(m[1]);
      if (who) return { who, person };
    }
    const t = cleanName(title);
    const isSentence = /[.!?]$/.test(String(title || '').trim()) ||
      INCOME_RE.test(title) || EXPENSE_RE.test(title) || amounts(title || '').length;
    if (t && !isSentence && t.toLowerCase() !== String(app).toLowerCase() && t.length <= 40) {
      return { who: t, person: false };
    }
    return { who: '', person: false };
  }

  /** Split the file into records: { app, fields…, date, time, secs } or { old: true }. */
  function records(text) {
    const out = [];
    let buf = [];
    String(text || '').replace(/^﻿/, '').split(/\r\n|\r|\n/).forEach((line) => {
      buf.push(line);
      const end = END_RE.exec(line);
      if (end) {
        const raw = buf.join('\n');
        buf = [];
        const body = raw.slice(0, raw.length - (line.length - end.index));
        const parts = body.split(' ~ ');
        const rec = {
          raw: raw.trim(),
          date: end[1] + '-' + end[2] + '-' + end[3],
          time: end[4] + ':' + end[5],
          secs: end[4] + end[5] + end[6]
        };
        rec.app = (parts.shift() || '').trim();
        if (parts.length >= 5) {
          rec.ticker = parts.shift();
          rec.lines = parts.pop(); rec.title = parts.pop(); rec.sub = parts.pop();
          rec.text = parts.join(' ~ ');
        } else {
          rec.ticker = ''; rec.lines = ''; rec.title = ''; rec.sub = '';
          rec.text = parts.join(' ~ ');
        }
        out.push(rec);
      } else if (OLD_END_RE.test(line)) {
        buf = [];
        out.push({ old: true });
      }
    });
    return out;
  }

  /** One record → a payment { app, kind, eur, foreign, who, person, … } or a reason. */
  function read(rec) {
    const pieces = [rec.text, rec.title, rec.sub, rec.lines, rec.ticker]
      .map((s) => String(s || '').trim()).filter(Boolean);
    const all = [...new Set(pieces)].join('\n');
    const words = all.split('\n').filter((l) => !BALANCE_RE.test(l)).join('\n');
    const found = amounts(words);
    if (!found.length) return { skip: 'notPayment' };
    if (IGNORE_RE.test(words)) return { skip: 'notPayment' };
    if (TRANSFER_RE.test(words)) return { skip: 'transfer' };
    let kind;
    if (INCOME_RE.test(words)) kind = 'income';
    else if (EXPENSE_RE.test(words) || found[0].neg) kind = 'expense';
    else kind = /^\s*\+/.test(words) ? 'income' : 'expense';
    const eur = found.find((a) => a.cur === 'EUR');
    const foreign = found.find((a) => a.cur !== 'EUR');
    const { who, person } = counterpart(words, rec.title, rec.app, kind);
    return {
      app: rec.app, kind, date: rec.date, time: rec.time, secs: rec.secs,
      eur: eur ? eur.cents : null,
      foreign: foreign ? { cur: foreign.cur, cents: foreign.cents } : null,
      who, person, text: all.toLowerCase(), raw: rec.raw
    };
  }

  const minutesOf = (p) => {
    const [y, mo, d] = p.date.split('-').map(Number);
    const s = p.secs;
    return Date.UTC(y, mo - 1, d, +s.slice(0, 2), +s.slice(2, 4), +s.slice(4, 6)) / 60000;
  };
  const names = (p, q) => p.text.includes(q.app.toLowerCase());

  const SURE_MIN = 5, WINDOW_MIN = 10;

  /** Parse the whole log. `decisions` is meta.notifPairs: { [pairKey]: { same, keep } }.
      Returns { rows, doubts, foreign, old, notPayment, transfers, merged }:
        rows       — importable transactions (signed amount, negative = expense)
        doubts     — [{ a, b }] external ids that may be one payment: ask in Review
        foreign    — payments with only a foreign amount and nothing to take euro from
        old        — records in the old " - " format (no app name)
        notPayment — notifications that aren't payments (requests, codes, no amount…)
        transfers  — moves between your own accounts (top-ups, to the bank)
        merged     — notifications folded into another (repeats, or one payment's twin) */
  function parse(text, decisions) {
    const dec = decisions || {};
    let old = 0, notPayment = 0, transfers = 0, merged = 0, foreign = 0;
    const pays = [], seenRaw = new Set(), occ = new Map();
    for (const rec of records(text)) {
      if (rec.old) { old++; continue; }
      if (!rec.app) { notPayment++; continue; }
      // The same record written twice is one notification
      const dup = rec.app + '|' + rec.date + rec.secs + '|' + rec.raw;
      if (seenRaw.has(dup)) { merged++; continue; }
      seenRaw.add(dup);
      const p = read(rec);
      if (p.skip === 'transfer') { transfers++; continue; }
      if (p.skip) { notPayment++; continue; }
      const cents = p.eur != null ? p.eur : p.foreign.cents;
      const signed = (p.kind === 'expense' ? -1 : 1) * cents;
      const base = ['ntf', slug(p.app, 12), p.date, p.secs, signed].join('-');
      const n = occ.get(base) || 0;
      occ.set(base, n + 1);
      p.id = n ? base + '-' + n : base;
      p.seq = pays.length;
      p.min = minutesOf(p);
      pays.push(p);
    }

    // Candidate pairs: different apps, same kind, same amount, close in time
    const cands = [];
    for (let i = 0; i < pays.length; i++) {
      for (let j = i + 1; j < pays.length; j++) {
        const a = pays[i], b = pays[j];
        if (a.app.toLowerCase() === b.app.toLowerCase() || a.kind !== b.kind) continue;
        const dt = Math.abs(a.min - b.min);
        if (dt > WINDOW_MIN) continue;
        const sameEur = a.eur != null && a.eur === b.eur;
        const sameForeign = [a, b].every((p) => p.foreign) && a.foreign.cur === b.foreign.cur &&
          a.foreign.cents === b.foreign.cents;
        const crossForeign = (a.eur == null && b.foreign && a.foreign &&
            a.foreign.cur === b.foreign.cur && a.foreign.cents === b.foreign.cents) ||
          (b.eur == null && a.foreign && b.foreign &&
            b.foreign.cur === a.foreign.cur && b.foreign.cents === a.foreign.cents);
        if (!sameEur && !sameForeign && !crossForeign) continue;
        const d = dec[pairKey(a.id, b.id)];
        if (d && d.same === false) continue;
        const sure = (d && d.same) || (dt <= SURE_MIN && (names(a, b) || names(b, a)));
        cands.push({ a, b, dt, sure: !!sure, decided: !!(d && d.same), keep: d && d.keep });
      }
    }
    cands.sort((x, y) => (y.decided - x.decided) || (y.sure - x.sure) || x.dt - y.dt ||
      x.a.seq - y.a.seq);

    const used = new Set(), out = [], doubts = [];
    for (const c of cands) {
      if (used.has(c.a) || used.has(c.b)) continue;
      if (!c.sure) continue;
      used.add(c.a); used.add(c.b);
      merged++;
      // The paying account: your pick, else the app whose text names the other one
      let payer;
      if (c.keep) payer = c.keep === c.a.id ? c.a : c.b;
      else if (names(c.a, c.b) !== names(c.b, c.a)) payer = names(c.a, c.b) ? c.a : c.b;
      else payer = c.a.eur != null ? c.a : c.b;
      const other = payer === c.a ? c.b : c.a;
      const first = c.a.seq < c.b.seq ? c.a : c.b;
      const second = first === c.a ? c.b : c.a;
      const eur = payer.eur != null ? payer.eur : other.eur;
      const when = c.a.min <= c.b.min ? c.a : c.b;
      out.push({
        seq: first.seq, id: first.id, altIds: [second.id], kind: payer.kind, eur,
        foreign: payer.foreign || other.foreign, date: when.date, time: when.time,
        // The better name: the payer's own, unless it only names the other app
        // (Revolut's "PayPal *x" next to PayPal's "presso Shop")
        app: payer.app, who: names(payer, other) ? other.who || payer.who : payer.who || other.who,
        whos: [payer.who, other.who],
        person: payer.person || other.person
      });
    }
    // What's still doubtful: candidates that weren't merged, both with a euro amount
    for (const c of cands) {
      if (c.sure || used.has(c.a) || used.has(c.b)) continue;
      if (c.a.eur == null || c.b.eur == null) continue;
      doubts.push({ a: c.a.id, b: c.b.id });
    }
    for (const p of pays) {
      if (used.has(p)) continue;
      if (p.eur == null) { foreign++; continue; }
      out.push({ seq: p.seq, id: p.id, kind: p.kind, eur: p.eur, foreign: p.foreign,
        date: p.date, time: p.time, app: p.app, who: p.who, whos: [p.who], person: p.person });
    }

    const rows = out.sort((x, y) => x.seq - y.seq).map((p) => {
      const signed = (p.kind === 'expense' ? -1 : 1) * p.eur;
      const row = {
        externalId: p.id, date: p.date, time: p.time,
        amount: signed / 100, currency: 'EUR',
        note: p.who || p.app, notes: [...new Set(p.whos.filter(Boolean).concat(p.app))],
        place: '', card: p.app, app: p.app, accountUuid: appKey(p.app)
      };
      if (p.altIds) row.altIds = p.altIds;
      if (p.foreign) { row.origCurrency = p.foreign.cur; row.origAmount = p.foreign.cents / 100; }
      if (p.kind === 'income' && p.person) row.askRefund = true;
      return row;
    });
    return { rows, doubts, foreign, old, notPayment, transfers, merged };
  }

  /** A MacroDroid log: at least one line ending in " ~ YYYY-MM-DD HH:MM:SS". */
  const looksLikeLog = (text) =>
    / ~ \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[ \t]*$/m.test(String(text || ''));

  return { parse, pairKey, looksLikeLog, amounts, toCents, appKey };
})();
