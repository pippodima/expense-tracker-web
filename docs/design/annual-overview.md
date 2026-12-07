# Design — groups, linked refunds, the year table, and importing a yearly sheet

*Status: phases 0–5 built (encoding, linked refunds, category groups, the year table, the CSV import, the .xlsx reader); refund suggestions on import (phase 6) are a proposal. Written 2026-12-05, after comparing the app with a Google
Sheets "Budget annuale" template filled with fake data (`test_files/Budget annuale 2025.xlsx`).
All decisions are made; see §1 and §8.*

Companion to [`monthly-plan.md`](monthly-plan.md). That doc covers the *planned* side of a year
(budgets per month). This one covers the *actual* side: reading a year the way the spreadsheet
does, and getting a spreadsheet year into the app.

---

## 1. What the spreadsheet has that the app doesn't

| Sheet | What it offers | App today |
|---|---|---|
| Uscite | 15 **groups** (Casa, Trasporti…) holding ~100 lines (Condominio, Autostrada…) | Flat categories |
| Uscite / Entrate | **Categories × 12 months grid** with Total and Average columns | Trends has charts, but no numbers in a grid |
| Entrate | **Income by source** (paycheck, patients Prato, patients Firenze, judo courses…) | Income is never broken down |
| Entrate | *Rimborsi* counted as income | The same, so refunds inflate income and leave the category's spending too high |
| Riepilogo | **End-of-month balance** across the year (*Saldo finale*) + area chart | Only today's balance |
| Riepilogo | Average monthly spend per group (bar chart) | No per-month average |

Already covered and not repeated here: monthly income/expense/net, savings rate, negatives in
red, starting balance (per account). The sheet counts *Trasferimento dai risparmi* as income.
The app correctly treats that as a transfer, so we don't copy it.

**Decisions made (2026-12-05):**

1. **Groups:** yes, but strictly opt-in. With no groups defined, the app behaves exactly as
   today.
2. **Yearly stats:** a block in **Stats → Trends**.
3. **Import:** yearly sheets like this one, from **both Excel (.xlsx) and CSV**.
4. **Refunds:** a refund is linked to the expense it refunds and **reduces that expense's
   category**. The expense keeps showing its original amount, with a small "refunded …" line.

**Decisions made (2026-12-05, second round):** all recommendations in §8 accepted, except:

6. **Import: one category per line**, not one per group. The file's groups become app groups.
7. **Import: an explicit "Monthly recap" option**, instead of always treating cells as
   1st-of-month purchases. A recap's rows are kept out of every view that works by day, so they
   can't bias "which days I spend".

---

## 2. Linked refunds

### 2.1 The rule, in one sentence

**A linked refund stops being income and becomes negative spending on the expense it
refunds.** Unlinked refunds stay plain income, as today. Nothing changes until you link one.

### 2.2 Data model

The refund stays **its own transaction**, with one new field:

```js
{ id: 'r1', type: 'income', amount: 8.00, date: '2026-03-14', accountId: 'acc-1',
  note: 'Rimborso Amazon', refundOf: 't9' }      // t9 = the original expense
```

Why not fold the refund into the expense (`expense.refunds = [...]`) and delete the refund row:

- **Balances must stay right.** The money came back on the 14th, maybe into a different
  account. `accountBalance()` reads raw transactions and needs the refund as a dated row.
- **Bank re-imports would recreate it.** Wallet and bank rows upsert by `externalId`. A deleted
  refund row comes back on the next import, unlinked.
- **Undo and unlink stay trivial.** Clear `refundOf` and everything is back to today.

### 2.3 What it changes, and what it doesn't

| | Linked refund | Unlinked refund (today) |
|---|---|---|
| Account balance | +8 € on the refund date | same |
| Income | not counted | +8 € |
| Expense in the original category | −8 € | unchanged |
| Net / savings | unchanged (−8 income, −8 expense) | unchanged |
| Savings rate | correct (income isn't inflated) | inflated |

**Which month does the refund reduce?** **Decided: the original expense's
month**. Stats then show what the purchase really cost, and the refund follows the expense into
the same category, trip and budget treatment. The catch is that a closed month's numbers change
when a late refund is linked. That's correct, but visible. The alternative (the refund's own
month) is a cash view, and it would let a refund in March "pay for" April's budget.

