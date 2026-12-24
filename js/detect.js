/* Smart import detection: works out which column/key holds the date, amount and
   description in an arbitrary bank CSV or an export from another expenses app.

   Two independent signals, combined:
     1. Header names, in several languages (data/date/fecha/datum, importo/amount/
        monto/betrag, descrizione/description/concepto/verwendungszweck, …).
     2. The values themselves — how many rows parse as a date, as a number, how
        long the text is. Content wins when headers are missing or unhelpful,
        which is what makes this survive unknown formats.

   Also handles: preamble junk above the header, missing header row, ,/;/tab/|
   delimiters, EU vs US decimal conventions, debit/credit column pairs, and
   JSON arrays (possibly nested under a wrapper key). */
'use strict';

const Detect = (() => {
  const HEADER_HINTS = {
    date: ['data contabile', 'data valuta', 'data operazione', 'data', 'date', 'fecha',
      'datum', 'booking date', 'transaction date', 'value date', 'completed date',
      'giorno', 'day', 'time', 'timestamp', 'started date'],
    amount: ['importo', 'amount', 'monto', 'betrag', 'valore', 'value', 'total', 'totale',
      'sum', 'somma', 'montant', 'saldo movimento', 'transaction amount'],
    debit: ['addebiti', 'addebito', 'dare', 'debit', 'uscite', 'uscita', 'spese', 'withdrawal',
      'paid out', 'debito', 'expense', 'money out'],
    credit: ['accrediti', 'accredito', 'avere', 'credit', 'entrate', 'entrata', 'deposit',
      'paid in', 'income', 'money in'],
    description: ['descrizione', 'description', 'causale', 'beneficiario', 'dettagli',
      'operazione', 'concepto', 'verwendungszweck', 'note', 'notes', 'memo', 'payee',
      'merchant', 'name', 'reference', 'title', 'category description', 'details'],
    category: ['categoria', 'category', 'kategorie', 'categoría'],
    account: ['conto', 'account', 'cuenta', 'konto', 'wallet'],
    currency: ['valuta', 'currency', 'divisa', 'währung', 'moneda'],
    type: ['tipo', 'type', 'tipologia', 'income/expense', 'transaction type']
  };

  const norm = (s) => String(s == null ? '' : s).toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\/ ]+/g, ' ')
    .replace(/\s+/g, ' ').trim();

  function headerScore(header, kind) {
    const h = norm(header);
    if (!h) return 0;
    let best = 0;
    for (const hint of HEADER_HINTS[kind]) {
      if (h === hint) best = Math.max(best, 1);
      else if (h.startsWith(hint) || h.endsWith(hint)) best = Math.max(best, 0.85);
      else if (h.includes(hint)) best = Math.max(best, 0.7);
    }
    return best;
  }

  /* ---- value sniffing ---- */

  const DATE_PATTERNS = [
    /^\d{4}-\d{1,2}-\d{1,2}(?:[T ]|$)/,          // ISO
    /^\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}$/,     // D/M/Y or M/D/Y
    /^\d{1,2}\s+[a-zà-ú]{3,}\.?\s+\d{2,4}$/i,    // 3 luglio 2026
    /^[a-zà-ú]{3,}\.?\s+\d{1,2},?\s+\d{2,4}$/i   // July 3, 2026
  ];

  const looksDate = (v) => {
    const s = CSV.withoutTime(v);
    if (!s) return false;
    return DATE_PATTERNS.some((re) => re.test(s));
  };

  /** Does this look like a money value? (tolerates €, %, thousands, minus, parens) */
  function looksAmount(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s) return false;
    if (!/\d/.test(s)) return false;
    if (/[a-z]{3,}/i.test(s.replace(/eur|usd|gbp|chf/gi, ''))) return false;
    return /^[-+(\u2212]?\s*[€$£]?\s*[\d.,\s]+\s*[€$£]?\s*(eur|usd|gbp|chf)?\s*[-+)\u2212]?$/i.test(s);
  }

  const ratio = (rows, col, fn) => {
    let ok = 0, seen = 0;
    for (const r of rows) {
      const v = r[col];
      if (v == null || String(v).trim() === '') continue;
      seen++;
      if (fn(v)) ok++;
    }
    return seen ? ok / seen : 0;
  };

  const avgTextLen = (rows, col) => {
    let total = 0, n = 0;
    for (const r of rows) {
      const v = String(r[col] == null ? '' : r[col]).trim();
      if (!v) continue;
      total += v.length; n++;
    }
    return n ? total / n : 0;
  };

  /** How many distinct non-empty values (helps spot category/type columns). */
  const distinct = (rows, col) => {
    const set = new Set();
    rows.forEach((r) => {
      const v = String(r[col] == null ? '' : r[col]).trim();
      if (v) set.add(v.toLowerCase());
    });
    return set.size;
  };

  /**
   * Pick the best column for each role.
   * columns: array of header names (may be empty strings when headerless)
   * rows: array of arrays (or array of objects keyed by the same names)
   */
  function detectColumns(columns, rows) {
    const sample = rows.slice(0, 40);
    const cand = columns.map((name, i) => {
      const key = Array.isArray(sample[0]) ? i : name;
      return {
        i, name, key,
        dateRatio: ratio(sample, key, looksDate),
        amountRatio: ratio(sample, key, looksAmount),
        textLen: avgTextLen(sample, key),
        distinct: distinct(sample, key)
      };
    });

    const pick = (kind, scorer) => {
      let best = null, bestScore = 0;
      for (const c of cand) {
        const s = scorer(c) + headerScore(c.name, kind) * 1.2;
        if (s > bestScore) { bestScore = s; best = c; }
      }
      return bestScore > 0.5 ? { ...best, score: bestScore } : null;
    };

    const date = pick('date', (c) => c.dateRatio * 2);
    // Amount: numeric-looking, and not the date column
    const amountCands = cand
      .filter((c) => c.amountRatio > 0.6 && (!date || c.i !== date.i))
      .sort((a, b) => (b.amountRatio + headerScore(b.name, 'amount')) -
        (a.amountRatio + headerScore(a.name, 'amount')));

    const debit = pick('debit', (c) => (c.amountRatio > 0.4 ? 0.3 : 0));
    const credit = pick('credit', (c) => (c.amountRatio > 0.4 ? 0.3 : 0));
    const hasPair = debit && credit && debit.i !== credit.i &&
      headerScore(debit.name, 'debit') > 0.6 && headerScore(credit.name, 'credit') > 0.6;

    // Description: the wordiest column that isn't date/amount
    const usedIdx = new Set([date && date.i, ...amountCands.slice(0, 2).map((c) => c.i)]
      .filter((x) => x != null));
    const descCands = cand
      .filter((c) => !usedIdx.has(c.i))
      .map((c) => ({ c, s: Math.min(c.textLen / 18, 1.2) + headerScore(c.name, 'description') * 1.5 }))
      .sort((a, b) => b.s - a.s);

    const category = pick('category', (c) =>
      (c.distinct > 1 && c.distinct <= Math.max(3, sample.length / 2) && c.textLen < 24 ? 0.25 : 0));

    return {
      date, amount: amountCands[0] || null, debit, credit, pair: !!hasPair,
      description: descCands.length ? descCands[0].c : null,
      category: category && (!descCands.length || category.i !== descCands[0].c.i) ? category : null,
      candidates: cand
    };
  }

  /* ---- Direction column: unsigned amount + a separate expense/income marker ----
     Common shapes: Uscita/Entrata · Debit/Credit · D/C · OUT/IN · -/+ ·
     Withdrawal/Deposit · Addebito/Accredito. */

  const EXPENSE_WORDS = ['expense', 'expenses', 'uscita', 'uscite', 'spesa', 'spese',
    'debit', 'debito', 'addebito', 'dare', 'withdrawal', 'withdraw', 'out', 'paid out',
    'payment', 'pagamento', 'egreso', 'gasto', 'ausgang', 'soll', 'd', '-'];
  const INCOME_WORDS = ['income', 'incomes', 'entrata', 'entrate', 'credit', 'credito',
    'accredito', 'avere', 'deposit', 'in', 'paid in', 'refund', 'rimborso', 'ingreso',
    'eingang', 'haben', 'c', '+'];

  /** The label of a direction cell, to compare and to show: norm() would turn both
      "+" and "-" into nothing. */
  function directionLabel(value) {
    const s = String(value == null ? '' : value).trim();
    return s === '+' ? '+' : /^[-\u2212]$/.test(s) ? '-' : norm(s);
  }

  /** 'expense' | 'income' | null for a single cell value. */
  function classifyDirection(value) {
    const v = directionLabel(value);
    if (!v) return null;
    if (EXPENSE_WORDS.includes(v)) return 'expense';
    if (INCOME_WORDS.includes(v)) return 'income';
    // Fall back to a contained word (e.g. "card payment", "bank deposit")
    if (EXPENSE_WORDS.some((w) => w.length > 2 && v.includes(w))) return 'expense';
    if (INCOME_WORDS.some((w) => w.length > 2 && v.includes(w))) return 'income';
    return null;
  }

  /**
   * Find a column that says whether each row is money in or money out.
   * Wants low cardinality and values that read as directions.
   */
  function detectDirectionColumn(columns, rows, skipIdx) {
    const sample = rows.slice(0, 60);
    let best = null, bestScore = 0;
    columns.forEach((name, i) => {
      if (skipIdx && skipIdx.has(i)) return;
      const key = Array.isArray(sample[0]) ? i : name;
      const values = sample.map((r) => r[key]).filter((v) => String(v == null ? '' : v).trim());
      if (!values.length) return;
      const uniq = new Set(values.map(directionLabel));
      if (uniq.size < 1 || uniq.size > 6) return;          // must be a small label set
      const known = values.filter((v) => classifyDirection(v)).length / values.length;
      if (known < 0.8) return;
      // Both directions present is the strongest signal
      const kinds = new Set(values.map((v) => classifyDirection(v)).filter(Boolean));
      const score = known + (kinds.size > 1 ? 0.6 : 0) + headerScore(name, 'type') * 0.8;
      if (score > bestScore) { bestScore = score; best = { i, name, key, values: [...uniq] }; }
    });
    return bestScore > 0.9 ? best : null;
  }

  /* ---- Cash withdrawals ----
     A withdrawal is not spending: it moves money from the bank to your pocket.
     Deliberately conservative — bare "ATM" is NOT a match, because ATM is also
     Milan's transport operator and would swallow travel tickets. A withdrawal
     word must be present. */
  const WITHDRAWAL_WORDS = ['prelievo', 'prelevamento', 'prelev', 'bancomat',
    'withdrawal', 'withdraw', 'cash advance', 'retrait', 'abhebung', 'geldautomat',
    'cajero', 'retirada', 'contante atm', 'cash out'];

  function looksWithdrawal(note) {
    const v = norm(note);
    if (!v) return false;
    if (WITHDRAWAL_WORDS.some((w) => v.includes(w))) return true;
    // "ATM" only counts alongside an explicit cash/withdrawal hint
    return /\batm\b/.test(v) && /\b(cash|contant|withdraw|prelie)/.test(v);
  }

  /**
   * Decide the date convention for a column of values.
   * Returns 'iso' | 'dmy' | 'mdy' | 'text', plus `ambiguous` when both D/M and
   * M/D parse everywhere (no value above 12 in either position).
   */
  function detectDateFormat(values) {
    let iso = 0, dmyOnly = 0, mdyOnly = 0, both = 0, text = 0, n = 0;
    for (const raw of values) {
      const s = CSV.withoutTime(raw);
      if (!s) continue;
      n++;
      if (/^\d{4}-\d{1,2}-\d{1,2}/.test(s)) { iso++; continue; }
      const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
      if (m) {
        const a = +m[1], b = +m[2];
        if (a > 12 && b <= 12) dmyOnly++;
        else if (b > 12 && a <= 12) mdyOnly++;
        else both++;
        continue;
      }
      if (/[a-zà-ú]{3,}/i.test(s)) text++;
    }
    if (!n) return { format: 'dmy', ambiguous: false, confidence: 0 };
    if (iso / n > 0.7) return { format: 'iso', ambiguous: false, confidence: iso / n };
    if (text / n > 0.7) return { format: 'text', ambiguous: false, confidence: text / n };
    if (dmyOnly && !mdyOnly) return { format: 'dmy', ambiguous: false, confidence: 1 };
    if (mdyOnly && !dmyOnly) return { format: 'mdy', ambiguous: false, confidence: 1 };
    if (dmyOnly && mdyOnly) {
      // Conflicting evidence — go with the majority but flag it
      const f = dmyOnly >= mdyOnly ? 'dmy' : 'mdy';
      return { format: f, ambiguous: true, confidence: 0.5 };
    }
    // Every value fits both readings (all day/month <= 12): default to DD/MM (EU)
    return { format: 'dmy', ambiguous: both > 0, confidence: 0.5 };
  }

  /** Parse a date string using a detected convention -> 'YYYY-MM-DD' or null. */
  const MONTHS = {
    gen: 1, ene: 1, jan: 1, feb: 2, mar: 3, apr: 4, abr: 4, mag: 5, may: 5, mai: 5,
    giu: 6, jun: 6, lug: 7, jul: 7, ago: 8, aug: 8, set: 9, sep: 9, ott: 10, oct: 10, okt: 10,
    nov: 11, dic: 12, dec: 12, dez: 12
  };

  const monthNo = (word) => MONTHS[word.slice(0, 3).toLowerCase()];
  const yearOf = (y) => (y.length > 2 ? +y : +y + (+y >= 70 ? 1900 : 2000));

  function parseDateSmart(value, format) {
    const s = CSV.withoutTime(value);
    if (!s) return null;
    let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return CSV.isoDay(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
    if (m) {
      const [day, mon] = format === 'mdy' ? [+m[2], +m[1]] : [+m[1], +m[2]];
      return CSV.isoDay(yearOf(m[3]), mon, day);
    }
    m = s.match(/^(\d{1,2})\s+([a-zà-ú]{3,})\.?\s+(\d{2,4})$/i);
    if (m && monthNo(m[2])) return CSV.isoDay(yearOf(m[3]), monthNo(m[2]), +m[1]);
    m = s.match(/^([a-zà-ú]{3,})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/i);
    if (m && monthNo(m[1])) return CSV.isoDay(yearOf(m[3]), monthNo(m[1]), +m[2]);
    /* The browser's own parser only for a month in words and a full year ("Fri Jul 03 2026").
       It reads plain numbers as month/day, and makes a date out of "Bar 12". */
    if (!/\b\d{4}\b/.test(s) || !(s.match(/[a-zà-ú]{3,}/gi) || []).some(monthNo)) return null;
    const t = new Date(Date.parse(s));
    return isNaN(t) ? null : CSV.isoDay(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }

  /**
   * Work out the decimal convention for a column of money strings.
   * '1.234,56' -> 'eu' · '1,234.56' -> 'us'. Falls back to per-value heuristics.
   */
  function detectAmountFormat(values) {
    let eu = 0, us = 0;
    for (const raw of values) {
      const s = String(raw == null ? '' : raw).replace(/[^\d.,]/g, '');
      if (!s) continue;
      const lastC = s.lastIndexOf(','), lastD = s.lastIndexOf('.');
      // Both separators present: the rightmost one is the decimal point
      if (lastC >= 0 && lastD >= 0) { (lastC > lastD ? eu++ : us++); continue; }
      // Only one separator: exactly three digits after it means it groups
      // thousands (1.234 EU / 1,234 US); anything else is a decimal point,
      // so "21.7" and "21.70" both read as US, "21,7" and "21,70" as EU.
      if (lastC >= 0) { (s.length - lastC - 1 === 3 ? us++ : eu++); continue; }
      if (lastD >= 0) { (s.length - lastD - 1 === 3 ? eu++ : us++); }
    }
    return { format: eu >= us ? 'eu' : 'us', confidence: Math.max(eu, us) / Math.max(1, eu + us) };
  }

  /** Parse money with a known convention. Returns a signed Number or null. */
  function parseAmountSmart(value, format) {
    let s = String(value == null ? '' : value).trim();
    if (!s) return null;
    let neg = false;
    s = s.replace(/\u2212/g, '-');             // a typographic minus, as the app shows it
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/[€$£]|eur|usd|gbp|chf/gi, '').replace(/\s/g, '');
    if (s.startsWith('+')) s = s.slice(1);
    if (s.startsWith('-')) { neg = !neg; s = s.slice(1); }
    else if (/[-+]$/.test(s)) { if (s.endsWith('-')) neg = !neg; s = s.slice(0, -1); }
    if (!s) return null;
    s = format === 'us' ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
    const n = Number(s);
    if (!isFinite(n)) return null;
    return neg ? -n : n;
  }

  /**
   * Find the header row in a CSV that may start with preamble junk.
   * Returns { headerIndex, hasHeader } — headerIndex is the row to use as names.
   */
  function findHeaderRow(rows) {
    const width = Math.max(...rows.slice(0, 30).map((r) => r.length));
    for (let i = 0; i < Math.min(rows.length, 25); i++) {
      const r = rows[i];
      if (r.length < Math.max(2, width - 1)) continue;         // short preamble line
      const filled = r.filter((c) => String(c).trim() !== '').length;
      if (filled < Math.max(2, r.length - 1)) continue;
      const named = r.filter((c) =>
        Object.keys(HEADER_HINTS).some((k) => headerScore(c, k) > 0.6)).length;
      const numeric = r.filter((c) => looksAmount(c) || looksDate(c)).length;
      if (named >= 2 && numeric === 0) return { headerIndex: i, hasHeader: true };
      // A row of values right at the top means there is no header at all
      if (i === 0 && numeric >= 2) return { headerIndex: -1, hasHeader: false };
    }
    // Fall back: treat row 0 as a header when it isn't obviously data
    const first = rows[0] || [];
    const dataLike = first.filter((c) => looksAmount(c) || looksDate(c)).length;
    return dataLike >= 2 ? { headerIndex: -1, hasHeader: false } : { headerIndex: 0, hasHeader: true };
  }

  /** Locate the transactions array inside an arbitrary JSON export. */
  function findRecordArray(json) {
    if (Array.isArray(json)) return json;
    if (!json || typeof json !== 'object') return null;
    const preferred = ['transactions', 'data', 'items', 'records', 'entries', 'rows',
      'expenses', 'operations', 'movements'];
    for (const k of preferred) {
      if (Array.isArray(json[k]) && json[k].length && typeof json[k][0] === 'object') return json[k];
    }
    let best = null;
    for (const v of Object.values(json)) {
      if (Array.isArray(v) && v.length && typeof v[0] === 'object' &&
          (!best || v.length > best.length)) best = v;
      else if (v && typeof v === 'object') {
        const nested = findRecordArray(v);
        if (nested && (!best || nested.length > best.length)) best = nested;
      }
    }
    return best;
  }

  /* ================= Yearly sheets: a category × month grid =================
     A budget spreadsheet's Uscite / Entrate sheet, or the app's own "The year"
     export: a row of twelve month headers, a column of line names to its left,
     optionally a sparser column of group names further left, and one amount per
     line per month. See docs/design/annual-overview.md §5. */

  const MONTH_WORDS = [
    ['gennaio', 'gen', 'january', 'jan', 'enero', 'ene', 'janvier', 'janv', 'januar'],
    ['febbraio', 'feb', 'february', 'febrero', 'fevrier', 'fevr', 'fev', 'februar'],
    ['marzo', 'mar', 'march', 'mars', 'marz', 'maerz', 'mrz'],
    ['aprile', 'apr', 'april', 'abril', 'abr', 'avril', 'avr'],
    ['maggio', 'mag', 'may', 'mayo', 'mai'],
    ['giugno', 'giu', 'june', 'jun', 'junio', 'juin', 'juni'],
    ['luglio', 'lug', 'july', 'jul', 'julio', 'juillet', 'juil', 'juli'],
    ['agosto', 'ago', 'august', 'aug', 'aout'],
    ['settembre', 'set', 'sett', 'september', 'sep', 'sept', 'septiembre', 'septembre'],
    ['ottobre', 'ott', 'october', 'oct', 'octubre', 'octobre', 'oktober', 'okt'],
    ['novembre', 'nov', 'november', 'noviembre'],
    ['dicembre', 'dic', 'december', 'dec', 'diciembre', 'decembre', 'dezember', 'dez']
  ];
  const MONTH_OF = new Map();
  MONTH_WORDS.forEach((words, m) => words.forEach((w) => MONTH_OF.set(w, m)));

  const fullYear = (s) => {
    const n = Number(s);
    if (!isFinite(n)) return null;
    if (String(s).length === 2) return 2000 + n;
    return n >= 1900 && n <= 2100 ? n : null;
  };

  /** What month a header cell could be: [{ m, y? }], several when a date like
      01/02/2025 reads both ways. Empty when it's not a month at all. */
  function monthCandidates(cell) {
    const raw = String(cell == null ? '' : cell).trim();
    if (!raw) return [];
    let mt;
    // Spreadsheet serial (days since 1899-12-30), as raw cell values come out
    if ((mt = raw.match(/^(\d{5})(?:\.0+)?$/))) {
      const d = new Date(Date.UTC(1899, 11, 30) + Number(mt[1]) * 86400000);
      return d.getUTCDate() === 1 ? [{ m: d.getUTCMonth(), y: d.getUTCFullYear() }] : [];
    }
    if ((mt = raw.match(/^(\d{4})[-\/.](\d{1,2})(?:[-\/.](\d{1,2}))?(?:[T ].*)?$/))) {
      const m = Number(mt[2]) - 1;
      return m >= 0 && m < 12 ? [{ m, y: Number(mt[1]) }] : [];
    }
    if ((mt = raw.match(/^(\d{1,2})[-\/.](\d{4}|\d{2})$/))) {
      const m = Number(mt[1]) - 1;
      return m >= 0 && m < 12 ? [{ m, y: fullYear(mt[2]) }] : [];
    }
    if ((mt = raw.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/))) {
      const a = Number(mt[1]), b = Number(mt[2]), y = fullYear(mt[3]);
      const out = [];
      if (b >= 1 && b <= 12) out.push({ m: b - 1, y });   // D/M/Y
      if (a >= 1 && a <= 12 && a !== b) out.push({ m: a - 1, y });   // M/D/Y
      return out;
    }
    if ((mt = raw.match(/^(\d{1,2})$/))) {
      const m = Number(mt[1]) - 1;
      return m >= 0 && m < 12 ? [{ m }] : [];
    }
    // A month name, optionally with a year: "gen", "Gen 2026", "January '25", "janv.-25"
    const words = norm(raw.replace(/['’]/g, ' ')).replace(/[\/]/g, ' ').split(' ').filter(Boolean);
    if (!words.length || words.length > 2) return [];
    const m = MONTH_OF.get(words[0].replace(/\.$/, ''));
    if (m === undefined) return [];
    if (words.length === 1) return [{ m }];
    const y = /^\d{2}$|^\d{4}$/.test(words[1]) ? fullYear(words[1]) : null;
    return y ? [{ m, y }] : [];
  }

  /** The column where January starts, if `row` has January → December in twelve
      consecutive cells; with the year the headers carry, when they agree. */
  function monthHeader(row) {
    const cands = row.map(monthCandidates);
    for (let start = 0; start + 12 <= row.length; start++) {
      let ok = true;
      const years = [];
      for (let i = 0; i < 12 && ok; i++) {
        const hit = cands[start + i].find((c) => c.m === i);
        if (!hit) ok = false;
        else if (hit.y) years.push(hit.y);
      }
      if (!ok) continue;
      const y = years.length === 12 && years.every((v) => v === years[0]) ? years[0] : null;
      return { start, year: y };
    }
    return null;
  }

  const TOTAL_LABEL = /^(totale|totali|total|totals|subtotal|subtotale|somma|sum|summe|gesamt)\b/;
  const SUMMARY_LABELS = new Set(['entrate', 'uscite', 'income', 'expenses', 'net', 'netto',
    'risparmi', 'risparmi netti', 'savings', 'net savings', 'saldo', 'saldo finale',
    'saldo iniziale', 'balance', 'ending balance', 'starting balance', 'opening balance',
    'closing balance', 'bilancio', 'avanzo', 'differenza']);
  const TYPE_WORDS = {
    expense: ['uscite', 'uscita', 'spese', 'spesa', 'expenses', 'expense', 'costs', 'costi',
      'gastos', 'ausgaben', 'depenses', 'outgoings', 'spending'],
    income: ['entrate', 'entrata', 'income', 'incomes', 'ricavi', 'earnings', 'revenue',
      'ingresos', 'einnahmen', 'revenus', 'incassi']
  };
  /** 'expense' | 'income' | null from free text: a section title or a file name. */
  function gridTypeOf(text) {
    const words = norm(text).split(/[ \/]+/);
    for (const type of ['expense', 'income']) {
      if (TYPE_WORDS[type].some((w) => words.includes(w))) return type;
    }
    return null;
  }

  const isText = (v) => {
    const s = String(v == null ? '' : v).trim();
    return s !== '' && !looksAmount(s) && !/^[\d.,\s]+$/.test(s);
  };

  /**
   * Find yearly grids in parsed CSV rows. Returns null when there's no month header
   * row, otherwise:
   *   { sections: [{ title, type, typeFrom, lines: [{ group, name, values, placeholder }],
   *                  emptyLines, negatives }],
   *     year, yearFrom ('file name' | 'headers' | null), summary, startingBalance }
   * values: 12 numbers or null (empty or zero). Lines with no amount at all are
   * counted in emptyLines rather than returned. `summary` is set when a section is
   * made of overview lines (income, expenses, net, balance): a Riepilogo sheet,
   * which repeats the other sheets and must not be imported as categories.
   */
  function detectGrid(rows, filename) {
    const headers = [];
    rows.forEach((r, i) => {
      const h = monthHeader(r);
      if (h) headers.push(Object.assign({ row: i }, h));
    });
    if (!headers.length) return null;

    // One decimal convention for the whole file, from every month cell
    const cells = [];
    headers.forEach((h, k) => {
      const end = k + 1 < headers.length ? headers[k + 1].row : rows.length;
      for (let i = h.row + 1; i < end; i++) {
        for (let c = h.start; c < h.start + 12; c++) {
          const v = rows[i][c];
          if (typeof v === 'string' && v.trim() !== '') cells.push(v);   // numbers need no guessing
        }
      }
    });
    const fmt = detectAmountFormat(cells).format;
    // A workbook hands over real numbers; a CSV, text in some convention
    const money = (v) => (typeof v === 'number' ? v : parseAmountSmart(v, fmt));

    const sections = headers.map((h, k) => {
      const end = k + 1 < headers.length ? headers[k + 1].row : rows.length;
      const body = rows.slice(h.row + 1, end);
      // Label column: the text column left of January with the most values
      let labelCol = -1, best = 0;
      for (let c = 0; c < h.start; c++) {
        const n = body.filter((r) => isText(r[c])).length;
        if (n > best) { best = n; labelCol = c; }
      }
      // Group column: a sparser text column further left
      let groupCol = -1, gBest = 0;
      for (let c = 0; c < labelCol; c++) {
        const n = body.filter((r) => isText(r[c])).length;
        if (n > gBest && n < best) { gBest = n; groupCol = c; }
      }
      // Title: text in the header row left of January, else the row above it
      const titleOf = (r) => (r || []).slice(0, h.start).map((v) => String(v == null ? '' : v).trim())
        .filter((v) => v && !/^(group|gruppo|categoria|category|riga n\.?)$/i.test(v)).join(' ');
      const title = titleOf(rows[h.row]) || titleOf(rows[h.row - 1]);

      const lines = [];
      let group = null, emptyLines = 0, negatives = 0;
      for (const r of body) {
        if (groupCol >= 0 && isText(r[groupCol])) group = String(r[groupCol]).trim();
        if (labelCol < 0) break;
        const name = String(r[labelCol] == null ? '' : r[labelCol]).trim();
        if (!name || TOTAL_LABEL.test(norm(name))) continue;
        // A minus cell is money back (the sheet's SUM takes it off): kept apart, as
        // `refunds`, so `values` stays what was spent or earned
        const values = [], refunds = [];
        for (let m = 0; m < 12; m++) {
          const v = money(r[h.start + m]);
          if (v != null && v < 0) negatives++;
          values.push(v != null && v > 0 ? Math.round(v * 100) / 100 : null);
          refunds.push(v != null && v < 0 ? Math.round(-v * 100) / 100 : null);
        }
        if (values.every((v) => v == null) && refunds.every((v) => v == null)) { emptyLines++; continue; }
        lines.push({ group, name, values, refunds, placeholder: /^\[.*\]$/.test(name) });
      }
      const type = gridTypeOf(title);
      const summary = lines.length >= 2 && lines.every((l) => SUMMARY_LABELS.has(norm(l.name).replace(/ ?:$/, '')));
      return { title, type: type || gridTypeOf(filename || '') || 'expense',
        typeFrom: type ? 'title' : gridTypeOf(filename || '') ? 'file name' : null,
        lines, emptyLines, negatives, summary, headerYear: h.year };
    });

    // Year: the file name, else headers that agree on a plausible year
    let year = null, yearFrom = null;
    const fy = String(filename || '').match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/);
    if (fy) { year = Number(fy[1]); yearFrom = 'file name'; }
    else {
      const hy = sections.map((s) => s.headerYear).filter(Boolean);
      if (hy.length && hy.every((v) => v === hy[0]) && hy[0] >= 2005) { year = hy[0]; yearFrom = 'headers'; }
    }

    sections.forEach((s) => { delete s.headerYear; });
    return { sections, year, yearFrom, summary: sections.some((s) => s.summary),
      startingBalance: findStartingBalance(rows) };
  }

  /** "Saldo iniziale: 20.643" anywhere in these rows, or null. */
  function findStartingBalance(rows) {
    for (const r of rows) {
      const i = r.findIndex((v) => /^(saldo iniziale|starting balance|opening balance)\b/.test(norm(v)));
      if (i < 0) continue;
      const v = r.slice(i + 1).find((x) => String(x == null ? '' : x).trim() !== '');
      // Its own convention: on a settings sheet it may be the only number around
      const n = v == null ? null : typeof v === 'number' ? v
        : parseAmountSmart(v, detectAmountFormat([v]).format);
      if (n != null) return Math.round(n * 100) / 100;
    }
    return null;
  }

  /**
   * Every yearly grid in a workbook, as one grid the wizard can take: each sheet's
   * sections, titled by the sheet when they have no title of their own.
   *   sheets: [{ name, rows, numbers, formulas }] (XLSX.read)
   * Returns null when no sheet has one; otherwise detectGrid's shape plus
   * `skipped: [{ name, why: 'summary' | 'no grid' }]`. A sheet is a summary when
   * its lines are overview lines, or when every number in it is a formula: it only
   * restates the other sheets.
   */
  function detectWorkbookGrid(sheets, filename) {
    const found = [], skipped = [];
    let startingBalance = null;
    for (const s of sheets) {
      if (startingBalance == null) startingBalance = findStartingBalance(s.rows);
      const g = detectGrid(s.rows, s.name + ' ' + (filename || ''));
      if (!g || !g.sections.some((x) => x.lines.length)) { skipped.push({ name: s.name, why: 'no grid' }); continue; }
      if (g.summary || (s.numbers > 0 && s.formulas === s.numbers)) { skipped.push({ name: s.name, why: 'summary' }); continue; }
      g.sections.forEach((x) => { if (!x.title) x.title = s.name; });
      found.push(g);
    }
    if (!found.length) return null;
    // The year: the file name, else the first sheet that knows
    const fy = String(filename || '').match(/(?:^|[^\d])((?:19|20)\d{2})(?:[^\d]|$)/);
    const withYear = found.find((g) => g.year && g.yearFrom === 'headers');
    return {
      sections: found.flatMap((g) => g.sections),
      year: fy ? Number(fy[1]) : withYear ? withYear.year : null,
      yearFrom: fy ? 'file name' : withYear ? 'headers' : null,
      summary: false, startingBalance, skipped
    };
  }

  /* ================= A plan: one row per month =================
     A budget planner's year sheet: a "Mese" / "Month" header, then a row per month
     with the planned income and spending by category across. The columns the sheet
     works out itself (planned totals, actuals, balances, what's left) aren't the
     plan: the plan is the columns typed in. A planned total is kept only as a
     fallback, for a sheet that has nothing else. See docs/design/monthly-plan.md. */
  const PLAN_MONTH_HEAD = /^(mese|mesi|month|months|mes|mois|monat)$/;
  const PLAN_KINDS = [
    // What happened, not what's planned: actuals, balances, what's left
    ['skip', /\breal|effettiv|actual|consuntiv|saldo|balance|residu|rimast|rimanent|remaining|\bleft\b|cumul|differenz|scostam|variance|netto|\bnet\b|risparmi|saving/],
    ['spendTotal', /spese previste|uscite previste|budget|totale (uscite|spese)|(uscite|spese) totali|planned spending|total (spending|expenses)/],
    ['incomeTotal', /entrate previste|totale entrate|entrate totali|planned income|total income/],
    ['skip', /^(totale?|total|somma|sum)$/],
    ['income', /stipend|entrat|salar|income|bonus|reddit|pension|tredicesim|quattordicesim|\bpaga\b|wage|guadagn|earning|provent/]
  ];
  const planColumnKind = (name) => {
    const h = norm(name);
    const hit = PLAN_KINDS.find(([, re]) => re.test(h));
    return hit ? hit[0] : 'expense';
  };
  const yearIn = (cell) => {
    const s = String(cell == null ? '' : cell).trim();
    if (/^(19|20)\d{2}$/.test(s)) return Number(s);
    const m = s.match(/(?:^|\D)((?:19|20)\d{2})(?:\D|$)/);
    return m ? Number(m[1]) : null;
  };

  /**
   * A plan table in `rows`, or null:
   *   { year, yearFrom, months: [m0, …] (one per month row, in order),
   *     columns: [{ name, kind, values: [number|null per month row] }],
   *     score } — kind: 'income' | 'expense' | 'incomeTotal' | 'spendTotal'.
   * `score` (typed-in columns) picks the best sheet of a workbook.
   */
  function detectPlanTable(rows, filename) {
    const cellStr = (c) => String(c == null ? '' : c).trim();
    for (let i = 0; i < Math.min(rows.length, 60); i++) {
      const c = (rows[i] || []).findIndex((v) => PLAN_MONTH_HEAD.test(norm(v)));
      if (c < 0) continue;
      // The month rows: a month name in that column, until the first row that isn't
      // (a TOTALE row, the next table). Blank rows in between are skipped.
      const monthRows = [];
      for (let r = i + 1; r < rows.length; r++) {
        const s = cellStr((rows[r] || [])[c]);
        if (!s) continue;
        const cands = /^\d/.test(s) ? [] : monthCandidates(s);
        if (cands.length !== 1) break;
        monthRows.push({ r, m: cands[0].m, y: cands[0].y || null });
      }
      const months = monthRows.map((x) => x.m);
      if (months.length < 3 || new Set(months).size !== months.length) continue;

      // Amounts: numbers as stored, text in whichever convention the sheet uses
      const text = [];
      monthRows.forEach(({ r }) => (rows[r] || []).forEach((v) => { if (typeof v === 'string') text.push(v); }));
      const fmt = detectAmountFormat(text).format;
      const valueOf = (v) => {
        if (typeof v === 'number') return isFinite(v) ? v : null;
        const s = cellStr(v);
        if (!s || /^[-–—]+$/.test(s)) return null;
        return parseAmountSmart(s, fmt);
      };
      const columns = [];
      (rows[i] || []).forEach((h, j) => {
        const name = cellStr(h).replace(/\s*\((€|eur|euro)\)\s*$/i, '').replace(/\s*€$/, '').trim();
        if (j === c || !name) return;
        const kind = planColumnKind(name);
        if (kind === 'skip') return;
        const values = monthRows.map(({ r }) => {
          const v = valueOf((rows[r] || [])[j]);
          return v == null ? null : Math.round(Math.abs(v) * 100) / 100;   // spending written as negatives
        });
        if (!values.some((v) => v > 0)) return;          // an empty column plans nothing
        columns.push({ name, kind, values });
      });
      const score = columns.filter((x) => x.kind === 'income' || x.kind === 'expense').length;
      if (!columns.length) continue;

      // The year: a cell above the table ("Anno di riferimento | 2027"), the month
      // cells ("Gen 2027"), else the file name
      let year = null, yearFrom = null;
      // A bare number is a year only next to a label saying so: 2000 could be an amount
      for (let r = 0; r < i && !year; r++) {
        const row = rows[r] || [];
        const labelled = row.some((v) => typeof v === 'string' && /\b(anno|year|jahr|ano|annee)\b/.test(norm(v)));
        for (const v of row) {
          const y = labelled || /[a-z]/i.test(String(v)) ? yearIn(v) : null;
          if (y) { year = y; yearFrom = 'sheet'; break; }
        }
      }
      if (!year) { const y = monthRows.find((x) => x.y); if (y) { year = y.y; yearFrom = 'sheet'; } }
      if (!year) { const y = yearIn(filename); if (y) { year = y; yearFrom = 'file name'; } }
      return { year, yearFrom, months, columns, score };
    }
    return null;
  }

  /** The best plan table of a workbook: the sheet with the most typed-in columns. */
  function detectWorkbookPlan(sheets, filename) {
    let best = null;
    for (const s of sheets) {
      const t = detectPlanTable(s.rows, s.name + ' ' + (filename || ''));
      if (t && (!best || t.score > best.score)) best = Object.assign(t, { sheet: s.name });
    }
    return best;
  }

  return {
    detectColumns, detectDateFormat, parseDateSmart, detectAmountFormat, parseAmountSmart,
    findHeaderRow, findRecordArray, detectDirectionColumn, directionLabel, classifyDirection, looksWithdrawal,
    looksDate, looksAmount, headerScore, norm, monthCandidates, monthHeader, detectGrid,
    detectWorkbookGrid, findStartingBalance, detectPlanTable, detectWorkbookPlan
  };
})();
