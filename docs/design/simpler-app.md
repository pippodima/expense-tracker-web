# Plan: a budget-first Home, and a calmer app

*Status: phases 1–3 built (diary Chapters 62–64); phases 4–5 to do. Written 2026-12-07. The plan comes from walking every
screen at iPhone size (375 × 812, dark mode) with the 2025 test workbook imported, an 800 €
daily budget, and six December expenses. Open choices are marked **▶ Decide**, each with a
recommendation.*

---

## Why

The app does a lot, but it shows almost everything at once. It also asks you to choose
things it could work out by itself. The feature that matters most, **"left to spend
today"**, is the third thing on Home, and a launch popup can cover it. When no budget is
set, the only way in is a checklist row that calls it "Optional".

What we're aiming for:

1. **Home answers one question: how much can I spend today?** The month comes second, and
   everything else comes after.
2. **One button per job.** The app works out the file type, the account and the mode. Rare
   options go under "More options".
3. **Colour means something.** Red means a warning, green means income or money left, and
   spending is plain text.
4. **Each screen gets one big number.** Everything around it stays quiet.

## Order of work

Each phase is its own commit, with tests, a diary chapter, and a `sw.js` cache bump.
Phases 1 and 2 matter most. Phases 3–5 can be reordered.

| # | Phase | What you notice |
|---|---|---|
| 1 | Budget-first Home | Opening the app shows today's allowance first, or asks you to set one |
| 2 | Quick fixes | Amounts look the same everywhere, there's less red, and there are no empty charts |
| 3 | One Import button | One button replaces five; the app works out the file type |
| 4 | Settings as grouped lists | Settings fits on about one screen, and Backup is two buttons |
| 5 | Stats and Activity | Fewer control bars, and imported months collapse to one row each |

---

## Phase 1 — Budget-first Home

### 1a. Hero and budget card become one block

Today the hero says "Left to spend today 11,96 €". The Budget card under it then says
"Today 12,80 € / 24,76 €", plus a long explanation line, a red "▼ 0,55 € vs base" next to
Tomorrow, and the month. In practice that's three blocks repeating the same figure.

The new block on Home, when a daily budget is set and you're in the current month:

```
Left to spend today
11,96 €                                   ← the one big number (green ≥ 0, red < 0)
▓▓▓▓▓▓▓▓▓░░░░░░░░  12,80 € spent of 24,76 €
Tomorrow 25,26 €                          ← plain text, no red

December        193,80 € of 800 €  ▓▓░░░░░░
606,20 € left · 24 days to go             Why it moved ›
```

- **"Why it moved ›"** opens a small sheet. It holds today's explanation ("▼ 1,05 € below
  the 25,81 € base, because 181,00 € was spent earlier, spread over the 25 days left"),
  the amounts left out of the budget, and Edit budget. The explanation itself stays as it
  is. It just moves off the main screen.
- **The line under the number** ("↑ 0,00 € ↓ 193,80 € net …") comes off the daily hero.
  Income and net belong to Stats.
- **Tomorrow's change** goes inside "Why it moved". No red or green for a few cents.
- **Monthly-cap mode:** the big number becomes "Left this month" (606,20 €) with the same
  bar. There's no Today or Tomorrow line.
- **A budgeted trip** still takes the hero, as it does today, and the monthly line stays
  below it.
- **Outlier prompts** ("3× your usual… leave it out?") stay, as one compact row under the
  block.

Code: `budgetCard()` and the hero section of `renderDashboard()` (`js/app/views/dashboard.js`,
`js/app/budget.js`). A new `openBudgetWhySheet(bs)` holds the explanation. The `budget`
block key in `BLOCKS.dashboard` stays, so saved arrangements still work.

### 1b. No budget yet: Home asks for one

The hero spot shows a setup card instead of "Net this month":

```
How much can you spend a day?
[   25   ] € a day          ⇄ switch to a month
≈ 775 € in December · what's left is spread over the days remaining
☑ Leave out fixed costs               (only shown if any look fixed; on by default)
[ Start ]                              Not now
```

- **Per day or per month.** You type either one, and the other figure updates as you
  type. Internally it's still saved as `meta.budget = { amount, mode: 'daily' }`, where
  amount is per day × days in the month. A day amount you enter is stored as well, in
  `meta.budget.perDay`, so next month shows the same daily figure. **▶ Decide:** should
  a per-day budget stay fixed per day (31 days → more for the month)? Recommended: yes.
  That's how people think about it, and `budgetStatus()` only needs `amount` worked out
  per month.