### 2.4 One derived view instead of 34 edits

Spending is summed directly from `DB.state.transactions` in 34 places across 11 files. Instead
of teaching each one about refunds, add **one derived list** in a new `js/app/refunds.js`:

```js
ledger()   // → transactions as stats should see them:
           //   • linked refunds removed
           //   • refunded expenses replaced by copies with amount = gross − refunds,
           //     plus { gross, refunded } for whoever wants to show it
           //   • fully refunded expenses dropped
           // Memoized per DB write. With no `refundOf` anywhere it returns
           // DB.state.transactions itself, so "no refunds linked" is provably today's app.
```

Who reads what:

| Reader | Reads | Why |
|---|---|---|
| `budget.js`, `trips.js` (budgets, allowance, limits) | `ledger()` | The point of the feature |
| `views/stats*.js`, `dashboard.js` (cards, top spending) | `ledger()` | Same |
| `subscriptions.js` | raw | The merchant still billed the full amount. One refund mustn't break the detected cadence or price. |
| `transactions.js`, `search.js`, `tx-sheet.js` | raw | You see the real rows, annotated (§2.6) |
| `accounts.js`, `db.js` balances | raw | Real money movement |
| `backup.js`, `autosave.js`, imports | raw | Storage |

### 2.5 Linking a refund (the flow you asked for)

**From the refund** (the main path). In the add/edit sheet, when the type is **Income**, a row
appears: **↩ It's a refund of… ›**. It opens a picker of expenses:

- Recent expenses (last 120 days) that aren't fully refunded yet, searchable.
- Ranked by: same merchant as the refund's note (`merchantKey`), then amount ≥ the refund, then
  most recent.
- Each row shows merchant, date, amount, and "4,00 € left to refund" when it's already partly
  refunded.

After you pick, the sheet shows *↩ Refund of Amazon · 12,99 € · 3 mar*. The category picker is
hidden, because the refund takes the expense's category. An empty note becomes "Refund ·
Amazon".

**From the expense** (the shortcut). The edit sheet of an expense gets **Record a refund**. It
creates a linked refund, prefilled with the full amount, today, and the same account. You edit
the amount if it was partial.

**Guard rails:**
- Partial refunds and several refunds per expense are fine. They add up.
- Linking more than what's left is refused: "Only 4,00 € left to refund on this expense."
- Only `type: 'expense'` can be refunded. Transfers can't be refunds or be refunded.
- Deleting the expense unlinks its refunds, which turn back into plain income. Undo restores
  the link. *(Built: no write happens. A refund counts as linked only while its target exists
  and is an expense, so the delete and its undo need nothing extra.)*
- A trip expense in a foreign currency: the refund is entered in EUR like everything else. The
  original-currency fields stay on the expense.

### 2.6 What you see

On the **expense row** in Activity, Search and category detail, the big amount stays the
original, as you asked. A small line underneath shows the refund:

```
 📦  Amazon                                   − 12,99 €
     Shopping · Checking
     ↩ Refunded 8,00 € · 14 mar · net 4,99 €
```

A full refund reads *↩ Fully refunded · 14 mar*, and the amount is struck through.

The **refund row** stays in Activity. It's a real bank movement, and hiding it would make
checking against the bank statement confusing. It's styled as a refund, not as income:

```
 ↩   Rimborso Amazon                          + 8,00 €   (muted)
     Refund of Amazon · 3 mar
```

Tapping it opens the refund's own sheet, whose "Refund of" row opens the expense. *(Built that
way: the refund needs its own sheet anyway, to edit or unlink it.)* Activity's per-day totals
stay a cash view (money in and out that day), like the account balance.

### 2.7 Suggesting links on import (later phase)

