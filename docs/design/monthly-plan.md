# Design — a yearly plan, month by month

*Status: all phases built (diary Chapters 67–69; plan vs actual went into Trends' year table
rather than an Overview block; the history suggestion is last year's same month, offered in
the month's sheet). Written 2026-11-17, after looking at a 2027 Excel budget
plan (`data_test_add/`, kept out of git). Decisions to make are marked **▶ Decide**.*

---

## 1. The problem

The app has **one** monthly budget (`meta.budget = { amount, mode }`) and **one** limit per
category (`meta.categoryBudgets = { categoryId: amount }`). The same numbers apply to every
month.

Real years aren't flat. In a typical plan, leisure is 150 € most months but 900 € in August.
There are bonus months (+1.000 € in June and December), and four months are *planned* at a
loss because the bonuses pay for them. In today's app:

- **August looks like failure.** You'd be "750 € over" on leisure, and the spread-per-day
  allowance would shrink for spending you planned months ahead. The budget is loudest exactly
  when it should be calm.
- **The app can't say whether the year is on track.** It knows what you spent, not what you
  meant to save. "Planned to save 3.100 €, at 2.600 € with two months to go" isn't expressible.

Meanwhile the spreadsheet fails the other way. Its twelve month sheets are empty, because
logging every expense by hand into a daily grid is where these plans die. **The app already
fills in the "actual" side by itself** (Wallet, bank files, quick-add). The plan side is what's
missing.

## 2. The idea in one paragraph

**Today's budget and category limits stay the default. A plan is a set of month exceptions on
top of them, plus planned income.** August says "leisure 900 €, budget 2.150 €"; every month
you don't touch keeps today's numbers. Everything that reads a budget asks *"what's the budget
for this month?"* instead of reading the single value. A year view in Stats then shows plan
vs actual per month, and the running saving. That's the spreadsheet's *Riepilogo* sheet,
filled in automatically.

What it deliberately is **not**: a spreadsheet clone. No daily grid by category (the
transaction list already is that, with more detail), and no 12 × 9 grid to fill in on a phone.

## 3. Data model

One new meta key, `plan`:

```js
meta.plan = {
  income: 2000,                         // default planned income per month (optional)
  months: {
    '2027-06': { income: 3000 },                              // bonus month
    '2027-08': { budget: 2150, cats: { 'cat-svago': 900 }, note: 'Holidays' },
    '2027-12': { income: 3000, budget: 1600 }
  }
}
```

- **Month key `'YYYY-MM'`**, the same shape Trends already buckets by (`t.date.slice(0, 7)`).
- **Absent means "inherit the default".** Every field is optional, and a month that has no
  overrides left is deleted, so `months` only ever holds real exceptions.
- **Amounts in EUR, rounded to cents**, as everywhere else. EUR stays canonical.
- **Mode stays global** (`meta.budget.mode`, spread per day vs monthly cap). A per-month mode
  would add a control nobody asked for. **▶ Decide** (recommended: global).

### The resolver: one place that answers "what's the budget for this month?"

```js
budgetFor(y, m0)          // → plan.months[key].budget ?? meta.budget.amount ?? null
catLimitFor(catId, y, m0) // → plan.months[key].cats[catId] ?? meta.categoryBudgets[catId] ?? null
incomeFor(y, m0)          // → plan.months[key].income ?? plan.income ?? null
```

Every current reader switches to these. There are exactly five today:

| Reader | File | Today | With the plan |
|---|---|---|---|
| Budget card + daily allowance | `budget.js` `budgetStatus()` | `b.amount` | `budgetFor(y, m0)` |
| Category limit (Home, category sheet) | `budget.js` `catBudgetStatus()` | `catBudgets()[id]` | `catLimitFor(id, y, m0)` |
| "Pace this month" budget line | `views/stats-trends.js` | `bud.amount` | `budgetFor(cur.y, cur.m0)` |
| Calendar daily baseline | `views/stats-calendar.js` | `bud.amount / D` | `budgetFor(y, m0) / D` |
| Settings summary | `views/settings.js` | `bud.amount` | default, plus "· 3 months planned" |

**The allowance maths doesn't change at all.** `budgetStatus()` spreads whatever's left over
the days remaining. It just starts from August's number in August. That's the whole fix for
"August looks like failure".

`budgetStatus()` currently returns null with no default budget. With a plan, a month that has
its own budget works even without a default.

## 4. Trips: not counting the same money twice

This works already, if the plan respects one existing rule. **An expense inside a trip that
has a budget doesn't count in the monthly allowance** (`countsInBudget()`): the trip is its own
pot. So there are two consistent ways to plan the August holiday:

- **A. Raise August's budget** and don't give the trip a budget. Holiday spending comes out of
  the month.
- **B. Give the trip a budget** (say 800 €) and leave August's budget alone. Holiday spending
  comes out of the trip's pot.

Both are right; the mistake is doing both, which plans the money twice. So:

- **The year view counts trip budgets as planned spending**, split across months by days when
  a trip spans two. A trip budget *is* a plan.
- **The month sheet warns when both are set.** "August has a trip with its own 800 € budget.
  Trip spending already comes out of that, not this month."

This also lines up with IDEAS.md #2 (turning trips into general "pots"). Pots would join the
plan the same way trip budgets do, as planned spending outside the monthly allowance. Nothing
here blocks that idea or depends on it.

## 5. Planned income and saving

- **Planned income:** a default per month plus per-month overrides (the bonus months). Typed
  by you for now. Recurring income detection is IDEAS.md #1's missing piece; once it exists it
  can *suggest* this number.
- **Planned saving (month)** = planned income − month budget − trip budgets in that month.
- **Actual saving (month)** = income − expenses, the same definition as Stats' Net and the
  savings rate. Transfers are excluded as always.

**The honest gap.** Spending kept *outside* the allowance (categories marked "not daily
spending", one-offs you excluded) is real money, but it isn't in the month budget. So the
planned saving is optimistic by exactly that much. Rather than hide it, the year view shows it
as its own line, "outside the budget: 640 €". That's the same "say it out loud" rule the budget
card follows with "· 85 € excluded". **▶ Decide** (recommended: show it, don't fold it in).

## 6. What you'd see

### Editing: Budget → "Plan the year"
`openBudgetSheet()` gets a row **Plan by month ›**, which opens the year sheet:

```
 2027                                  ‹ ›
 ─────────────────────────────────────────
 Default        1.400 € · income 2.000 €
 ─────────────────────────────────────────
 Jan   1.400                     default
 …
 Jun   1.400   income 3.000          ●
 Aug   2.150   leisure 900    Holidays ●
 …
 ─────────────────────────────────────────
 Year: plan to save 3.100 €
```

Tap a month to open its sheet: budget, income, category limits (only the ones you change are
stored), a note, and **Same as default** to clear the month. A month you changed is marked ●.

**Raising a category raises the month.** If you set August leisure to 900 € (default 150 €),
the sheet offers *"Also raise August's budget by 750 €?"*, ticked by default. Without it, the
category limit rises but the allowance doesn't, and that's the exact problem we're fixing.
**▶ Decide** (recommended: offer it, ticked).

### Seeing it: Stats → Overview with **Year** selected
A new block, **Plan vs actual**, built on the existing rearrangeable-blocks system. Its builder
returns null unless the timeframe is a year and a plan exists, so nobody without a plan sees
an empty card.
- Bars per month: planned spending vs actual (the Riepilogo chart).
- A running line: planned saving vs actual saving to date.
- Tapping a month opens its month sheet.

**▶ Decide:** a block in Overview (recommended, nothing new to learn) vs a sixth Stats tab
"Plan" (more room, more navigation).

### Home
Nothing new to learn. The budget card's numbers become the month's numbers, and when the month
is planned the card says so: *"August plan · 2.150 €"*.

## 7. Getting a plan in without typing 108 numbers

1. **Only exceptions.** The default covers ordinary months; you type the handful that differ.
2. **Suggestions from history** (IDEAS.md "Suggest the budget from history"). For each month,
   the app offers what you actually spent. With a year of data it uses the *same month last
   year*: "Last August you spent 1.380 € — plan it?" This is the seasonal signal a flat
   average hides.
3. **Import an Excel plan** like `Budget.csv`: header row with *Mese*, one row per month,
   one column per category, plus the income columns. The import maps columns to categories by
   name and asks about the ones it can't place. It's a separate entry ("Import a plan"), not the
   transaction importer, because the shape is different: a month × category grid, not dated
   payments. Most parsing quirks are already handled: `CSV.parseAmount` reads `1.234,00 €` as
   1234 and `(100,00 €)` as −100, and `detect.js` copes with preamble rows and `;`. Excel's `-`
   and empty cells parse as "no amount", which is the right meaning for a plan: nothing
   planned for that cell. The `TOTALE` row is skipped.

## 8. Finding along the way: file encoding (a separate fix)

`pickFile()` reads every file with `readAsText(f)`, which assumes UTF-8. The Excel CSVs are
**Windows-1252**, so `€` and accented letters arrive as `�`. That isn't only a plan-import
problem: any bank CSV saved from Excel on Windows hits it today, mangling merchant names like
`CAFFÈ` and `PIÙ`. The fix is small and independent: read the bytes, and fall back to
`TextDecoder('windows-1252')` when UTF-8 decoding produces replacement characters. I'd ship it
on its own, before any of this.

## 9. Backups and merge

The backup is an explicit whitelist (`buildBackupPayload()` in `data/autosave.js`). **`plan`
must be added to it**, or a restore silently drops the whole plan. On **merge**
(`mergeBackup()`), following the existing rule "bring settings only where this device has
none", applied per month: months missing here are added, and existing months are left alone.
Category ids inside `cats` go through the same `catRemap` that `categoryBudgets` already uses.

Deleted categories leave orphan ids in `cats`. They're harmless, since lookups go by category,
and they're the same as `categoryBudgets` today.

## 10. Phases

| Phase | What | Why this order |
|---|---|---|
| 0 | Encoding fallback in `pickFile()` | Independent bug, tiny, helps every import |
| 1 | `meta.plan` + resolver; month overrides for budget and category limits; year and month sheets; all five readers; backup and merge | Fixes "August looks like failure". Useful alone. |
| 2 | Planned income; the "Plan vs actual" block with planned vs actual saving | The yearly "am I on track?" answer |
| 3 | Suggestions from history; Excel / CSV plan import | Makes it fast to set up; needs 1–2 to land in |

Each phase is its own release with its own diary chapter and cache bump.

## 11. Tests (per phase, in the existing style)

- Resolver: absent month → default; override wins; category override independent of the
  month budget; no default budget + overridden month still works.
- `budgetStatus()` with a pinned "today" in August: the allowance spreads 2.150 €, not 1.400 €.
- Trends pace line and calendar baseline read the month's budget.
- Backup: `plan` survives a round trip; merge adds missing months and remaps category ids.
- Phase 2: planned saving per month, including a trip budget split across two months; the
  "outside the budget" line.
- Phase 3: parsing `Budget.csv` as exported (Windows-1252, preamble, `TOTALE`, `-`,
  parentheses).

## 12. Decisions for you

1. **Mode per month or global?** Recommended: global.
2. **Raising a category offers to raise the month by the same amount?** Recommended: yes,
   ticked.
3. **Planned saving: show "outside the budget" spending as its own line?** Recommended: yes.
4. **Year view: a block in Overview, or a new Stats tab?** Recommended: a block.
5. **Ship the encoding fix (phase 0) first, on its own?** Recommended: yes.