- **Suggested amount:** the median of your last 3 complete months of spending that counts
  towards the budget, divided by the days in the month and rounded to 1 €. If there's no
  history, leave the field empty with "e.g. 25".
- **"Leave out fixed costs"** appears only when some categories look fixed: present in
  at least 3 of the last 4 months, each time within 2 % (or 1 €) of their median. *Built
  tighter than first planned (±15 %), which called Dining fixed on a yearly sheet; and on by
  default, since rent left in eats the daily figure.* Ticking it
  adds them to `meta.budgetSkip.categories`, which is the same exclusion Settings already
  has, and the next line lists them ("Affitto/mutuo, Elettricità, Internet").
- **"Not now"** hides the card for 30 days and shows the month net instead. The
  "Set a budget" row in Settings stays available.
- The **Spread per day / Monthly cap** choice moves under "More options" in the budget
  sheet, with daily as the default.

Code: a new `budgetSetupCard()` and a reworked `openBudgetSheet()` that shares its inputs.
New helpers `suggestDailyBudget()` and `fixedCategoryCandidates()` go in `budget.js` and
are tested.

### 1c. What else sits on Home

New order, from the top:

1. Title row: **Home**, then the balance in readable size (`13.861,36 €`) instead of grey
   small print, then one **⋯** button.
2. The budget block (1a) or the setup card (1b). A budgeted trip goes here when one is
   running.
3. Top spending this month.
4. Any single notice that applies, in this order: storage warning › items to categorise ›
   backup. Never more than one at a time.

- **The ⋯ menu** holds Import Wallet notifications, Search, Hide amounts and Arrange
  blocks. **▶ Decide:** keep Wallet import as its own icon if you use it daily?
  Recommended: put it first in ⋯, because the Phase 3 import button covers it too.
- **Month arrows** come off Home. Home is about today and this month; earlier months live
  in Stats and Activity. **▶ Decide:** recommended. The alternative is to keep a small
  "December ›" label that opens the month picker.
- **Getting started:** the budget step leaves the checklist, because 1b covers it. The
  backup step leaves too, because the backup notice covers it. What's left is "Add your
  first expense" and "Import your history", so it only shows on a fresh install.
- **Backup:**
  - The banner becomes one quiet row at the bottom of Home ("Not backed up · Export").
  - The launch popup (`maybeRemindBackup`) only fires when a backup is overdue by the
    reminder settings, and never on the first day of use.
  - Today all three show at once.

### 1d. Bug: "0,00 €/day base" on past months

In daily mode, `budgetStatus()` only works out `dailyBase` for the current month, so any
other month prints "0,00 €/day base". The fix is to always set
`dailyBase = amount / D`. Covered by a test in `budget.test.js`.

### Phase 1 tests

- **`budget-card.test.js`:** rewritten for the new block. Checks:
  - the big number;
  - the "spent of" line;
  - Tomorrow in plain text;
  - no explanation line on the card, with that text now in the why sheet;
  - monthly-cap mode showing "Left this month".
- **New `budget-setup.test.js`:**
  - `suggestDailyBudget()` on empty and on real history;
  - `fixedCategoryCandidates()` picks rent and skips groceries;
  - entering per day vs per month stores the same `amount`.
- `budget.test.js`: the past-month `dailyBase`.
- Checked in the browser at 375 px with and without a budget.

---

## Phase 2 — Quick fixes

| Fix | Where |
|---|---|
| Always group thousands: `2.278,69 €`, not `2278,69 €` (add `useGrouping: 'always'`, which works in Safari 15.4+ and Node 26) | `js/util.js` formatters |
| Real minus sign: `−6.588 €`, not `-6588`. `Intl` uses a hyphen, so swap it to U+2212 inside `fmtEUR`, `fmtEURShort` and `fmtNum` | `js/util.js` |
| **Red only for warnings.** Spending is plain text. Red stays for over budget, a negative net, a negative balance and errors. Green stays for income and money left. Spending going up shows ▲ in plain text, not red | Stats tiles and comparison card (`stats.js`), biggest changes, `.tom-hint` |
| Category bar colours stay as they are, because they identify the category, not good or bad | none |
| The + button only on Home, Stats and Activity, not on Accounts or Settings | `show()` in `navigation.js` plus CSS |
| No empty charts: Income vs expenses and Net over time hide when the period has no dated rows and keep their one-line note ("Monthly totals: 2.455,13 € spent, 4.733,82 € earned") | `statsOverview()` |
| Trends: when the 6/12/24 window is empty but the year card has data, drop the big "No spending in the last 12 months" | `statsTrends()` |
| After a yearly import, Stats opens on that year's December instead of the current month | end of `openGridMapping()` |
| Activity rows stop repeating their name: when the title (the note) equals the category name, the sub-line drops it, so "📅 Monthly total · Affitto/mutuo · Checking" becomes "Monthly total · Checking" | `txRow()` |
| Biggest changes: don't cut category names short; show only the change amount and put "20 € → 366 €" on a second line | `comparisonCard()` |
| Swipe tip shows as a toast, not a line wedged between rows | `maybeShowSwipeHint()` |