Wallet already recognises "Rimborso" notifications, and the bank importer knows the
`rimborso`/`refund`/`accredito` words. After an import, any refund-like income row with a
likely original (same merchant, amount ≤ original, within 90 days before) gets
`refundSuggest: '<expense id>'` and lands in the **review queue**: *"Link this refund to Amazon
12,99 € · 3 mar?"*. It's one tap to confirm. **Never linked silently.**

### 2.8 Backup and merge: a real trap

`refundOf` travels in backups by itself, but **`mergeBackup()` rebuilds every transaction field
by field and gives it a new id.** So:

- `refundOf` must be added to the rebuilt fields, **and**
- the merge needs a `txRemap` (old id → new id, or → the existing matching row when the
  transaction was skipped as a duplicate). Refunds are remapped in a second pass. A refund whose
  original can't be found is merged unlinked rather than pointing at nothing.

The bank/Wallet upsert by `externalId` must also **keep `refundOf`** when it updates a row, the
same way it already keeps other user edits.

---

## 3. Category groups (opt-in)

### 3.1 Data model

```js
meta.categoryGroups = [ { id: 'g1', name: 'Casa', icon: '🏠', color: 'yellow' }, … ]  // ordered
category.groupId = 'g1'      // optional; absent = not grouped
```

A `meta` key, not a new IndexedDB store, so there's no schema version bump. **No groups
defined (or none assigned) = every view renders exactly as today.** Each place below checks
`hasGroups()` first.

### 3.2 Where groups appear

| Place | With groups |
|---|---|
| Settings → Categories | A **Groups** row (create, rename, reorder, delete). The category list is sectioned by group, with "Not grouped" last. |
| Category edit sheet | An optional **Group** chip row. Default: none. |
| Quick category chips (add sheet) | **Unchanged.** Same chips, same order. One-handed adding stays as fast as today. |
| Full picker sheet | Group name as small secondary text. Search also matches group names ("casa" finds Condominio). |
| Stats → Overview, spending by category | A **Categories / Groups** toggle, shown only when groups exist. **Default stays Categories.** In group view, tapping a group expands its categories. |
| Year table (§4) | Rows roll up to groups and expand on tap |
| Budgets / category limits | **Not in this phase.** Limits stay per category. A group limit could come later. Decided: later. |

Deleting a group just ungroups its categories. Nothing else changes.

### 3.3 Names stay unique

Today names are matched case-insensitively in `ensureCategory()`, in backup merge and in
imports. Groups don't change that: **category names stay globally unique.** The importer
resolves clashes like "Altro" appearing in several groups (§5.4).

### 3.4 Backup and merge

Add `categoryGroups` to the `buildBackupPayload()` whitelist. On merge, match groups by name
(`catKey`), add the missing ones, and remap `groupId` on merged categories. Old backups have no
groups, which is fine.

---

## 4. The year table (Stats → Trends)

A new block in Trends, **"The year"**, on the existing `renderBlocks(root, 'stats-trends', …)`.
It can be reordered or hidden like every other block.

### 4.1 Which months

**Decided: a calendar year with its own ‹ 2025 › stepper**, starting at the
year Stats is pointing at. The 6/12/24 window above it doesn't apply to this block. A calendar
year is how the spreadsheet, tax time and the import (§5) all think. A rolling 12 months would
make the Total column mean something different from what people expect.

### 4.2 What's in it

**1. Summary.** One row per line, one column per month:

| | Jan | Feb | … | Total | Ø/month |
|---|---|---|---|---|---|
| Income | | | | | |
| Expenses | | | | | |
| Net | | | | | |
| End balance | | | | (Dec) | |

*End balance* is the sum of all accounts at the end of each month: starting balances plus every
transaction up to that day, read **raw**, trips included. The balance is real money. Future
months stay empty. A small line chart (`Charts.line`) of the end balance sits above the table.
That's the spreadsheet's area chart.

**2. Expenses grid.** Rows are categories (or groups, expanding on tap), columns are months.
It reads `ledger()` (refunds netted) and follows `countsInStats()` like the rest of Stats.
When trips are kept out of stats, **a "✈︎ Trips (kept apart)" row** shows that spending. Without
it, expenses + net wouldn't reconcile with the end balance.

