/* Any app's notifications → transactions (MacroDroid log).

   On Android, MacroDroid appends every notification of the chosen apps to a text file,
   one record each, fields separated by " ~ ":

     App ~ ticker ~ notification ~ sub_text ~ title ~ text_lines ~ 2026-12-19 17:05:16
     PayPal ~  ~ Hai inviato 1,00 € EUR a Filippo ~  ~ PayPal ~  ~ 2026-12-19 17:05:16

   A record ends at " ~ YYYY-MM-DD HH:MM:SS" at the end of a line: a text can span lines
   ("…💳⏎Saldo EUR: 153,63 €"). Older lines in the " - " format carry no app name and are
   skipped. The apps change over time, so nothing here is one app's template: a record is
   read by its words (pagato / ricevuto / …) and its amounts.

   The app name is the account — except a wallet app (Google Wallet), which holds no money:
   "34,00 € con Revolut" was paid by Revolut, so it goes there. One payment often notifies
   twice (Wallet and the bank, or PayPal and the card behind it), so notifications from
   different apps with the same amount are one payment: merged when it's clear, asked about
   in Review when it isn't. See docs/design/notification-log.md. */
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
  // Someone writing a shared expense into a Revolut group: no money moved. If you paid,
  // your own "Hai speso" says so.
  const GROUP_RE = /\b(?:aggiunt|modificat|eliminat)[oa] (?:una|la) spesa\b|\b(?:added|edited|deleted) an? expense\b/i;
  // "Filippo ti ha inviato 5 €": the same verb as spending, but towards you
  const TO_ME_RE = /\bti ha (?:inviat|mandat|pagat|trasferit)|\b(?:sent|paid) you\b/i;
  const REFUND_RE = /rimbors|\brefund/i;
  // A refund that's been announced but hasn't landed; its arrival may notify again
  const PENDING_RE = /stai per ricevere|dovresti ricever|riceverai|entro \d+ giorn|\bshould receive|\bwill receive|on its way/i;
  const TRANSFER_RE = /trasferit|trasferiment|ricaric|top[- ]?up|added money|aggiunt[oi] (?:denaro|fondi)|prelev|withdraw/i;
  const INCOME_RE = /ricevut|accredit|rimbors|incassat|\breceived|\brefund|\bcredited/i;
  const EXPENSE_RE = /pagat|pagament|spes[oa]\b|inviat|addebit|acquist|\bpaid|\bspent|\bsent\b|payment|purchase|charged/i;

  const pad = (n) => String(n).padStart(2, '0');
  const slug = (s, n) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, n);
  const appKey = (app) => 'app:' + String(app || '').trim().toLowerCase();
  // Apps that carry other banks' cards. They're a channel, never an account.
  const isWalletApp = (app) =>
    /^(?:(?:google|samsung|apple|huawei|garmin|fitbit)\s+)?(?:wallet|pay)$/i.test(String(app || '').trim());
  /** A card's name as Wallet writes it ("Visa •••• 6181") → its key ("card:visa 6181"). */
  const cardKey = (label) => 'card:' +
    String(label || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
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
      [/^(.+?)\s+(?:ti ha (?:inviat|mandat|pagat|trasferit)|(?:sent|paid) you\b)/im, true],
      [/^(.+?)\s+(?:ha (?:inviat|emess|dispost)|(?:has )?(?:sent|issued))[^\n]*?(?:rimbors|refund)/im, false],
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

  /** The card a wallet app names: "34,00 € con Revolut" → "Revolut". Only a line with an
      amount counts, so a shop called "Bar con cucina" isn't a card. */
  function walletCard(rec) {
    for (const line of [rec.text, rec.lines, rec.sub, rec.ticker].join('\n').split('\n')) {
      const m = amounts(line).length && /\s(?:con|with)\s+(.+?)[.\s]*$/i.exec(line);
      if (m) return m[1].trim();
    }
    return '';
  }

  /** One record → a payment { app, kind, eur, foreign, who, person, … } or a reason. */
  function read(rec) {
    const pieces = [rec.text, rec.title, rec.sub, rec.lines, rec.ticker]
      .map((s) => String(s || '').trim()).filter(Boolean);
    const all = [...new Set(pieces)].join('\n');
    const words = all.split('\n').filter((l) => !BALANCE_RE.test(l)).join('\n');
    const found = amounts(words);
    if (!found.length) return { skip: 'notPayment' };
    if (IGNORE_RE.test(words) || GROUP_RE.test(words)) return { skip: 'notPayment' };
    const toMe = TO_ME_RE.test(words);
    if (!toMe && TRANSFER_RE.test(words)) return { skip: 'transfer' };
    let kind;
    if (toMe || INCOME_RE.test(words)) kind = 'income';
    else if (EXPENSE_RE.test(words) || found[0].neg) kind = 'expense';
    else kind = /^\s*\+/.test(words) ? 'income' : 'expense';
    const eur = found.find((a) => a.cur === 'EUR');
    const foreign = found.find((a) => a.cur !== 'EUR');
    const { who, person } = counterpart(words, rec.title, rec.app, kind);
    const refund = kind === 'income' && REFUND_RE.test(words);
    const wallet = isWalletApp(rec.app);
    return {
      wallet, card: wallet ? walletCard(rec) : '', refund, pending: refund && PENDING_RE.test(words),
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
  const DAY = 24 * 60;
  /* Minutes between two notifications of one payment.
       SURE / WINDOW — two apps that pay on their own (PayPal and the card behind it)
       CARD_SURE / CARD_ASK — a wallet app and the card it names: a phone that was offline
         notifies late, so up to 48 hours is one payment; after that, up to a week, ask
       REFUND — a refund announced, then landed */
  const SURE_MIN = 5, WINDOW_MIN = 10, CARD_SURE = 2 * DAY, CARD_ASK = 7 * DAY, REFUND_MIN = 7 * DAY;

  /** Parse the whole log. `decisions` is meta.notifPairs: { [pairKey]: { same, keep } }.
      opts.links    — { [cardKey]: appKey }: which app a card in Wallet belongs to
      opts.accounts — { [source key]: account id } (meta.bankAccountMap)
      Returns { rows, doubts, hints, foreign, notPayment, transfers, merged }:
        rows       — importable transactions (signed amount, negative = expense)
        doubts     — [{ a, b, card?, app? }] external ids that may be one payment: ask in
                     Review. card/app: a "yes" also teaches whose card it is
        hints      — { [cardKey]: appKey }: the app that announced the same amounts as a
                     card nobody has placed yet
        foreign    — payments with only a foreign amount and nothing to take euro from
        notPayment — notifications that aren't payments (requests, codes, no amount…)
        transfers  — moves between your own accounts (top-ups, to the bank)
        merged     — notifications folded into another (repeats, or one payment's twin) */
  function parse(text, decisions, opts) {
    const dec = decisions || {};
    const links = (opts && opts.links) || {}, accounts = (opts && opts.accounts) || {};
    let notPayment = 0, transfers = 0, merged = 0, foreign = 0;
    const pays = [], seenRaw = new Set(), occ = new Map();
    for (const rec of records(text)) {
      if (rec.old) continue;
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

    /* Whose card is it? What you said before, else the app the card is named after
       ("Revolut", "Carta Revolut"). `key` is the source each payment is filed under. */
    const apps = new Set(Object.keys(accounts).filter((k) => k.startsWith('app:'))
      .concat(pays.map((p) => appKey(p.app)))
      .filter((k) => !isWalletApp(k.slice(4))));
    const appName = new Map(pays.map((p) => [appKey(p.app), p.app]));
    const spaced = (t) => ' ' + cardKey(t).slice(5) + ' ';
    for (const p of pays) {
      if (!p.wallet) { p.key = appKey(p.app); p.label = p.app; continue; }
      p.label = p.card || p.app;
      p.cardKey = cardKey(p.label);
      const placed = accounts[p.cardKey];       // you put this card on an account by hand
      p.issuer = links[p.cardKey] || (placed ? null
        : [...apps].filter((k) => spaced(p.label).includes(spaced(k.slice(4))))
          .sort((x, y) => y.length - x.length)[0] || null);
      p.key = p.issuer || p.cardKey;
    }

    /** One wallet notification `w` and one from an app `b`: 'sure', 'ask', 'late' or null. */
    const walletPair = (w, b, dt) => {
      if (w.issuer && w.issuer !== b.key) return null;
      const same = w.issuer || (accounts[w.key] && accounts[w.key] === accounts[b.key]);
      if (same) return dt <= CARD_SURE ? 'sure' : dt <= CARD_ASK ? 'late' : null;
      return dt <= WINDOW_MIN ? 'ask' : null;
    };

    // Candidate pairs: same kind, same amount, close enough in time
    const cands = [], refused = new Set();
    for (let i = 0; i < pays.length; i++) {
      for (let j = i + 1; j < pays.length; j++) {
        const a = pays[i], b = pays[j];
        if (a.kind !== b.kind) continue;
        const dt = Math.abs(a.min - b.min);
        if (dt > CARD_ASK) continue;
        const sameEur = a.eur != null && a.eur === b.eur;
        const bothForeign = a.foreign && b.foreign && a.foreign.cur === b.foreign.cur &&
          a.foreign.cents === b.foreign.cents;
        if (!sameEur && !bothForeign) continue;
        const d = dec[pairKey(a.id, b.id)];
        if (d && d.same === false) { refused.add(a); refused.add(b); continue; }
        let how = null;
        if (a.app.toLowerCase() === b.app.toLowerCase()) {
          // Within one app two notifications are two payments, except a refund that was
          // announced and then arrived
          const [first, then] = a.min <= b.min ? [a, b] : [b, a];
          if (first.pending && !then.pending && dt <= REFUND_MIN) how = 'sure';
        } else if (a.wallet !== b.wallet) {
          how = a.wallet ? walletPair(a, b, dt) : walletPair(b, a, dt);
        } else if (!a.wallet && dt <= WINDOW_MIN) {
          how = dt <= SURE_MIN && (names(a, b) || names(b, a)) ? 'sure' : 'ask';
        }
        if (d && d.same) how = 'sure';
        if (how) cands.push({ a, b, dt, how, decided: !!(d && d.same), keep: d && d.keep });
      }
    }
    const rank = { sure: 0, ask: 1, late: 2 };
    cands.sort((x, y) => (y.decided - x.decided) || (rank[x.how] - rank[y.how]) || x.dt - y.dt ||
      x.a.seq - y.a.seq);

    const used = new Set(), out = [], doubts = [];
    for (const c of cands) {
      if (c.how !== 'sure' || used.has(c.a) || used.has(c.b)) continue;
      used.add(c.a); used.add(c.b);
      merged++;
      // The paying account: your pick, else never the wallet app, else the app whose text
      // names the other one ("PayPal *x" on the card)
      let payer;
      if (c.keep) payer = c.keep === c.a.id ? c.a : c.b;
      else if (c.a.wallet !== c.b.wallet) payer = c.a.wallet ? c.b : c.a;
      else if (names(c.a, c.b) !== names(c.b, c.a)) payer = names(c.a, c.b) ? c.a : c.b;
      else payer = c.a.eur != null ? c.a : c.b;
      const other = payer === c.a ? c.b : c.a;
      const first = c.a.seq < c.b.seq ? c.a : c.b;
      const second = first === c.a ? c.b : c.a;
      const eur = payer.eur != null ? payer.eur : other.eur;
      const when = c.a.min <= c.b.min ? c.a : c.b;
      // The better name: the payer's own, unless it only names the other app
      // (Revolut's "PayPal *x" next to PayPal's "presso Shop")
      const viaOther = !other.wallet && other.app !== payer.app && names(payer, other);
      out.push(Object.assign({}, payer, {
        seq: first.seq, id: first.id, altIds: [second.id], eur,
        foreign: payer.foreign || other.foreign, date: when.date, time: when.time,
        who: viaOther ? other.who || payer.who : payer.who || other.who,
        whos: [payer.who, other.who],
        person: payer.person || other.person,
        via: payer.wallet ? payer.app : other.wallet ? other.app : null
      }));
    }
    // What's still doubtful: candidates that weren't merged, both with a euro amount.
    // A late pair is asked once per payment: after a "no", its next-closest isn't tried.
    const asked = new Set(), hints = {};
    for (const c of cands) {
      if (c.how === 'sure' || used.has(c.a) || used.has(c.b)) continue;
      if (c.a.eur == null || c.b.eur == null) continue;
      if (c.how === 'late') {
        if ([c.a, c.b].some((p) => asked.has(p) || refused.has(p))) continue;
        asked.add(c.a); asked.add(c.b);
      }
      const doubt = { a: c.a.id, b: c.b.id };
      const w = c.a.wallet ? c.a : c.b.wallet ? c.b : null;
      if (w && !w.issuer) {
        const app = (w === c.a ? c.b : c.a).key;
        Object.assign(doubt, { card: w.cardKey, app });
        if (!hints[w.cardKey]) hints[w.cardKey] = app;
      }
      doubts.push(doubt);
    }
    for (const p of pays) {
      if (used.has(p)) continue;
      if (p.eur == null) { foreign++; continue; }
      out.push(Object.assign({}, p, { whos: [p.who], via: p.wallet ? p.app : null }));
    }

    const rows = out.sort((x, y) => x.seq - y.seq).map((p) => {
      const signed = (p.kind === 'expense' ? -1 : 1) * p.eur;
      const row = {
        externalId: p.id, date: p.date, time: p.time,
        amount: signed / 100, currency: 'EUR',
        note: p.who || p.label, notes: [...new Set(p.whos.filter(Boolean).concat(p.label, p.app))],
        place: '', card: appName.get(p.key) || p.label,
        app: p.app, accountUuid: p.key
      };
      if (p.altIds) row.altIds = p.altIds;
      // Older imports filed these under the wallet app's own account; see applyBankSync
      if (p.via) row.viaKey = appKey(p.via);
      if (p.foreign) { row.origCurrency = p.foreign.cur; row.origAmount = p.foreign.cents / 100; }
      if (p.kind === 'income' && (p.person || p.refund)) row.askRefund = true;
      return row;
    });
    return { rows, doubts, hints, foreign, notPayment, transfers, merged };
  }

  /** A MacroDroid log: at least one line ending in " ~ YYYY-MM-DD HH:MM:SS". */
  const looksLikeLog = (text) =>
    / ~ \d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}[ \t]*$/m.test(String(text || ''));

  return { parse, pairKey, looksLikeLog, amounts, toCents, appKey, cardKey, isWalletApp };
})();