Tests: a formatting test for grouping and the minus sign, updated in every test that
asserts a formatted amount. Then check each screen in the browser.

---

## Phase 3 — One Import button

Settings → Import today has five entries, each with a paragraph: Wallet notifications,
Statement file, CSV or JSON, Yearly sheet, and the Home icon. Instead:

```
Import a file
Bank or card exports, Wallet notifications, a yearly budget sheet, Excel or CSV.
[ Choose a file ]
What can I import? ›          ← the old paragraphs, shown on tap
```

One `importAnyFile()` picks the file, then routes it. Every route already exists:

| The file is… | Detected by | Goes to |
|---|---|---|
| `.xlsx` | `isExcelFile()` | `detectWorkbookGrid` → grid wizard, or the column mapper |
| JSON, `kind: 'bank-sync'` | key | `handleBankSyncData()` |
| JSON, an app backup (plain or encrypted) | `app` key | the backup restore flow, after asking "This is a backup. Restore it?" |
| Other JSON | `findRecordArray` | column mapper |
| Text that `Wallet.parse` reads rows from | at least one row | `handleWalletText()` |
| CSV grid | `detectGrid` | grid wizard |
| Any other CSV | none of the above | column mapper |

- Getting started's "Import your history" and the ⋯ menu both point to `importAnyFile()`.
  Wallet import can keep a direct shortcut there.
- `openCsvWizard`, `importBankSync`, `importWalletNotifications` and `openGridImport`
  stay as internal entry points. Only the buttons go. *(Built: only
  `importWalletNotifications` stayed, for Home's sync button; the others had no callers left
  and were removed.)*
- **Tests:** a routing table test that feeds a sample of each kind through the detector
  and checks the route. The fixtures already exist in `wallet.test.js`, `grid.test.js`
  and `xlsx.test.js`.

---

## Phase 4 — Settings as grouped lists

The ten separate cards become three iOS-style groups: one rounded block each, thin lines
between rows, and section names in normal case.

```
Money      Budget · Categories (rules inside) · Trips
Data       Import · Backup
App        Private mode · Quick-add button · How it works
           Delete all data            ← red text row at the bottom, no "Danger zone" card
```

- **Category rules** become a row inside Categories ("39 rules ›").
- **Backup** opens to:
  - a status line ("Last saved 07/12, 20:04 · 12 snapshots");
  - **Export backup** and **Restore**;
  - **More options ›**, which holds encrypted export, the dated file name switch,
    reminders, the snapshot list, and file auto-save (desktop only, hidden on iPhone).
- **Budget** uses the same sheet as Phase 1.

Code: `settingsSection()` and `renderSettings()` in `settings.js`, plus CSS for
`.group-list`. No data changes.

---

## Phase 5 — Stats and Activity

**Stats**

- **Control bars:** only show the ones that do something on the current sub-tab.
  - Overview, Places, Trips: the period bar.
  - Trends: the 6/12/24 window only.
  - Calendar: the month only.
- **Sub-tabs:** scroll the bar so "Trips" isn't cut off, and scroll the active tab into
  view.
- **Overview:** the category list matches the donut: the top 7 plus "Other". Tapping "Other" expands the rest, so 20 rows don't print by default.
- **Headings:** card headings become normal case ("Spending by category") instead of
  small capitals with wide spacing. The exception is the month headers in Activity,
  where capitals help you scan.

**Activity**

- **Rows as a grouped list** (one block per day or month, thin lines between rows)
  instead of a bordered card per row. That's about 11 rows per screen instead of 8.
- **An imported month collapses** to one row:
  "📅 December 2025 · 27 monthly totals · −2.455,13 €". Tap it to expand.
- **Export CSV** moves into the Filter sheet ("Export these 325 as CSV").

Tests: the collapsed-month row count and totals in the existing transactions tests. Then
check in the browser.

---

## Not in this plan

- No new typeface or palette. The system font suits an iPhone app, and the colour tokens
  are fine. The improvements come from hierarchy and colour meaning, not a restyle.
- The monthly plan (`monthly-plan.md`) and the payday forecast come after this. Phase 1's
  per-day budget is the base the monthly plan builds on.