**3. Income grid.** The same, for income categories. This is where income by source becomes
visible.

**Ø/month.** **Decided: total ÷ months elapsed in that year** (12 for a past
year, months so far for the current one). That's the honest "per month" figure. The spreadsheet's
`AVERAGE()` skips empty months, which overstates rare categories: one 600 € insurance payment
reads as 600 €/month.

### 4.3 Making 14 columns work on a phone

- **Name | Total | Ø | Jan … Dec.** The two numbers that matter come right after the name.
  Months scroll sideways and the name column stays pinned.
- Whole euros in the grid (`1.234`), cents in the details. Empty cells show `–`.
- Each cell gets a light tint scaled to its row's max. That's a sequential tint per the dataviz
  method, so a spike month is visible without reading numbers. Decided: yes,
  subtle.
- **Tap a cell** to open `openCategoryDetail(cat, thatMonth)`. **Tap a name** to open the same
  for the whole year.
- Private mode masks the grid like every other amount.

### 4.4 Export

The block gets **Export CSV**, which writes the year **in the same shape as the import (§5)**:
group rows, line rows, 12 month columns, Total, Average. So *export → edit in a spreadsheet →
re-import* round-trips. It's also the sheet people want to hand to an accountant.

---

## 5. Importing a yearly sheet (Excel and CSV)

### 5.1 The shape

One sheet (or one CSV file) holds **one type**: expenses or income.

```
            A               C                   D     E    …  O     P        Q
  2                         Uscite              gen   feb  …  dic   Totale   Media
  3   Figli                 Totali mensili:     =sum  …           ← group header + total row
  4                         Attività            12    …
 14   Lavoro                Totali mensili:     …
 15                         Carte di credito    …
```

### 5.2 Reading the file

- **`pickFile()` reads bytes, not text.** An `.xlsx` is a zip (`PK\x03\x04`). Text files are
  decoded as UTF-8, **falling back to Windows-1252** when that produces `�`. That's phase 0 of
  `monthly-plan.md`, shared here, and it also fixes accented merchant names in Excel-saved bank
  CSVs.
- **`.xlsx` without a dependency:** a new `js/xlsx.js` (~200 lines). It reads the zip central
  directory, inflates entries with the built-in `DecompressionStream('deflate-raw')` (Safari /
  iOS 16.4+), then parses `workbook.xml` (+ rels) for sheet names, `sharedStrings.xml`,
  `styles.xml` (to spot date-formatted cells) and each `sheetN.xml` with `DOMParser`. Output: a
  2D array of `{ value, formula?, isDate? }` per sheet. It uses the cached values, so formulas
  don't need evaluating. On older iOS: "This iPhone can't open Excel files; save the sheet as
  CSV and import that."
- **CSV:** the existing parser and delimiter detection (`csv.js`, `detect.js`).

### 5.3 Finding the grid (`detectGrid(rows)`)

1. **Month header row:** the first row with 12 cells in order January→December. Accepts
   it/en/es/fr/de names, full or short (`gen`, `Jan`, `janvier`), numeric (`01`, `1/2025`), or
   date cells. In this file the headers are dates formatted `mmm`.
2. **Label column:** the text column left of January that has the most values below the header
   (column C here).
3. **Group column:** a sparser text column further left (column A here). A group starts at a row
   with text there and runs until the next one.
4. **Skipped:** columns right of December (Totale, Media). Rows whose label reads as a total
   (`totale`, `totali`, `total`, `subtotal`, `somma`). Blank rows. Cells that are zero or
   empty.
5. **Placeholder lines** like `[Categoria 1]` are imported but flagged in the mapping step, so
   you can rename them.

**Year.** The month headers here say **2000**: the template uses placeholder dates. So the year
is **always confirmed by you**, prefilled from the file name (`Budget annuale 2025` → 2025),
then from header dates if plausible (≥ 2005), else last year.

**Type.** Prefilled from the sheet or title name (`Uscite`/`Spese`/`Expenses` → expense;
`Entrate`/`Income`/`Ricavi` → income). You can switch it.

**Workbooks.** All sheets are scanned. *Uscite* and *Entrate* are listed and preselected.
*Riepilogo* is recognised as a summary (every month cell is a formula) and *Configurazione* has
no grid, so both are skipped with a note saying why.

**Starting balance.** If a cell labelled `Saldo iniziale` / `Starting balance` is found, offer
*"Set Checking's starting balance to 20.643 €?"*, **only if that account has no transactions
before the imported year.** `startingBalance` means "before everything", so otherwise it would
be wrong.

### 5.4 Mapping the lines to categories

This step decides whether the import is pleasant or a chore. The file has 15 groups and ~100
lines, many of them generic ("Altro" ×10, "Vestiti" ×2, "Libri" ×2).

**Decided: one category per line.** The file's structure is kept as it is:

- each **file group becomes an app group** (matched by name if it already exists);
- each **line that has data becomes a category** in that group. Lines with no value in any
  month are not created, so the template's empty lines don't flood the pickers;
- a line whose name already exists in the app **maps to that category** (by `catKey`, plus a
  small it↔en synonym table for the seeded ones: Supermercato→Groceries,
  Ristoranti→Dining, Bollette→Bills, Salario→Salary…), and gets the group if it had none;
- generic names that repeat across groups get the group in brackets so names stay unique (§3.3):
  `Altro (Casa)`, `Vestiti (Figli)`. A name used once stays bare.

The mapping sheet lists groups, expandable to their lines. Any line can be pointed at a
different existing category instead (then its name becomes the note, so nothing is lost), and
any group can be collapsed into one category the same way. Importing creates groups, which is
the opt-in of §3 happening because you asked for it: the preview says *"Creates 13 groups and
61 categories"* before anything is written.

You also pick **the account** the totals land in (default: the first checking account).

### 5.5 What gets created

One transaction per non-empty cell:

```js
{ type: 'expense', amount: 154.45, date: '2025-01-01', accountId, categoryId,
  note: 'Supermercato', monthly: true,
  externalId: 'grid:2025-01:expense:spese-quotidiane/supermercato' }
```

**Decided: an explicit option in the wizard**, one question with two answers:

- **Monthly recap** (default for a grid). Each cell is the total of many payments.
  Rows get `monthly: true` and the 1st of the month as a storage date. They count in every
  month-level number and are **kept out of everything that works by day** (§5.6).
- **One payment per cell.** Each cell really is a single payment (rent, insurance). You pick
  the day of the month (default: the 1st). Rows are ordinary transactions and appear in day
  views like any other.

The answer applies to the whole import, and a line can be switched to the other answer in the
expanded mapping sheet (a recap file where *Affitto* is really paid on the 5th).

- The 1st, not the last day, as the storage date: a last-of-month date would put the current
  month's total in the future, and the budget would treat it as *booked ahead*
  (`committedAhead`). For "one payment per cell", a chosen day still in the future of the
  current month is booked ahead, which is correct for a real payment.
- **`externalId`** makes a re-import an **update**, not a duplicate. Re-importing the same year
  and type also **removes** grid rows whose cell is now empty. The preview says it: "updates 12,
  adds 3, removes 1".
- **`monthly: true`** marks a recap row as a month total, not a purchase. Its edit sheet shows
  "Monthly total · March 2025" instead of a date picker, and a toggle to turn it into a normal
  dated transaction.

### 5.6 Month totals must not pollute views that work by day or by merchant

One helper, `isMonthlyTotal(t)`, used by every row below that says *excluded*.

| View | Monthly totals |
|---|---|
| Overview, Trends mix, the year table, category totals, budgets | **Counted.** It's real spending. |
| Calendar | Not on day 1. Shown as a "Monthly totals: 1.240 €" line under the month. |
| Trends: weekday rhythm, pace this month | Excluded (they'd show up as a fake spike on day 1) |
| Overview "Avg spend / day", per-day buckets of a Month range | Avg per day: counted (a month's total ÷ its days is still right). Day buckets: excluded, and the chart notes "+ 1.240 € monthly totals" |
| `budgetOutliers()` | Excluded. A total isn't an unusual purchase. |
| Subscription detection | **Excluded.** Twelve "Abbonamenti" totals would otherwise look exactly like a subscription. |
| Places / merchants, repeat chips | Excluded. The note is a line name, not a merchant. |
| Activity | Shown at the top of their month with a 📅 *Monthly total* badge, not as a 1st-of-month purchase |

### 5.7 Don't double count

If a month already holds detailed transactions in the app, importing its total would count the
spending twice. The preview flags those months: *"March 2025 already has 43 transactions
(1.210 €)."* **Default: skip months that already have data.** You can override each month.

### 5.8 Where it lives

The normal **Import file** entry detects the grid shape and routes to this wizard, so there's
one entry point and nothing new to find. It's also listed under Settings → Data as **Import a
yearly sheet** so people can discover it.

The plan import in `monthly-plan.md` (phase 3) has the **transposed** shape (months as rows)
and fills a **plan**, not transactions. `detectGrid` should recognise both orientations, and
once plans exist the wizard asks one question first: *"Is this what you spent, or what you plan
to spend?"*

---

## 6. Phases

| Phase | What | Why this order |
|---|---|---|
| 0 | `pickFile()` reads bytes; Windows-1252 fallback | Needed by .xlsx and CSV import; fixes accented names in bank CSVs today |
| 1 | **Linked refunds:** `refundOf`, `ledger()`, readers switched, link flows, row display, merge `txRemap`, upsert keeps the link | Changes how money is counted, so it lands before the table that displays it |
| 2 | **Category groups:** model, Settings, picker label, Overview toggle, backup/merge | Opt-in; the year table and the import both use it |
| 3 | **Year table** in Trends: summary + end balance, expense and income grids, trips row, Export CSV | Shows 1 and 2 at work; the export defines the import format |
| 4 | **Yearly-sheet import from CSV:** `detectGrid`, wizard, mapping, `monthly` marker and the exclusions in §5.6 | Needs 2 for "keep its lines" and 3 to check the result |
| 5 | **.xlsx reader** (`js/xlsx.js`) | Only a file-format layer over 4 |
| 6 | Refund link **suggestions** on import, in the review queue | Nice to have, on top of 1 |

Each phase is its own release with its own diary chapter and `sw.js` cache bump. New files
(`refunds.js`, `xlsx.js`, possibly `grid-import.js`) go in **both** `index.html` and the `sw.js`
asset list; `tests/load-order.test.js` checks this.

## 7. Tests (per phase, in the existing style)

- **Refunds:** `ledger()` returns the very same array when nothing is linked; partial, multiple
  and full refunds; income excluded; refund lands in the expense's month and category; trip and
  budget-skip inherited from the expense; over-refund refused; deleting the expense unlinks;
  merge remaps `refundOf` across new ids; upsert keeps `refundOf`; subscriptions still see the
  gross amount.
- **Groups:** no groups → Overview/picker output identical to today; rollup sums; deleting a
  group ungroups; backup round trip and merge by name.
- **Year table:** end balance = starting balances + raw transactions up to month end; trips
  row makes Net reconcile with the balance change; Ø/month over elapsed months; export → import
  round trip gives identical totals.
- **Import:** this file's `Uscite` and `Entrate` sheets (total rows skipped, `[Categoria 1]`
  flagged, year 2000 headers overridden, Totale/Media ignored); the same sheets as CSV
  (Windows-1252 and UTF-8); re-import updates and removes; months with existing data skipped;
  monthly totals absent from calendar days, weekday rhythm, outliers and subscriptions.
- **xlsx:** shared strings, inline strings, date-styled header cells, cached formula values, a
  multi-sheet workbook.

## 8. Decisions (all made 2026-12-05)

1. **Refund month:** the expense's month.
2. **Group budgets:** later, not in phase 2.
3. **Year table:** a calendar year with its own stepper.
4. **Ø/month:** over months elapsed.
5. **Grid cell tint:** yes, subtle.
6. **Import mapping:** one category per line; file groups become app groups.
7. **Import date:** an explicit choice, *monthly recap* (kept out of day views) or *one payment
   per cell* on a chosen day; overridable per line.
