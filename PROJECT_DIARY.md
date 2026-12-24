# Expense Tracker — Project Diary & Storyboard

> A living log of what this project **is**, what we've **built**, what we're **building now**,
> and what we **plan to build next**. Read this first to understand the whole picture.
> Newest chapters are added at the bottom of the timeline; the sections above the timeline
> always describe the *current* state.

---

## What this is

A **personal expense tracker** that runs as an installable **Progressive Web App (PWA)**,
built for **iPhone Safari** and the iOS Home Screen. It is deliberately simple in its
philosophy and strict about it:

- **100% client-side.** No backend, no server, no accounts, no authentication, no external
  services, no API keys. Nothing ever leaves the device over the network.
- **Offline-first.** A service worker caches the whole app shell; once loaded it works with
  no connection, including in airplane mode.
- **Your data stays on your phone.** All records live in **IndexedDB** (with an in-memory
  fallback). The only way data leaves is when *you* export a JSON or CSV file.
- **Fast, one-handed, mobile-first.** Large touch targets, bottom-sheet forms, swipe
  gestures, light/dark themes, Italian EUR formatting (`1.234,56 €`).
- **No dependencies, no build step.** Plain HTML + CSS + vanilla JavaScript. Open the folder,
  serve it, done.

If you forget everything else: it's a private, offline, install-to-home-screen money tracker
where the user owns their data as files.

---

## Guiding constraints (the rules we don't break)

1. **The web app makes no network calls.** No third-party scripts, fonts, or CDNs. The one
   allowed bridge to the outside world is the *separate* bank-sync script (`sync/`), which
   the user runs explicitly — on the phone itself — and whose output enters the app only as
   a user-imported file. No secrets ever live in the web app or the repo.
2. No build tooling required — it must run as static files.
3. Everything must degrade gracefully on iOS Safari (the primary target).
4. **Nothing may depend on a Mac/computer.** The whole workflow — including bank sync —
   must be executable on the iPhone alone.
5. Data durability is the user's, via easy JSON backups — because browser storage *can* be
   evicted by iOS. We nudge backups actively.
6. Charts follow the bundled **dataviz** design method (validated colorblind-safe palette,
   surface gaps between marks, legends for multi-series, light/dark aware).

---

## Tech & architecture

Static files, loaded in order by `index.html`:

| File | Responsibility |
|------|----------------|
| `index.html` | App shell, 5-tab nav + floating add button, iOS install meta tags |
| `css/style.css` | All styling: design tokens, light/dark, components, gestures, safe areas |
| `js/i18n.js`, `js/i18n-it.js` | Interface language: `tr()` / `trn()` look the English text up in the Italian list; `applyLanguage()` sets the page, title and manifest |
| `js/util.js` | Formatting (EUR it-IT, dates), ids, the validated color palette, DOM helpers, toast, file download |
| `js/db.js` | Storage layer — IndexedDB with transparent in-memory fallback; domain helpers (balances, category suggestion, duplicate keys) |
| `js/csv.js` | CSV parsing (quotes, auto delimiter), bank date/amount parsing, CSV serialization |
| `js/wallet.js` | Parser for the notification log (`Titolo/Sottotitolo/Corpo/Data` blocks, Wallet + buddybank app) → transactions with stable ids, one account per card, Wallet/bank duplicates merged |
| `js/notify.js` | Parser for the MacroDroid log (`App ~ … ~ date` records, any app) → transactions on the account that paid (a wallet app is never one); one payment announced twice merged when sure, asked in Review when not |
| `js/app/data/import-memory.js` | What you changed or deleted, kept across imports; folding one payment that got in twice |
| `js/app/data/backup-check.js` | What a backup carries, and the check it passes before it replaces anything |
| `js/charts.js` | Hand-built SVG charts: donut, single bars, grouped bars, net line |
| `js/app/` | Everything else, one feature per file (Chapter 54): `core/` (state, navigation, sheets, icons, blocks), the money model (`budget`, `trips`, `categories`, `merchants`, `subscriptions`), `privacy`, `onboarding`, `views/` (one per screen), `data/` (backup, autosave, encryption, reminders, statement import, review, CSV wizard), and `boot.js` last |
| `sw.js` | Service worker — precache app shell, network-first; the cache when offline, or when the network takes over 3 seconds |
| `manifest.webmanifest` | PWA manifest (standalone, icons, `?action=add` shortcut) |
| `icons/` | Generated € app icons (180 / 192 / 512) |
| `sync/paste_to_sync.py` | **Statement converter** (not part of the served app's runtime): stdlib-only Python, runs on the iPhone in a-Shell/iSH; pasted statement text → `bank-sync-*.json` |
| `sync/README.md` | Setup + usage docs for the converter; pasted statements and their output are gitignored |
| `tests/` | Zero-dependency Node suite: `run.js` (syntax → scope-check → unit tests) plus `*.test.js` |
| `README.md`, `LICENSE` | Public-facing description of the project; MIT |

There is **no framework**. State lives in `DB.state` (the source of truth, mirrored to
IndexedDB) plus a small `ui` object in `js/app/core/state.js` for view/filter state. The service worker
cache is versioned (`CACHE` in `sw.js`) and bumped on every release so
installed copies pick up changes.

### Data model (every record has a stable unique `id`)

- **Transaction** — `id, date, amount, type (income|expense), categoryId, accountId, note`
- **Account** — `id, name, type (checking|savings|cash|credit), startingBalance`; current
  balance is *computed* from its transactions.
- **Category** — `id, name, icon (emoji), color (palette key)`, and `role` (`other` |
  `uncategorized`) on the two the app itself uses: they're found by role, never by name
- **Rule** — `id, keyword, categoryId` (keyword → auto-suggested category)
- **Preset** — `id, name, mapping` (reusable bank CSV column mapping)
- **Meta** — key/value store: `lastBackup`, `changesSinceBackup`, `installedAt`,
  `budget`, `backupReminder`, `backupSnoozeUntil`, `language` (`auto` | `en` | `it`), …

---

## Current state — what works today

**Navigation:** 5 tabs — **Home · Stats · Activity · Accounts · Settings** — with a floating
round **+** button for adding a transaction from anywhere.

**Home:** always the current month, and built around the budget. The title row has the
combined balance (tap → Accounts), a notification sync button (the iOS Wallet log or the
Android MacroDroid log, told apart by content), and a ⋯ menu (Search, Hide
amounts, Arrange). Under it, the one big number: **left to spend today** with today's bar
and tomorrow's figure, then a "This month" card that opens a sheet explaining why the number
is what it is. With no budget set, that spot asks "How much can you spend a day?" with an
amount suggested from history. Then "Top spending", and at most one quiet notice at the
bottom (items to categorise, or a backup). No month navigation: earlier months live in Stats
and Activity.

**Add / edit transaction:** a bottom sheet with an income/expense toggle, a big numeric
amount field (comma decimals), date, quick account & category chips, and a note field that
**auto-suggests a category** from keyword rules as you type.

**Transaction rows:** **swipe right → Edit, swipe left → Delete** (short swipe reveals the
action, long swipe fires it); tap to edit. Activity groups them into one block per day with
hairlines between rows. A month of imported monthly totals is one row ("📅 Dicembre 2025 · 27
monthly totals") until tapped. Export CSV is in the Filter sheet and exports what's filtered.

**Sheets:** every bottom sheet can be **dragged down to dismiss**, not just closed by button, and
with Esc. To a screen reader it's a dialog named by its title; what's underneath can't be reached
while it's open, and on closing the focus goes back to the button that opened it.

**Settings:** three grouped lists, iOS style. **Money**: Budget, Categories (rules inside, as
a sheet), Trips. **Data**: Import, Backup. **App**: Private mode, Home / Lock Screen quick-add,
How it works. Delete all data is a red row at the bottom. Each row opens in place. Backup shows
Export backup and Restore a backup; snapshots, encrypted export, the file name, reminders and
(desktop only) file auto-save are under More options.

**Accounts:** multiple accounts, each with its own computed balance, plus a combined total.

**Budget:** set **per day** (stored as `perDay`, so a 31-day month holds more than a 28-day
one) or **per month**, each showing the other as you type. Two modes for a monthly amount —
- **Spread per day (redistributing):** whatever budget is left is shared evenly across the
  days *remaining* in the month. Underspend today and every remaining day (incl. tomorrow)
  grows by `leftover ÷ days-left`; overspend and they shrink. Home shows **"Left to spend
  today"** and **Tomorrow**; the "why this amount" sheet has the base, what moved it, and
  what's kept out. A per-day budget is always this mode.
- **Monthly cap:** one flat limit for the month; Home shows what's left this month.

Setting it up from Home suggests a daily amount (the median of your last 3 months with
spending, per day) and offers to leave out **fixed costs**: categories that cost the same,
within 2 % or 1 €, in at least 3 of the last 4 months.

**Plan by month** (Budget → Plan by month): any month can have its own budget, its own
category limits and a note, like a holiday August or a December with presents. Every other
month keeps the default. Home, the "why" sheet, category limits, Trends' pace line and the
calendar all read the month's own figures, so a planned big month isn't shown as over budget.
A usual monthly income, with bonus months on their own, turns it into a saving plan. Stats →
Trends → The year then shows the plan next to what happened: a chart of budget against spent,
rows for income, budget, spent, to save and saved, and one line saying where the year stands.
A month's sheet shows what the same month cost last year, with **Use it**. A budget planner's
year sheet (a row per month, income and spending across) imports as the plan, from Excel or
CSV, through the one Import button or the plan's own **Import a plan from a file**.

**Stats:** a dedicated analytics page with a **Month / Year / All / Custom** timeframe
selector (auto day/month/year bucketing). Shows summary tiles (In / Out / Net / Avg per day),
**Income vs Expenses** grouped bars, a **Net over time** line (with zero baseline for negative
months), and a tappable **Spending by category** donut. Its list shows the top 7 and an
"Other" row that opens into the rest. Sub-tabs come first, and under them only the control that
tab uses: the period (Overview, Places, Trips), the 6/12/24 window (Trends) or the month
(Calendar).

**Import (one button):** Settings → Import → **Import a file** takes any file — a bank
export, Wallet notifications, a yearly sheet, a statement file or a backup, as Excel, CSV,
JSON or text — and `routeImportFile()` sends it to the right flow by its contents.

**CSV import:** file picker → column-mapping step (auto-detects Italian/English headers),
supports single signed-amount *and* separate debit/credit layouts, DD/MM/YYYY parsing,
sign inversion, **duplicate detection** on re-import (date + amount + description), and
**saveable per-bank mapping presets**. A preview confirms new vs skipped rows and how many
were auto-categorized.

**Merging on import (all sources combine, never blindly overwrite):**
- *Bank sync* upserts by `externalId`; rows with no match are also reconciled against existing
  **manual/CSV** transactions by date+amount and *adopted* (the bank id attaches to the entry
  you already logged, keeping your category/note) instead of creating a duplicate.
- *CSV* skips date+amount+description duplicates.
- *Yearly sheets* (Chapter 60) upsert by a `grid:YEAR-MM:type:group/line` id, and remove rows
  whose cell is now empty; months already tracked in detail are skipped by default. A minus cell
  on a spending line comes in as money back, linked to the line's latest earlier spending
  (Chapter 70).
- *JSON backup* import offers **Merge** or **Replace**. Merge matches categories & accounts by
  name (remapping ids so nothing duplicates), dedupes rules, and adds only transactions not
  already present (by `externalId`, then date+amount+description) — the way to combine two
  devices without losing either side's data.

**Backups & reminders:** JSON export/import (full backup / device transfer) and filtered CSV
export. A **change counter** tracks edits since the last backup; a smart trigger
(`N days` **or** `N changes`, whichever first, with snooze) shows a **friendly reminder
popup** on app open when a backup is due. Configurable in Settings (on/off, interval, change
threshold, live status, preview). Plus a "delete all data" action with double confirmation.
The backup carries every category, account, rule, preset and transaction plus every setting
the user configured (budgets, trips, subscriptions, layout, privacy, export file naming…);
only device bookkeeping (last backup, install date, linked file, snapshots) stays behind.
An **encrypted backup** is AES-GCM with a key from PBKDF2-SHA256, 600,000 rounds; the file says
its own number, so the older ones (250,000) still open. **Snapshots** on the device are taken only
when something changed: the last 5, the last of each of 7 days, and one a week for 4 more.
The CSV opens in Excel with its accents right. Read back by the app, it leaves transfers out and
says how many: a CSV doesn't say where they went.

**First launch:** 9 standard categories, Checking + Cash, and ~40 generic keyword rules for
common Italian chains and services (supermarkets, delivery, trains, telcos, utilities,
streaming). Nothing personal, and no two default rules match the same text.

**Home / Lock Screen quick-add:** a `?action=add` deep link opens the app straight into a new
transaction. Settings explains the two setup paths clearly: **Home Screen** (add the link to
the Home Screen directly — no Shortcut) and **Lock Screen** (a one-time Shortcut wrapping the
link, since the Lock Screen only accepts widgets).

**Statement import (buddybank / UniCredit, phone-only):** `sync/paste_to_sync.py` runs **on the
iPhone** in the free a-Shell (or iSH) terminal app — no Mac, no server, no API, no keys. You
copy the transaction list out of the bank app, paste it into a text file, and the script turns
it into `bank-sync-YYYY-MM-DD.json`; the app imports it with Settings → Import →
**Import a file**. Every row carries a stable `externalId`, so the import
**upserts** — re-importing the same file is idempotent, manual entries (no externalId) are
untouched, and a bank row matching a manual entry by date+amount is *adopted* rather than
duplicated. Unmatched descriptions land in **Uncategorized** and a **review queue** (Home
banner + Settings), where assigning a category can also create a rule (substring or **regex**)
that immediately sweeps the rest of the queue. (The earlier GoCardless PSD2 API path was
removed in Chapter 21 — this converter is the workflow actually in use.)

**Notification log import (Wallet + buddybank app):** an iOS automation appends Wallet and
buddybank app notifications to one text file; Home's ↻ button (or Settings → Import → Import a file)
re-reads the whole file. Only payments are imported: Wallet amounts and the bank's `conferma op.`
confirmations; stamps, card messages and 3-D Secure approval requests are skipped and counted.
A payment seen by both Wallet and the bank app becomes one transaction. If you change an
imported transaction's date, amount or type, later imports keep your values.

**English and Italian:** the whole interface, chosen in Settings → Language (Automatic follows
the phone). The choice travels in backups. Categories, accounts and notes keep the names they
have; only a new install is seeded in the chosen language. Dates follow the language; amounts are
written the Italian way (`1.234,56 €`) in both.

---

## Known limitations (and why)

- **No live iOS widget.** A Home/Lock Screen widget that displays the daily total requires a
  native WidgetKit app (Xcode/Swift). A PWA cannot publish one. Our answer is the deep-link
  quick-add button instead.
- **No background/push notifications.** Firing a notification while the app is *closed* needs
  a server + push subscription. Offline & serverless by design, so backup reminders appear
  **when you open the app**, not before.
- **Browser storage can be evicted.** iOS may clear website storage under storage pressure, on
  "clear Safari data", or if the app is deleted. Mitigations: request persistent storage,
  install to Home Screen (own container), and nag JSON backups. This is *the* reason backups
  are a first-class feature.
- **A website can't auto-create an iOS Shortcut.** The Lock Screen setup is therefore a manual
  (but ~20-second) step.

---

## How to run & deploy

**Local:**
```bash
cd expense-tracker-web
python3 -m http.server 8123
# open http://localhost:8123  (or http://<mac-ip>:8123 on the phone, same Wi-Fi)
```
Must be served over http(s) — opening `index.html` as a `file://` won't register the service
worker.

**Install on iPhone (needs HTTPS):** host the folder on any static HTTPS host (e.g. GitHub
Pages), open it in Safari, let it load once, then Share → **Add to Home Screen**. It launches
full-screen and works offline thereafter.

---

## Roadmap / ideas on the table (not yet built)

These have been discussed or are natural next steps — nothing here is committed yet:

- A small **native companion app** purely to provide the real Home/Lock Screen widget with the
  live daily total (the one thing a PWA genuinely can't do).
- Recurring / scheduled transactions (subscriptions, salary).
- Search & filters on the Stats page; export the current Stats view.
- Multi-currency (currently EUR-only).
- Per-category budgets (in addition to the overall monthly budget).
- **A simpler app** (`docs/design/simpler-app.md`): all five phases are built (Chapters
  62–66).
- **The monthly plan** (`docs/design/monthly-plan.md`): all phases are built (Chapters
  67–69): a month's own budget and limits, planned income, plan vs actual in the year table,
  last year's month as a hint and importing a planner's sheet.
- Transfer-between-accounts as a first-class transaction type.
- Optional passcode / Face ID gate (client-side only).

---

## Timeline — the storyboard

Dated chapters, oldest first. Each entry says **what we set out to do** and **what shipped**.

### Chapter 1 — The first build (2026-07-22)
Goal: stand up the whole app from scratch, meeting the full brief in one pass.
Shipped:
- Vanilla PWA skeleton: `index.html`, `manifest.webmanifest`, `sw.js`, generated € icons,
  iOS meta tags, standalone full-screen.
- IndexedDB storage layer with in-memory fallback; the full data model + seed data
  (default categories, accounts, and Italian keyword rules like ESSELUNGA → Groceries).
- Add/edit/delete transactions; multiple accounts + combined balance; EUR it-IT formatting.
- Categories with emoji + color; keyword rules auto-suggesting categories.
- CSV import with column mapping, single & debit/credit layouts, DD/MM/YYYY, duplicate
  detection, saveable bank presets.
- Dashboard (donut + bars), searchable/filterable/sortable transaction list.
- JSON export/import, filtered CSV export, delete-all, and a backup nudge banner.
- Charts built to the dataviz method; palette validated for light & dark.

### Chapter 2 — Gestures, budget v1, and the widget reality (2026-07-22)
After confirming the base app ran on localhost. Goal: make it feel native and add a budget.
Shipped:
- **Swipe** on transaction rows: right → Edit, left → Delete.
- **Drag-down-to-close** on all bottom sheets.
- `?action=add` **deep link** into the new-transaction form.
- First **monthly budget** (a rolling daily allowance).
- Honest finding documented: a live iOS **widget is native-only**; delivered the deep-link +
  Shortcut path as the web-possible alternative.

### Chapter 3 — Budget redesign + a cleaner app + the Stats page (2026-07-22)
Goal: fix the budget model to the user's exact mental model, make the UI more minimal, and
add real analytics.
Shipped:
- **Budget redistribution model:** today's allowance = unspent budget ÷ days remaining; every
  remaining day (incl. **tomorrow's preview**) grows/shrinks as you under/overspend. Verified
  against the user's €10/day example (skip a day → tomorrow ≈ €10.34).
- **UI overhaul:** 5 even tabs + a floating corner **+**; Home trimmed to a glanceable
  overview; softer cards, more whitespace, uppercase section labels.
- **New Stats tab:** Month/Year/All/Custom timeframes with auto bucketing; summary tiles;
  Income-vs-Expenses grouped bars; Net-over-time line; category donut. Added `groupedBars`
  and `line` chart types.

### Chapter 4 — Backup reminders that actually nudge (2026-07-22)
Goal: proactively get the user to back up, easy and non-annoying.
Shipped:
- A **changes-since-backup** counter wired into every transaction write, reset on export.
- `backupDue()` trigger: **N days OR N changes**, whichever first, with snooze (verified with
  a 9-case logic test).
- A **friendly reminder popup** (Export now / Remind me later / Reminder settings) on app open,
  plus a passive Home banner whenever there's anything unsaved.
- Configurable in Settings (enable, interval, change threshold, live status, live preview).
- Documented that true background notifications need a server and aren't possible offline.

### Chapter 5 — Persistence answers + clearer quick-add instructions (2026-07-22 → 2026-07-23)
Goal: answer the user's real questions and fix the guidance they'd actually follow.
Shipped:
- Clarified data durability (auto-saved to IndexedDB, survives close/reboot; the eviction
  caveats and why backups matter).
- Clarified that a website **cannot** auto-create an iOS Shortcut, and that the **Home Screen**
  quick-add needs **no Shortcut at all** (add the link directly) — only the **Lock Screen**
  needs one.
- Rewrote the Settings **quick-add** card into two clear numbered walkthroughs (Home Screen
  vs Lock Screen).

### Chapter 6 — Version control + this diary (2026-07-23)
Goal: put the project under git and start keeping this living diary/storyboard.
Shipped:
- Initialized a git repository with a `.gitignore` (ignores `.DS_Store`, logs, and any
  exported personal backup/CSV files so real data never gets committed).
- Created **this document** as the project's description, storyboard, and running log — to be
  updated as we reach each new goal.

### Chapter 7 — Automatic bank import, phone-only (2026-07-23)
Goal: automatic import of buddybank (UniCredit) transactions via GoCardless Bank Account
Data (free PSD2 tier) — with the added requirement, arriving mid-build, that **nothing may
depend on a Mac**: the whole flow must run on the iPhone.
Key findings that shaped the design:
- GoCardless **blocks browser CORS** (verified empirically: no `Access-Control-Allow-Origin`
  on preflight or response) → the PWA cannot call the API directly, ever.
- Secrets can't ship in a public static site → they live in a gitignored `.env` next to the
  script, never in app code.
- A Node CLI was built first, then **replaced with stdlib-only Python** so the tool runs
  on-device in the free a-Shell/iSH terminal apps → the Mac dependency disappeared.
Shipped:
- `sync/bank_sync.py` — link / sync / status, `--dry-run`, `--force`; token cache + refresh;
  4-calls/day rate-limit guard; pending-transaction skip; expired-consent (EUA) detection;
  sandbox-first config (`SANDBOXFINANCE_SFIN0000`) switchable to the real bank via `.env`.
- App-side import with account-UUID → app-account mapping (saved), **upsert by
  `externalId`** (idempotent re-imports; manual entries untouched; category edits preserved).
- **Regex-capable rules** (backwards-compatible with keyword rules; validated in the editor;
  seeded `ANTHROPIC` → Software) and a **review queue** for unmatched imports where assigning
  a category can teach a new rule that sweeps the remaining queue.
- **Consent-expiry warnings** in-app (7 days out and after expiry) fed by the sync file's
  agreement metadata; JSON backups now also carry budget/bank/reminder settings.
- Tests: Python mapping vs real API shapes (5/5), consent-error detection (4/4), upsert
  simulation (6/6) — plus syntax checks on everything.

### Chapter 8 — Paste-to-import + safe testing (2026-07-23)
Goal: try the app with a real-looking history without any bank/API, and answer "can a
notification auto-update the app?" (no — serverless/offline; data only enters via import).
Shipped:
- `sync/paste_to_sync.py` — converts a copy-pasted buddybank statement (merchant / payment
  type / amount lines under Italian date headers) into a `bank-sync-*.json` the app imports
  through the normal Bank sync path (mapping, upsert-by-externalId, rules, review queue).
  A genuine no-GoCardless way to load history. Same-day duplicates get stable unique ids.
- Verified on a 119-transaction sample (handles `1.234,56`-style thousands, `+`/`-` signs,
  multi-line entries); `.gitignore` now also excludes `test.txt`/`*.paste.txt` so pasted
  statements and generated sync files never get committed.

### Chapter 9 — Make imported history visible + bulk categorize (2026-07-23)
Goal: after importing months-old history, Home/Stats looked empty (they default to the
current month; Activity has no date filter, so only it showed the data). Clarified this
isn't a category problem — the Net/Income/Expense tiles don't depend on categories.
Shipped:
- On bank-sync import, the app now **jumps Home to the latest imported month** and sets
  **Stats to "All"**, so the data is visible immediately instead of hidden behind the
  current-month filter. (Re-importing the same file re-triggers the jump.)
- **"Apply existing rules to all"** button in the review queue: re-runs the rules over every
  uncategorized transaction in one tap (for after you've added rules in Settings).

### Chapter 10 — Starter rules + retroactive rule apply (2026-07-23)
Goal: seed categorization rules for the user's common merchants, and answer "does changing a
rule affect past transactions?" (previously no — rules only hit imports and the review queue).
Shipped:
- One-time `starterRulesSeeded` migration: adds a **University food** category and ~30 keyword
  rules (MENSA/CIR/ITACA → University food, CAMINITOS/PIZZERIA/SUMUP → Dining, UNICOOP/PAM →
  Groceries, AUTOLINEE/FLIX/ITABUS → Transport, ILIAD/APPLE.COM → Bills, MICROSOFT/CLAUDE →
  Software, PHARMACIE/SERENIS → Health, …). Ordered so university-specific rules beat the
  generic "BAR". Simulated coverage on the 119-tx sample: **87 auto-categorized (73%)**.
- **Retroactive rule apply**: saving or editing a rule now offers to apply it to matching
  *past* transactions (confirm dialog, shows the count and target category). So a rule change
  can update history — answering the user's question with a real capability. `bumpChanges`
  keeps the backup reminder honest.

### Chapter 11 — Merge on import (combine, don't overwrite) (2026-07-26)
Goal: let imports *merge* with existing data instead of replacing or duplicating — prompted by
the two-device situation (rules/data on the Mac, not the iPhone) and by bank sync duplicating
hand-entered purchases.
Shipped:
- **JSON backup import now offers Merge or Replace.** Merge matches categories & accounts by
  name (remapping their ids so nothing duplicates), dedupes rules by keyword+regex, and adds
  only transactions not already present (by `externalId`, then date+amount+description).
  Settings (budget/bank map/consent) fill only where the device has none. This is how two
  devices combine without either losing data.
- **Bank sync adopts matching manual/CSV entries:** when a bank row has no `externalId` match
  it looks for an existing hand-entered transaction with the same date+amount and attaches the
  bank id to it (keeping the user's category/note) rather than duplicating. Summary now reports
  "merged with entries you already had".
- Tests: bank adopt-merge + backup name-remap/dedup (10/10).

### Chapter 12 — Open onto the month that has data (2026-07-26)
Goal: after importing, Home/Stats still showed 0 € because they default to the *current* month
(the device's real clock), while the data sits in other months — and the earlier import-time
jump was lost on reload and never ran for the backup-merge path.
Shipped:
- `focusLatestData()`: on app load (and after a backup merge/replace), if the current month has
  no transactions but data exists elsewhere, Home and Stats open on the **most recent month that
  has data** instead of an empty current month. No-op when the current month already has data.
- Verified the decision logic (3/3). This is a durable fix (runs every boot), unlike the
  transient per-import jump.

### Chapter 13 — Root-cause the empty Home/Stats/Accounts + self-heal (2026-07-26)
Goal: Home/Stats/Accounts all showed 0 € while Activity was full. Got the user's exported
backup (`test.json`) and inspected it instead of guessing further.
Root cause: the `bank-sync-*.json` file had been imported through **Settings → Import backup
(JSON)** instead of **Bank sync → Import bank sync file**. The backup importer accepts anything
with `transactions[]`+`accounts[]`, so it stored the *raw bank rows* directly — every
transaction ended up with a signed `amount`, **no `type`**, and **`accountUuid` instead of
`accountId`**. Result: income/expense summed to 0 (no type) and no transaction matched any
account (bad id). Dates were fine, so Activity (unfiltered) still listed everything.
Shipped:
- `repairData()` on every boot (and after backup merge/replace): normalizes accounts (missing
  type/startingBalance) and heals transactions — derive `type` from the amount sign, make
  `amount` positive, relink `accountUuid`→`accountId` via the account's kept `uuid` (or the
  saved bank map, or the first account), drop `accountUuid`, and send category-less rows to the
  review queue. Idempotent. Verified on the real file: 119 typed, 119 relinked (buddybank
  balance €0 → €2 821,41), all three months populate.
- Guard: **Import backup now detects a `kind:"bank-sync"` file and routes it to the bank
  importer** instead of storing raw rows; refactored the bank-sync handler so both entry points
  share it.

### Chapter 14 — Tappable Top-spending rows → filtered list / review (2026-07-26)
Goal: make Home's Top-spending categories actionable.
Shipped:
- Each Top-spending row is now a button. Tapping a normal category opens the **Activity list
  filtered to that category for the current period**, where the existing sort control reorders
  by date/amount/etc. Tapping **Uncategorized** opens the **review queue** (same as the Home
  Review button), so it's reachable from the Top-spending list too.
- `reviewQueue()` broadened to include any transaction in the Uncategorized category (not only
  `needsReview`), so the review section and its count cover everything uncategorized.

### Chapter 15 — Category detail as a dismissable summary sheet (2026-07-26)
Goal: the tab-jump had no back button and clearing its filters wasn't immediate; replace it
with a light, self-contained popup.
Shipped:
- Tapping a Top-spending category now opens a **bottom sheet** (drag-down/close to dismiss)
  summarizing that category for the current period: big total, transaction count, % of the
  month's spending, Average/Biggest tiles, a **By date / By amount** sort toggle, and the list
  (each row taps through to edit). An **"Open in Activity ›"** button hands off to the full
  filtered tab for anyone who wants deeper filtering. Uncategorized still opens the review queue.
- Cleaner formatting for the Top-spending rows (name truncates, value stays put) and the new
  detail sheet.

### Chapter 16 — Network-first SW + category-sheet polish (2026-07-26)
Goal: the phone kept showing stale CSS (new JS, old styles) — the recurring "reload to get vN"
problem — plus polish the category detail sheet.
Root cause of the stale styles: cache-first service worker + iOS standalone PWAs clinging to
cached files, so `style.css` didn't refresh while JS did.
Shipped:
- **Service worker switched to network-first** for same-origin requests (fetch fresh, update
  cache, fall back to cache offline). When online the device always gets the latest CSS/JS;
  offline still works. Ends the manual "bump-and-pray" cache dance going forward.
- **"Biggest" tile is now tappable** → opens that specific (largest) transaction.
- **Category detail sheet opens tall** (88dvh via a `tall` openSheet option) so it isn't a
  half-screen popup; `sheet-body` now flexes/scrolls to fill. Added `.tile-btn` for the
  clickable tile.
Note: the transaction-row layout in the sheet was correct in CSS all along — it only looked
"poor" because the phone was rendering it unstyled from the stale cache; network-first fixes
that. One forced update (fully close & reopen the app, or re-add to Home Screen) is needed to
land the new SW; after that updates are automatic.

### Chapter 17 — All categories in Stats + group by place (2026-07-27)
Goal: Home shows only the top 5 categories; Stats should list **all** of them for the period,
and opening a category should let you see spending grouped **per merchant** (e.g. total at Zara
this month).
Shipped:
- **Stats → "All categories"** card: every category with spending in the selected period
  (Month/Year/All/Custom), sorted, with bar + % share; tapping opens the same category detail
  sheet, now parameterized by range so it reports the Stats period rather than Home's month.
- **"By place" view** in the category sheet (segment is now Date / Amount / By place): groups
  transactions by merchant with total + count; tap a group to expand its transactions.
- `merchantKey()` brand normalization: strips payment-processor prefixes (`PAYPAL *`,
  `SumUp *`, `NYX*`…), drops noise tokens, then keys on the brand word — a *generic* first word
  (BAR, MENSA, PIZZERIA, LAVANDERIA…) keeps two words so "BAR SCARPACCIA" ≠ "BAR CAFFE", while
  everything else groups on the brand alone so `ZARA MILANO 4471` = `ZARA` and
  `ESSELUNGA CANOVA` = `ESSELUNGA NOVOLI`. Verified 18/18 cases against the real statement
  descriptions (64 distinct descriptions → 58 merchant groups).

<!-- When we finish new work, add the next "Chapter N — title (date)" entry here, and update
     the "Current state" / "Roadmap" sections above to match. -->

### Chapter 18 — Settings reorganized: collapsible, searchable, grouped (2026-07-28)
Goal: Settings had become one long scroll — 11 categories and 43 rules listed inline, with no
way to find anything.
Shipped:
- **Collapsible sections** (`settingsSection()`): Budget · Categories · Rules · Import ·
  Backup & reminders · Quick-add · Danger zone. Each header shows an icon, title and a live
  summary (budget amount, category/rule counts, last backup date, items awaiting review), so
  the whole page fits on one screen and you open only what you need. Toggling flips a CSS class
  rather than re-rendering, so scroll position and in-section state survive.
- **Rules are searchable and grouped by category**: a search box filters by keyword *or*
  category name, results group under collapsible category headers with counts (43 rules → 10
  groups), and searching auto-expands matches. Regex rules carry a `regex` badge.
- **Categories as a compact 2-column grid** with usage counts, sorted by most-used, instead of
  a long one-per-row list.
- Consolidation: bank sync + CSV merged into one **Import** section; backup + reminders merged
  into one section (`reminderSettingsCard()` → `reminderSettingsBody()`).

<!-- When we finish new work, add the next "Chapter N — title (date)" entry here, and update
     the "Current state" / "Roadmap" sections above to match. -->

### Chapter 19 — Automatic backups: snapshots + linked file (2026-07-28)
Goal: "save a backup automatically on every change / when I close the app, overwriting the same
file" — so nothing has to be saved by hand.
Platform reality: **no browser on iPhone can silently write to a file** (no File System Access
API in Safari; downloads need a user gesture and create a new file each time), and iOS has no
reliable "app closing" hook. So the request is only partly satisfiable — implemented as two
layers, with the limits stated plainly in the UI:
- **Snapshots (works everywhere, fully automatic).** A complete copy of the data is written to
  a new `snapshots` IndexedDB store (schema v2) after every change (15 s debounce) and on
  `visibilitychange`/`pagehide` — i.e. when the app is backgrounded or closed. Deduped by a
  32-bit hash so identical states aren't stored twice; newest 12 kept. `DB.onWrite` hook fires
  on every mutation. Restorable in-app (Settings → Backup & autosave → Restore a snapshot),
  each snapshot also exportable as a file; a pre-restore snapshot is taken before overwriting.
- **Linked file (desktop Chromium only).** With the File System Access API, pick a file once
  and every change silently overwrites *that same file* — exactly the requested behaviour where
  the platform allows it. Handle persisted in IDB, permission re-grant button after restarts.
  On iOS/Safari the section explains why it's unavailable instead of hiding the truth.
- `wipeAll(keepSnapshots)`: restoring a backup keeps the snapshot safety net; Danger-zone delete
  clears snapshots too (and says so).
Note: snapshots protect against mistakes (bad import, wrong delete), **not** against a lost
phone or iOS clearing storage — the UI keeps pushing exported files for that.

### Chapter 20 — Insight features: heatmap, places, subscriptions, trips, comparison, security (2026-07-28)
Goal: a batch of "smart" features the user picked from a brainstorm. Decisions taken with them:
views live behind a **switcher inside Stats** (not a 6th tab), trips are **auto-suggested but
confirmed**, the app lock is **opt-in**, and the build order was left to me
(infrastructure → visual views → money features → trips/comparison → security).
Shipped:
- **Stats switcher**: Overview / Calendar / Places / Trips. `renderStats()` split into
  `statsOverview` + the new views.
- **Calendar heatmap**: month grid shaded by daily spend (single-hue sequential ramp per the
  dataviz method), over-allowance days outlined, today outlined; tap a day for its
  transactions; no-spend-days and busiest-day tiles.
- **Places**: searchable merchant ranking built on `merchantKey()`, per-merchant sheet with
  period *and* lifetime totals, average and biggest charge.
- **Subscription radar** — the user's worry was false positives, so nothing is ever applied
  automatically: a candidate needs ≥3 charges at ~monthly spacing (25–35 day median gap) with
  stable amounts, or exactly 2 charges when the amount is identical to the cent (short-history
  case). Suggestions are confirm/dismiss; dismissals stick. Confirmed subs give a monthly
  total, next-due estimate, **price-change** and **"possibly cancelled"** alerts. On the real
  data it finds Iliad, Apple, Serenis, Microsoft (€70,98/month) and nothing spurious.
- **Trips**: detects bursts of unfamiliar merchants (≥3 charges over 2–14 days, ≥60% of places
  unseen in the prior 120 days) and offers to save them; manual create/edit too. Per-trip
  totals, per-day average, by-place breakdown.
- **Comparison card** in Overview: this period vs the previous equivalent, with the five
  biggest category movers.
- **Smart rule suggestions** in the review queue: clusters the uncategorized by place and
  bulk-assigns a whole merchant in one step, optionally teaching the rule.
- **Encrypted backups**: AES-GCM + PBKDF2-SHA256 (250k iterations) via WebCrypto; import
  detects the format and asks for the password. Verified: ciphertext hides content, round-trip
  exact, wrong password rejected.
- **App lock (opt-in)**: WebAuthn/Face ID gate with "every open / after 5 min / after 30 min".
  Documented honestly in-UI: it gates the interface, it does *not* encrypt the database.
  Requires HTTPS, so it activates once the app is hosted.

### Chapter 21 — Fix the calendar layout; drop app lock and the GoCardless API (2026-07-28)
Goal: the calendar rendered badly (screenshot: last column clipped, legend and tiles drawn on
top of the grid, uncentered on desktop), and the user asked to remove the two features that
can't work today.
Root cause of the layout bug: grid items default to `min-width: auto`, so `repeat(7, 1fr)`
let cell content push the columns past the card — and `aspect-ratio` on stretched grid items
made the browser mis-measure the grid's height, so siblings overlapped it. The horizontal
overflow was also what threw off centering on desktop.
Shipped:
- `repeat(7, minmax(0, 1fr))` + a fixed `grid-auto-rows: 46px` instead of `aspect-ratio`;
  cells get `min-width: 0` and `overflow: hidden`; legend separated by a hairline. Verified
  arithmetically: on a 390 px iPhone the grid is exactly 322 px wide (42.6 px cells, 46 px
  tall) — fits with no clipping and keeps a ≥40 px tap target. Slightly taller rows ≥480 px.
- **Removed the app lock** (WebAuthn engine, Privacy section, lock screen, CSS): it needs
  HTTPS, so it was dead weight on a locally-served app.
- **Removed the GoCardless API integration**: deleted `sync/bank_sync.py` and
  `sync/.env.example`, dropped PSD2 consent storage, the Home expiry banner and the Settings
  consent status; rewrote `sync/README.md` around the converter only. **Kept**
  `sync/paste_to_sync.py` and the file import (renamed "Import statement file"), since that is
  the workflow actually in use — it never touched the API.
- Encrypted backups stay (they work offline everywhere).

### Chapter 22 — Transfers, minimalism pass, undo, repeat, category limits, search (2026-07-30)
Goal: a batch chosen from a design critique — fix the transfer correctness gap, strip the UI
back, remove daily friction, and add per-category budgets + global search.
Shipped (three commits):
1. **Account transfers** (correctness, not a nicety): moving money between accounts previously
   had to be logged as an expense *and* an income, inflating both totals and distorting Net.
   New `transfer` type with `accountId` → `toAccountId`: `accountBalance()` debits one and
   credits the other, and transfers are excluded from income/expense/net, category views,
   budgets, all stats, subscriptions, trips, day totals and bank-sync adoption. Shown with ⇄
   and "From → To". Verified 7/7 balance/aggregation cases.
   **Undo replaces confirm dialogs** for deletes (`U.toastAction`), and the add sheet offers
   **one-tap repeat chips** of your most frequent recent charges (undoable).
2. **Minimalism pass.** Stats' two stacked segmented controls became one row — `‹ period pill ›`
   opening a range picker (4 permanent buttons removed). Home leads with **one hero number**
   (today's allowance when a daily budget exists, else month net) with income/expense as a
   quiet line; the 3 stat tiles are gone and the budget card no longer repeats today's figure.
   Stats' donut + category list merged into a single card — the separate legend and duplicate
   "All categories" card said the same thing twice. Tab bar and FAB now use **monochrome inline
   SVG** line icons instead of emoji, and 17 button labels were tightened.
3. **Per-category budgets** (`meta.categoryBudgets`): optional monthly limit per category, set
   in Settings → Budget → Category limits, with spend/limit meter in the category detail sheet.
   **Global search** from the Home header: one field across notes, places (merchant-normalized,
   so "unicoop" finds all branches), category and account names, *and* amounts ("2,80"), with
   category and place shortcuts. Verified against the real data.

### Chapter 23 — Private mode (2026-07-30)
Goal: hide the figures that expose you to someone glancing at the screen — explicitly *not*
the daily allowance, which reveals nothing about your balance.
What counts as sensitive (the design decision): **wealth**, not activity. Level 1 "Balances"
masks the combined total, per-account balances, the month's net/income/expense line, stats
tiles and period-comparison deltas. Level 2 "All amounts" additionally masks every individual
figure (transactions, category totals, places, trips, calendar day amounts). The
"left to spend today" figure is never masked at either level.
Shipped:
- `meta.privacy = { on, level, auto }`; masking is done purely with CSS on existing class
  names (`body.privacy` / `body.privacy-all` + a `sens` class on the hero only when it shows
  Net), so no render call sites had to change.
- Eye toggle in the Home header, plus a **Private mode** section in Settings (on/off, level,
  and "re-hide when I close the app" which flips it back on at `visibilitychange`).
- **Tap to peek**: tapping a blurred summary figure reveals it for 4 s; figures inside buttons
  are excluded so the tap can't also trigger that row's action.
- Stated in-UI: this hides numbers on screen, it is not encryption.
Also documented: **Trips** are a *report*, not a filter — trip spending still counts toward
monthly totals. An "exclude trips from monthly stats" option remains open.

### Chapter 24 — Trip budgets, category order, universal importer (2026-07-30)
Decisions taken with the user: only **confirmed subscriptions** are exempt from trip
exclusion; trips get an **optional budget** (their idea, better than a global toggle);
categories order **recent-first then frequency**; the importer is **generic auto-detect**.
Shipped:
- **Trip accounting.** `tripSettings.excludeFromStats` (default on) keeps trip spending out of
  monthly charts, tiles, top-spending and comparisons. Separately, a trip with its own
  `budget` spends from that pot instead of the monthly budget, with its own remaining and
  daily allowance (Home shows a card while you're on the trip); an *unbudgeted* trip still
  draws on the monthly budget. Confirmed subscriptions charged mid-trip always count as
  normal in both. Income and transfers are never reclassified. Verified 12/12 edge cases.
- **Category order**: last 4 picks first (`meta.recentCategories`), then by usage, applied to
  every category picker.
- **Universal importer** (`js/detect.js`). Combines header-name matching in several languages
  with *content sniffing* (how many values parse as dates/numbers, text length, cardinality),
  so it works when headers are unknown, unhelpful or absent. Handles: preamble junk above the
  header, missing header row, `,`/`;`/tab/`|`, EU vs US decimals, debit/credit pairs, ISO
  datetimes, textual months, 2-digit years, parenthesised negatives, currency symbols, and
  **JSON** exports (records found even when nested under a wrapper key). DD/MM vs MM/DD is
  inferred from values >12 and **flagged as ambiguous** when every date fits both, with a
  format selector in the confirmation step. Verified end-to-end on six formats: Italian bank
  with preamble + debit/credit, Revolut-style, US bank, headerless CSV, nested app JSON, TSV
  with Italian month names — 6/6.
  A bug found by those tests: single-decimal values like `-21.7` were read as EU thousands
  (→ -217); the decimal heuristic now treats "exactly three digits after the separator" as
  grouping and anything else as a decimal point.

### Chapter 25 — Import: unsigned amount + direction column (2026-07-30)
The user asked what happens when a file has a positive-only amount column plus a separate
expense/income column. Answer at the time: **it broke** — direction came only from the sign,
so every row would have imported as income.
Shipped a third import mode, "Amount + type":
- `Detect.detectDirectionColumn()` finds a low-cardinality column (≤6 labels) whose values
  read as directions in ≥80% of rows, scoring higher when both directions appear; it will not
  fire on a Category column.
- `Detect.classifyDirection()` understands Uscita/Entrata, Expense/Income, Debit/Credit,
  Addebito/Accredito, Withdrawal/Deposit, D/C, +/− and Spanish/German equivalents.
- The confirmation step lists **each distinct label with an Expense/Income toggle**, so any
  wording (even untranslated or bank-specific) can be mapped by hand; the mapping is saved
  with the bank preset for next time.
- Verified 3/3 end-to-end (Italian Uscita/Entrata, English Expense/Income, D/C letters) plus
  13 classification cases and a no-false-positive check against a Category column.

### Chapter 26 — Cash withdrawals + foreign-currency trips (2026-07-31)
Two features the user proposed; both were analysed for trade-offs first, then built to their
choices ("sometimes/roughly" cash tracking, confirm-in-preview detection, one editable rate
per trip, foreign currency only inside trips).
**Cash withdrawals.** Before: a withdrawal imported as a plain expense, so withdrawing €100
and later logging €30 of cash purchases counted €130 spent. Now the importer flags likely
withdrawals and offers to book them as **transfers to a cash account** (reusing the transfer
type), with a per-row opt-out and the choice remembered.
Detection is deliberately conservative: a withdrawal word must be present (prelievo, bancomat,
withdrawal, retrait, abhebung…), and **bare "ATM" never matches** — the user's own data has an
`ATM ` → Transport rule because ATM is Milan's transport operator. Verified 11 cases including
those false positives.
Because cash spending is only logged "roughly", accounts also gained **Reconcile balance**:
enter what you actually have and the gap is booked as a single adjustment, so a cash account
can't drift forever.
**Foreign-currency trips.** A trip can carry a `currency` + `rate` (€ per unit). While inside
that trip the add sheet takes the amount in the local currency with a live "≈ €" preview and a
one-tap switch back to euro. **EUR stays canonical** (`amount`), with `origAmount`/
`origCurrency`/`rate` kept alongside, so every existing budget/stat calculation is untouched.
Editing the trip's rate later offers to **recompute** that trip's converted amounts.
Honest limit stated in-app: rates are entered by hand — the app makes no network calls, so it
cannot fetch live rates.
The duplicate risk flagged during analysis proved real (manual €29,50 vs bank €29,68), so
bank-sync adoption now accepts a **close match (<5%) for converted entries** and takes the
bank's euro figure as authoritative, back-calculating the true rate. Verified 15 cases across
both features.

### Chapter 27 — Fix: exchange rates parsed as money (2026-07-31)
Bug reported from real use: setting a Turkish Lira rate of `0.018` made 100 TL show as
thousands of euro. Cause — the rate field used the *money* parser, which reads three digits
after a separator as thousands grouping (`1.234` = 1234, correct for money), so `0.018`
became **18**: a 1000× error.
Shipped:
- `U.parseRate()`: for rates both `.` and `,` are decimal points and there is no thousands
  grouping, so `0.018` stays 0,018 and `1.234` stays 1,234. Verified 8 cases.
- Rate entry now has a **direction toggle** — `1 € = ? TL` or `1 TL = ? €` — because for weak
  currencies the first reads straight off an exchange board (1 € = 38 TL) while the inverse
  needs four decimals. Switching direction converts the value in place; the canonical stored
  rate is always € per unit, so nothing downstream changed. The hint previews both ways
  ("100 TL ≈ 2,63 € · 10 € ≈ 380 TL").

### Chapter 28 — Fix: add-transaction sheet rendered only the repeat chips (2026-07-31)
Reported: tapping + showed only "Repeat a frequent one" and nothing else.
Cause — my own bad edit in Chapter 26. The foreign-currency block was inserted by matching
the first `amount-wrap` in the file, which belongs to **`openBudgetSheet`**, not
`openTxSheet`. So the budget sheet held code referencing `existing`/`fx` (undefined there),
while the transaction sheet appended an `fxLine` that didn't exist in its scope — a
ReferenceError mid-build, leaving only the fields appended before it.
Note: `node --check` passes on this happily, since it's a scope error, not a syntax error.
Shipped:
- Moved the whole fx block into `openTxSheet` and restored `openBudgetSheet`'s plain amount
  field.
- Added a **scope check** to the verification routine: extract each sheet function and confirm
  every fx/field identifier it uses is declared inside it. That is the check that would have
  caught this, and it now passes for both functions.

### Chapter 29 — Trip budgets speak the local currency (2026-07-31)
Request: the trip daily budget should show what's left in the local currency, not just euro —
while abroad you compare prices locally, not in converted euro.
Shipped: `fmtTripMoney()` / `fmtTripBoth()` helpers, applied everywhere a trip figure appears.
On the Home trip card the **local amount is now the headline** ("449,92 TRY left for today")
with the euro underneath ("≈ 11,84 € · 5 days left"); the meter line, trip detail header,
budget meter, remaining/today's allowance, and the trip list rows all show local with euro
alongside. Trips without a currency are unchanged (plain euro), since the helpers fall back.

### Chapter 30 — Trends: how spending moves across months (2026-08-01)
Request: more graphs — especially how categories vary month to month — plus a view on what
else is worth plotting. Overview answers *where did this month go*; nothing answered *is that
normal*, which is the question that actually changes behaviour. So Stats gained a fifth tab,
**Trends**, entirely month-over-month with a 6 / 12 / 24-month window.

Six cards, each earning its place:
- **Categories over time** — stacked bars, top 6 categories + Other. Tapping a legend chip
  isolates one category as plain bars with a caption comparing this month against its own
  average ("Shopping · 244,14 € this month vs 102,88 € average (+137%)").
- **What changed** — each category's latest month against the mean of the *3 preceding*
  months, not just the previous one, so a single odd month doesn't read as a trend. Sparkline
  per row; tap opens that category's month.
- **Pace this month** — cumulative day-by-day curves for this month vs last (plus the budget
  as a straight diagonal). The only chart that answers "am I running hotter *at this point*
  in the month"; the current curve stops at today rather than flat-lining into the future.
- **Fixed vs one-off** — confirmed subscriptions against everything else. Hides itself until
  at least one subscription is confirmed, rather than showing an all-blue chart.
- **Savings rate** — share of income kept per month; hidden unless ≥2 months have income.
- **Weekday rhythm** — average spend per weekday, counting every elapsed day so quiet days
  pull the average down honestly.

New chart primitives in `charts.js`: `stackedBars` (2px surface gaps, only the top segment
rounded), `multiLine` (shared axis, dashed comparison series, partial series allowed so a
half-finished month simply stops), and `sparkline` for list rows.

Verified by extracting the real `statsTrends`/`trendMonths` from `app.js` and running them
against a fake DOM with a 14-month synthetic dataset — all rAF callbacks forced so every
chart actually draws. 27 checks across three window lengths, category isolation, an empty
window, and single-month data (no previous month to compare against): all pass, no NaN and
no `undefined` in any rendered text.

### Chapter 31 — One backup file instead of twenty (2026-08-01)
Reported: every export writes a new file because the name carries the date, so the folder
fills up. Two causes, both fixed:
- **The name.** Backups are now `expense-tracker-backup.json`, fixed. Version history already
  lives in device snapshots, so dating the file bought nothing. A Settings toggle ("Add the
  date to the file name") restores the old behaviour for anyone who wants separate copies.
- **The mechanism.** A plain `<a download>` on iPhone lands in Safari's Downloads folder and
  silently numbers duplicates — a fixed name alone wouldn't have helped. New `U.saveFile()`
  routes through the **Web Share sheet** on touch devices without `showSaveFilePicker`, where
  "Save to Files" into the same folder offers **Replace**. Desktop keeps the plain download.
  Cancelling the sheet no longer counts as a completed backup (`lastBackup` stays put) and no
  longer double-saves; a lost user gesture (e.g. after the encryption password prompt) falls
  back to the download path.
Verified with a util.js harness across five environments — desktop Chrome, macOS Safari,
iPhone, cancelled sheet, lost gesture — plus name-rule checks. 17/17 pass.

### Chapter 32 — A new month shouldn't look like a broken app (2026-08-03)
Reported: August started and the Stats overview shows nothing but zeros. Zeros can mean four
completely different things and the app rendered them identically, so the honest fix was to
make the empty state say *which* it is:
- **Nothing recorded yet** — offers a one-tap jump to the most recent month that has data.
- **It's all trip spending** — names the trip and the hidden total ("65,00 € across 2
  transactions belong to Istanbul"), then offers *See the trip* or *Count trips in stats
  instead*. This one was genuinely invisible before: trip exclusion is deliberate, but a
  silent deliberate exclusion is indistinguishable from a bug.
- **Only transfers** — money moved between your own accounts, which is never income or
  expense; links to those movements in Activity.
- **Empty app** — invites the first transaction instead of showing an error-shaped screen.
The trigger changed from `txs.length === 0` to `income === 0 && expense === 0`, which is what
"looks empty" actually means — a month of nothing but transfers used to slip past it and show
a wall of zero tiles.

Also fixed a real month-boundary bug found while looking: `now` was captured once at load, but
a home-screen PWA sits **suspended for days rather than reloading**. Resume it after the 1st
and Home/Stats were still on last month while labelling it "this month". `refreshToday()` now
runs on resume and rolls both forward — but only if they were still following the current
month, never if you had deliberately navigated elsewhere, and never for a custom range or
all-time.

Verified by running the real `statsEmptyNote`, the trip-exclusion helpers and `refreshToday`
against a fake DOM: 23 checks over all four empty causes (including a confirmed subscription
during a trip, which must *not* be reported as hidden trip spending), the buttons' actual
side-effects, and four rollover cases. All pass.

### Chapter 33 — The daily budget that couldn't move (2026-08-03)
Reported: adding an expense for a past day doesn't update the daily budget — noticed while
travelling. I reproduced it before touching anything, running the real `budgetStatus` and
`tripBudgetStatus` against pinned dates. The redistribution maths turned out to be correct in
every scenario, which made the actual defect a UI one:

**While a budgeted trip is running, Home's hero shows the *monthly* allowance — the one number
trip spending can never touch.**
```
after adding 100 € dated yesterday, mid-trip:
  monthly (the hero): 20,69 €  →  20,69 €     unmoved, by design
  trip (a card below): 50,00 €  →  37,50 €     correct all along
```
So the headline was frozen no matter what you entered. The trip now takes the hero whenever
one is active and budgeted (in its local currency, euro beneath), and the trip card below
collapses to a "Today 12,50 € / 37,50 €" line instead of repeating it — the same treatment
`budgetCard` already gets when the hero shows today.

**A second, genuine hole found while testing:** expenses dated *after* today counted in the
month total but in neither `spentBefore` nor `spentToday`, so a rent booked ahead inflated
every remaining day's allowance until the day it arrived. Both budgets now reserve it
(`committedAhead`), and the trip card names it ("160,00 € already booked on later days").

**And the reason it read as "not updated" even when it did move:** 50 € added to a past day
changes today by 50/29 = 1,72 €, because that is what spreading an overspend over the days
left *means*. The budget card now spells it out:
`▼ 0,39 € vs the 19,35 € base — 50,00 € spent earlier, spread over the 29 days left.`

**Tests now live in the repo** (`node tests/run.js`) instead of a scratchpad that gets wiped:
syntax, a **scope check** over 23 render/money functions (the Chapter 28 class of bug, which
`node --check` accepts happily), and 12 budget scenarios covering back-dating, forward-dating,
trips with and without their own pot, month boundaries, monthly mode, and a parked past month.

### Chapter 34 — A trip gets its own stats page (2026-08-03)
Request: opening a trip only listed the places you spent at — it wanted the same plots the
month gets in Stats. A trip *is* a period, so it now gets the same treatment, drawn in the
trip's own currency because that's what you were reading off price tags.

Three cards inside the trip sheet:
- **Day by day** — one bar per trip day, with the even-spend line drawn across when the trip
  has a budget ("daily pace"). Tapping a bar opens that day's transactions, which meant giving
  `Charts.bars` an `onBar` callback and an optional `refLine`/`refLabel`.
- **Where it went** — donut plus the full tappable category list with percentages, each row
  scoped to the trip's dates rather than the month.
- **Pace** — cumulative spend against a straight even-spend line, ending with a verdict
  ("1,75 TRY behind an even spend by day 8"). An unfinished trip stops the line at today
  instead of flat-lining into the future. Hidden entirely when the trip has no budget.

The Places list is no longer inert — rows open the merchant detail, and totals moved to the
local currency like everything else.

The charts use the **same expense set as the budget meter directly above them** (excluding
confirmed subscriptions), so the numbers agree; when that set differs from the header total,
a line at the bottom says exactly how much was left out and why.

`tests/trip-charts.test.js` renders the real `tripCharts` against a fake DOM with every rAF
forced: 20 checks over a finished foreign-currency trip, an active one (pace must stop at
today), a trip with no budget, an empty trip, and a one-day trip whose axis is degenerate.

### Chapter 35 — Move the blocks where you want them (2026-08-03)
Request: let the cards be reordered — in Trends, and generally. Rather than bolt drag-and-drop
onto three render functions, every stacked card became a **block** with a stable key, and each
view declares its catalogue in one place:

```
BLOCKS = {
  dashboard:        trip · budget · top
  'stats-overview': tiles · compare · inout · net · categories
  'stats-trends':   mix · movers · pace · fixed · savings · weekday
}
```

`renderBlocks(root, viewKey, builders)` walks the user's order and calls each builder, which
returns a node **or null** when the block doesn't apply right now (no active trip, no budget,
no income to compute a savings rate from). A null keeps its place in the order instead of
losing it, and a hidden block is never built at all — so hiding a chart you never look at also
skips its work.

Order and visibility live in `meta.blocks`, so they survive a reinstall and ride along inside
backups. Two details that matter over time: a key that no longer exists is dropped, and a
block added by a later app update is slotted in at its **default position** rather than dumped
at the bottom, so a new card shows up where it belongs.

The ⇅ button in the Home and Stats headers opens an **Arrange** sheet. In Stats it acts on
whichever sub-view you're on. Each row has a drag handle, up/down arrows, and an eye to hide.
The arrows exist because they always work; the drag is the nice path.

The drag deliberately rebuilds nothing mid-gesture — the other rows slide out of the way with
transforms and the array is spliced only on release — so the pointer never loses its target,
which is what makes it survive a finger on a small screen. `touch-action: none` on the handle
alone means the page still scrolls normally everywhere else.

`tests/blocks.test.js`: 22 checks over the order maths (saved order, dropped keys, duplicates,
newly-added blocks), the render pass (hidden never built, null skipped), the sheet's arrows and
eye writing to meta, and the drag itself — dragging down two slots, to the top, a one-slot
nudge, a wobble that must change nothing, a yank past the end that clamps, and a single row
that must not crash.

### Chapter 36 — A front door for the repo (2026-09-03)
Request: make the repository understandable to someone who lands on it cold — a description, a
README, a licence, "everything to make it look good".

Until now the only description of this project was *this diary*: 875 lines, oldest-first,
written for us. It's the right artefact for remembering **why**, and the wrong one for a
stranger deciding in ten seconds whether the project is interesting. So the diary keeps its
job and a `README.md` takes the other one.

Shipped:
- **`README.md`** — the pitch first (private, offline, no server, data as files), then why it
  exists, the feature set grouped by daily use / money model / stats / import / privacy, a
  quick start (`python3 -m http.server`, plus the GitHub Pages → Safari → Add to Home Screen
  path), the file-by-file structure table, how to run the tests and what each of the three
  layers catches, the known limitations *with their reasons*, and contributing notes that lead
  with the constraints — because on this project the constraints are the product, and a PR that
  adds a dependency or a network call is the likeliest way to break it.
- **`LICENSE`** — MIT, 2026. Badges in the README for licence, CI, no-dependencies, no-build,
  PWA.
- **`.github/workflows/tests.yml`** — checkout, Node 20, `node tests/run.js`. Nothing to
  install, so CI is six lines of real work; the badge is honest because the suite is the same
  command we run locally.
- **GitHub metadata** — repo description and ten topics (`pwa`, `offline-first`,
  `vanilla-javascript`, `indexeddb`, `privacy`, `ios`, …), so the repo is findable and its
  About box says something.

Also corrected here: the sections above the timeline still described `sync/bank_sync.py` and the
GoCardless PSD2 flow in the architecture table and in "Current state" — both deleted back in
Chapter 21. Writing a README that had to be *accurate* is what surfaced it, which is an argument
for the README beyond politeness to strangers.

Left alone deliberately: `convert.py` at the repo root, an untracked near-copy of
`sync/paste_to_sync.py` minus its docstring. It's either a scratch edit or a newer version —
either way that's a call to make with the file open, not while writing docs.

### Chapter 37 — Screenshots, and the bug they found (2026-09-03)
A money app is judged on what it looks like, and the README described a UI nobody could see.
Two constraints shaped the answer: the repo is public, so no real spending history goes in it,
and the app has no dependencies, so the capture tooling can't either.

- **`tools/demo-data.js`** — a seeded generator (mulberry32, so a commit always renders the same
  charts) producing ~470 invented transactions over 14 months as a normal backup file. It has to
  be *rich*, not just non-empty: the blocks hide themselves when they have nothing to say, so it
  seeds a monthly budget, four confirmed subscriptions, per-category limits, monthly transfers
  to savings and cash, a hot December and a quiet February for "What changed", and the Istanbul
  trip priced in lira. `lastBackup` is set so the reminder popup doesn't cover the screen we
  came to photograph.
- **`tools/screenshots.js`** — serves the repo over http (a service worker needs a real origin),
  seeds IndexedDB through `DB.replaceAll` — the same path a restored backup takes — reloads, and
  walks the tabs at 390×844@2x. Puppeteer is installed *outside* the repo and reached via
  `NODE_PATH`, so the app's zero-dependency claim stays true.

Three things the capture taught us, each a small lesson about screenshots being a *test*:
1. Today's random rolls put Home over budget about half the time. Accurate, and a terrible
   first impression — so the generator keeps the current day light and the hero reads
   "Left to spend today" in green.
2. Stats opened on a three-day-old month: "Income 0,00 €" on the page whose whole job is
   comparison. The script now steps back one month to the last complete one.
3. Selectors like `.month-nav .mn-btn` matched the *hidden Home* copy first, and a sheet left
   open swallowed the next tab tap and silently produced a duplicate image. Both now scoped and
   awaited.

**And a real bug, found because a screenshot can't look away.** The Activity list rendered the
merchant name, the "category · account" subtitle and the amount all on one line, overlapping.
Cause: `renderTxRow` (and `openReviewSheet`) build the row from `<span>`s. `.tx-main` is a flex
*item*, so it blockifies — but its children aren't, so `.tx-title` and `.tx-sub` stayed
`display: inline`, sat side by side, and their `text-overflow: ellipsis` did nothing, because
ellipsis needs a block box. Measured in-page before and after: the subtitle used to end at
342 px with the amount starting at 288 px. Fixed with `display: block` on both classes — one
CSS change rather than editing two call sites — cache bumped to `expense-tracker-v38`.
Present since 2026-07-23 (Chapter 7), in the app's most-used list.

Six images land in `docs/screenshots/` and open the README. The generated
`tools/demo-backup.json` is gitignored: the generator is deterministic, so the output is
reproducible rather than worth committing.

### Chapter 38 — Import: categories that come from the file (2026-09-06)
Request, with a sample: an export shaped
`date,account,category,amount,currency,converted amount,currency,description` where the
**description column is empty** and the real information sits in a **category** column
(Intrattenimento, Ristorante, Bar). Until now the importer read only the description and ran it
through the keyword rules, so a file like that imported entirely into *Uncategorized/Other* —
the one column that actually knew the answer was ignored.

`Detect.detectColumns` had returned a `category` candidate since Chapter 24; nothing consumed
it. Now the wizard does.

- **Mapping step** gains an optional **Category column** picker, defaulting to whatever was
  detected and offering *"None — use my keyword rules"*. It rides along in bank presets
  (`catCol` / `catName`); a preset saved before today simply has none.
- **Confirm step** gains a **New categories** card. Names are matched against the app's own by
  `catKey()` — case, accents and inner spacing don't count, so `SANITÀ`, `Sanità` and `sanita`
  are one category. Matches are reused; the rest are listed with a guessed icon, a colour that
  *continues* the palette rather than restarting it, and a count of affected rows. Each can be
  switched off individually, and switching one off drops those rows back to the keyword rules,
  with the summary and preview table updating live.
- **Precedence**: the file's category beats a keyword rule. It's what the user actually filed
  the transaction under; our rules are an inference. An empty cell still falls through to the
  rules, then to *Other*.
- `catEmojiFor()` guesses an icon from the name in Italian or English (Ristorante → 🍽️,
  Bar → ☕, Intrattenimento → 🎬, Stipendio → 💰), falling back to 📦. Only a guess — everything
  is editable in Settings afterwards.

Two ordering details that would have been bugs. New categories can't be assigned while parsing
rows, because they don't exist until the user agrees to create them; so rows carry `_rawCat`
and `assignCategories()` runs afterwards, again after creation. And creation has to happen
*before* the cash-withdrawal pass, which nulls the category on rows it converts to transfers —
the other order would have resurrected a category on a transfer.

`tests/import-categories.test.js`: 30 checks over name matching (case, accents, spacing, blanks,
a duplicate name already in the app), the sample file itself (3 distinct names from 4 rows, in
first-seen order, repeat counted twice, distinct palette colours continuing past the existing
categories) and the icon guesses. One of them found a real gap on the first run: *Sanità*, a
common Italian category name, fell through to 📦.

`openMappingSheet` and `openImportPreview` joined the scope-check list — this is exactly the
Chapter 28 failure mode, and both are now guarded. `catEmojiFor` can't be: the checker strips
strings but not regex literals, so it reads an `a|b` alternation as undeclared identifiers. Its
unit test covers it instead, and the limitation is now written down in `tests/run.js`.

**Known interaction, not fixed here.** Duplicate detection keys on date + amount + description.
With this file shape the description is empty, so two genuinely different transactions of the
same amount on the same day look identical and the second is skipped. Widening the key to
include the category would help but not settle it, and it would have to change
`existingDupKeys()` in step — a deliberate decision for its own chapter.

### Chapter 39 — The update that never arrived (2026-09-06)
Reported right after Chapter 38 shipped: *"I still don't see a category column selector."*
The feature was on `main`, deployed, and verified end-to-end in a browser. So the bug wasn't
the feature — it was that a shipped release doesn't necessarily reach an installed copy.

Root cause, found by reading the deployed response headers rather than guessing:
GitHub Pages serves `js/app.js` with **`cache-control: max-age=600`**. The service worker
calls itself "network-first", but a plain `fetch(request)` inside a worker is still served by
the **browser's own HTTP cache**. So the worker faithfully went to "the network", got a
ten-minute-old file back, and cached *that* as the fresh copy. Belief and behaviour diverged,
silently, with no way to notice.

Shipped:
- `fetch(e.request, { cache: 'reload' })` in the worker: bypasses the HTTP cache for the
  request while still updating it. Network-first now actually means the network.
- **Update checks while running.** An installed PWA can stay resident for days, so
  `register()` alone never notices a new release. `reg.update()` now runs whenever the app
  returns to the foreground, and a `controllerchange` triggers exactly one reload — otherwise
  a running page would be half old code and half new.
- **The build is now visible.** Settings' footer reads `… · v40`, taken from the service
  worker's *own* cache name, so it reports what is genuinely installed rather than what the
  file it's printed from claims. Without this there is no way to tell a missing feature from a
  stale copy, which is the question that cost the most time here.
- `caches` joined the scope-check's known globals — it had never been used before, so the
  checker flagged `renderSettings` on the first run. Working as designed.

The lesson worth keeping: *verified in a browser* and *reaching the user's device* are two
different claims, and only the first was tested. A version string in the UI is the cheapest
possible instrument for telling them apart.

### Chapter 40 — Spending that shouldn't shape the daily allowance (2026-09-06)
The car breaks. 900 € against a 1.800 € budget, and the redistributing mode divides what's
left across the days remaining: the app announces roughly 0 €/day for three weeks. Accurate
arithmetic, useless advice, and it arrives exactly when the month already feels bad.

Before this there was exactly one budget exemption in the whole app — `countsInBudget` was
four lines, exempting only expenses inside a trip with its own pot.

**The design decision that shaped everything else:** the first sketch keyed the offer off
size — "more than 25% of the budget". The user pushed back, correctly: people want to exclude
small things too. So the rule became **relative, never absolute** — an expense is unusual when
it is ≥3× the median of *its own category's* last six months. That inverts the naive version
in both directions: rent, the largest line every single month, is never flagged; a 35 € charge
in a category that normally sees 8 € is. An absolute threshold gets both of those backwards.

Three ways in, one primitive underneath:
- **`excludeFromBudget` on the transaction**, deliberately **tri-state**. `true` and `false`
  are the user's explicit word; `undefined` defers to the rules. That is what lets someone
  re-include a single charge without abandoning the rule that caught it — and it doubles as
  the "don't ask again" record for a dismissed suggestion.
- **A category flag** (`meta.budgetSkip.categories`): Health, Taxes, Car. Handles small
  amounts with no per-transaction decision at all, which is the case a size threshold could
  never reach.
- **Note keywords** (`meta.budgetSkip.keywords`), the user's own words — the same shape as the
  category rules, so it needs no new concept explained.

Everything funnels through `budgetSkipReason(t)` → `countsInBudget`, one choke point, and the
same reason excludes an expense from a *trip's* pot too — "don't count this against my budget"
shouldn't depend on which pot it landed in.

**Excluded is not hidden.** The money still counts in Net, Stats, category totals and the
account balance; only the allowance skips it. The card says so out loud —
`1.469,00 € left · 60,00 €/day base · 80,00 € excluded` — because a meter that quietly ignores
money stops being a meter.

Two pre-existing bugs surfaced while wiring this up, both about durability:
- **Backups carried almost nothing.** `buildBackupPayload` whitelisted three meta keys, so
  **trips, confirmed subscriptions, category limits and the block layout were all lost on
  restore or device transfer** — despite Chapter 35 claiming the block layout "rides along
  inside backups". It didn't. The whitelist now carries every setting the user configured by
  hand, and still excludes the four device-local bookkeeping keys (`lastBackup`,
  `changesSinceBackup`, `backupSnoozeUntil`, `installedAt`), which would otherwise tell a
  restored device it had just backed up.
- **The merge path rebuilds each transaction field by field**, so anything not listed was
  dropped: `origAmount` / `origCurrency` / `rate` — a merged trip lost the amounts as they were
  actually paid — and `toAccountId`, which broke merged transfers. Both restored, along with
  the new flag. Settings that name categories (`categoryBudgets`, `budgetSkip.categories`) now
  travel through the same id remap the transactions do, or they'd point at categories that
  don't exist on the receiving device.

`tests/budget-exclusions.test.js`: 24 checks over the flag's three states, the category and
keyword rules, the override interaction, and the detector — including the two cases that
matter most, *rent is never flagged* and *a small unusual charge is*, plus insufficient
history, the six-month window, and not re-asking once answered. Verified end-to-end in a
browser as well: the Home prompt, the live recount after answering, the keyword rule, the
Settings sheet, and the add sheet's switch flipping itself as a keyword is typed.

### Chapter 41 — UI review on a branch: the picker, the filters, and three bugs (2026-09-07)
Brief: a UI/UX pass on a new branch (`ui-refresh`), keeping every feature and keeping `main`
— which is live — untouched. Method: generate a 30-category, 500-transaction dataset and
screenshot every screen headlessly, because a screenshot can't look away. Three design
decisions were put to the user with mockups; all three recommendations approved.

**The category picker.** With 30 categories the old picker was a single horizontal strip
showing two and a half chips — finding "Parrucchiere" meant scrolling blind. Now: the ~8 most
likely categories (recent picks first, then frequency) as *wrapped* chips, the current
selection always kept visible wherever it ranks, and an "All 30 ›" chip opening a searchable
grid sheet (`openCategoryPickSheet`, matching through `catKey` so accents and case don't
matter). Under ~9 categories nothing changes — the chips simply all fit. The colour dot left
the chips too: every category already carries an emoji, and two identity marks per chip is one
more than needed.

**Activity filters.** Search + three dropdowns + two date fields — three rows of controls
before the first transaction. Now one row: search plus a `Filter · n` button, everything else
in a sheet. The state is never hidden though: each active filter is a pill with its own ✕,
and Reset clears the lot. Nothing was removed; every control moved intact.

**Three bugs found by the tour:**
- **The outlier prompt flagged rent every month.** With rent inside "Bills" next to 10-60 €
  utilities the category median is small, so 680 € read as "9× your usual" — and each month's
  rent is a fresh transaction, so it would never stop asking. Chapter 40's tests missed it
  because they gave rent its own category. Fix: an amount the category has already seen twice
  (±5%) is a standing charge, not an anomaly — and confirmed subscriptions are skipped
  outright. The €450 one-off in the same category still fires.
- **Calendar drew two month navigators.** Its own ‹ › under the header's — both driving the
  same `ui.stats.y/m0`. The inner one now appears only when the period selector is on
  Year/All/Custom, where the calendar genuinely needs its own month.
- **Every row wore a faint red rim.** The swipe-action layers sit behind each row at all
  times, and their edge bled through the rounded corners. They're now painted only
  mid-gesture, removed after the close animation rather than before it so the colour doesn't
  vanish while the row is still sliding back.

Also: repeat chips fall back to the category name when the note is empty (they rendered
blank for description-less users), and `.switch-row` sub-labels got their muted style.

Two more scope-check limitations written down: destructured parameters read as undeclared
identifiers (makeSwipeable), joining the regex-literal case. 19 new checks between
`budget-exclusions` regressions and a 16-assertion browser run over the picker, the filter
sheet, the pills, the rim and the calendar.

### Chapter 42 — Any emoji, not just our 28 (2026-09-07)
Asked: why is the category icon limited to a fixed set? Fair question, and the honest answer is
that there was never a technical reason. There is no web API to *open* an emoji keyboard, so
the original picker sidestepped the keyboard entirely with a tap-only grid — and a convenience
quietly became a ceiling. But a plain text input already reaches the keyboard: on iOS every
keyboard carries the emoji key. So the grid keeps its job as shortcuts, and an input lifts the
lid.

`emojiPicker(current, quick, onChange)` — one helper, used by **both** the category sheet and
the trip sheet, which had the same problem with an even smaller set of eight.

The interesting part is splitting the input. An emoji is rarely one character: 👨‍👩‍👧‍👦 is four
codepoints joined by ZWJ, 👍🏽 carries a skin-tone modifier, 🇮🇹 is two regional indicators, ❤️
ends in a variation selector, #️⃣ is a keycap sequence. `value[0]` or `slice(0, 1)` shreds every
one of them. So `graphemes()` uses **`Intl.Segmenter`** with grapheme granularity, and
`lastGrapheme()` takes the newest cluster — which is what makes tapping a second emoji *replace*
the first while the keyboard stays open for browsing.

A hand-written regex covers engines without `Intl.Segmenter` (Safari before 14.1). Writing the
test for it was worth it immediately: the first version handled families, flags, skin tones and
variation selectors but **shredded keycaps**, because `#` isn't `Extended_Pictographic` and fell
through to the catch-all. The fallback now matches keycaps first. The same test also pushed the
invisible ZWJ and VS16 literals in that pattern out into `‍` / `️` escapes — they were
unreadable in source.

`tests/emoji-picker.test.js` runs every case twice, once with `Intl.Segmenter` and once with it
stubbed away, so the fallback is held to the same standard as the real thing: 30 checks. Plus a
browser pass confirming a family, a flag, a skin tone, a keycap and a plain 🦄 all survive being
typed, saved and read back, that the shortcuts still work, and that trips got the same field.

### Chapter 43 — Teaching the app, and a file that ate itself (2026-09-09)
Two things: an ideas file, and onboarding. Plus a scare worth recording.

**`IDEAS.md`.** The diary says what shipped; this is the other half — what might. Flagship
candidates (payday forecast, sinking funds, merchant price watch) each noting *what already
exists in the code* so the cost is honest rather than guessed, the smaller wins, every gap left
open across recent work, and the rejected paths with their reasons. Receipt photos are the
interesting rejection: trivial to build, but they'd turn the backup from a file you can read and
diff into megabytes of base64 nobody will ever inspect. The backup being legible *is* the
durability story.

**Onboarding, measured first.** A fresh install seeds 11 categories, 2 accounts and 11 rules —
and **zero transactions, no budget**. So Home reads `0,00 €` three times under a donut emoji,
and nothing hints that importing, swiping, trips or private mode exist. There was no onboarding
code anywhere in `app.js`. Three pieces, all approved with mockups first:

- **A "Getting started" checklist on Home.** Four steps: first expense, budget, import, backup.
  It **derives its ticks from the data**, never from a stored "step 2 complete" flag — so it
  cannot disagree with reality, and it can't get stuck if someone does things out of order or
  imports before it ever renders. It retires itself when the last step is done, and ✕ hides it
  for good. Only `everImported` needed a flag, since "did an import happen" isn't visible in the
  data; it's set at both import paths.
- **"How it works" in Settings, first section.** Eight topics — the daily allowance, spending
  that shouldn't count, gestures, trips, importing, private mode, your data, quick-add. The
  reference a first-run flow can't be: still there in six months when someone wonders what a
  trip budget actually does.
- **The swipe hint, once.** Swipe is the app's main shortcut and completely invisible. The first
  time anyone sees a transaction list, the top row slides open to reveal Edit and closes again,
  with a one-line caption. It has to add `.swiping` while it runs, because Chapter 41 hid those
  layers at rest.

**The scare.** Partway through, `js/app.js` in the working tree lost **525 lines** — including
`openBudgetSkipSheet`, `emojiPicker` and `budgetOutliers`, all committed chapters. The editor
had the file open and saved a stale buffer over it. It was caught because the scope check
suddenly reported *21* functions "not found", which is not a plausible code error — the shape of
the failure was the clue. `git show HEAD:js/app.js` was intact, so recovery was a checkout plus
re-applying the six edits. Nothing was lost.

Worth keeping: the committed state is the source of truth, "not found" en masse means the file
is wrong rather than the code, and a test suite that runs in a second is what makes that
distinction cheap enough to notice at all.

### Chapter 44 — The checklist that would never leave (2026-09-09)
Asked, one day after Chapter 43 shipped: *what if someone has no bank CSV, or doesn't want a
monthly budget — does the tutorial stay forever?* Reproduced rather than reasoned about, and the
answer was yes. A simulated user with **200 transactions, backed up, a year into the app**, who
simply never wanted a budget and never had a file to import, still saw:

```
2 of 4 left · everything here stays on your phone
  ○ Set a monthly budget
  ○ Import your bank history
```

`setupCard()` only retired when *all four* steps were done, so it nagged indefinitely about two
features the person had deliberately declined. The ✕ was the only exit, and being all-or-nothing
it also threw away the steps that still mattered — someone who hadn't backed up but didn't want
a budget had to choose between a permanent nag and losing the backup reminder.

The mistake was treating four items as equally mandatory. Two are things everyone must do —
**add a transaction**, **save a backup** — and two are optional *features*, not setup steps.

- Steps are now marked `essential`, and **only essentials keep the card open**. Once you can use
  the app and your data is safe, the card's job is finished; budget and import ride along as
  suggestions but never hold it there, and they keep living in "How it works".
- Optional steps gained **Skip** — "not for me" is a real answer, stored in
  `meta.tutorial.skipped`, and the step then stops appearing. Essentials deliberately have no
  Skip: losing everything because backups looked optional is not a mistake worth enabling.
- The footer counts **essential** steps ("One more essential step"), not everything outstanding,
  so it never overstates what's actually being asked.

Fifteen browser assertions over the whole matrix: fresh install, transactions-but-no-backup,
backup-but-no-transactions, the exact reported case, skipping one, skipping both, and outright
dismissal.

The lesson is about defaults, not code: an onboarding checklist quietly assumes every item is
something the user *should* do. Two of these were things they *could* do — and a checklist that
can't take no for an answer stops being help and becomes nagging.

### Chapter 45 — One trip, three totals (2026-09-19)
Reported from real use, at the end of a trip: the trip sheet showed **three different
numbers** — the headline, the budget meter, and the "where it went" chart — with no
explanation of why any of them disagreed.

Reproduced exactly, on a ten-day trip with a 1.000 € budget, 600 € of ordinary spending, a
12,99 € Netflix charge during the dates, and a 300 € car repair marked *don't count in the
budget*:

```
headline  (tripTotals)        912,99 €
donut     (tripCharts)        900,00 €
budget    (tripBudgetStatus)  600,00 €
```

Three functions, three different filters:

| number | excluded confirmed subscriptions? | excluded budget-skipped? |
|---|---|---|
| headline — `tripTotals` | **no** | **no** |
| charts — `tripCharts` | yes | **no** |
| meter — `tripBudgetStatus` | yes | yes |

**Half of this was self-inflicted.** Before Chapter 40 the charts and the meter used an
identical filter, and `tripCharts` carried the comment *"Same expense set as the budget meter
above, so the numbers agree."* Chapter 40 added `!budgetSkipReason(t)` to `tripBudgetStatus`
only — the invariant broke, a third number appeared, and the comment went on asserting
something that was no longer true. A comment claiming an invariant is worth nothing unless a
test holds it.

The fix settles what each number *means* rather than patching them into agreement:
- **`tripTotals` now excludes confirmed subscriptions.** A subscription billed while you are
  away is normal life, not travel — which is what the charts and the meter had always said.
  The headline was the outlier. Headline and charts now always agree: one figure for *what the
  trip cost*.
- **The budget meter stays narrower on purpose.** Money held back from the budget is still
  money spent, so it belongs in the trip's total, but it must not draw down the trip's pot.
  `tripBudgetStatus` now returns `excluded`, and the meter says *"300,00 € not counted in the
  budget"* — the same honesty the monthly card already practises.

So: two numbers, each with a stated reason, instead of three that silently differ.

`tests/trip-totals.test.js` — 17 checks pinning the invariant that the headline and the chart
filter add up to the same money, across a plain trip, a mid-trip subscription, a
budget-excluded expense, both together, and a trip containing income and transfers. It reads
`tripCharts`' filter **out of the source** rather than duplicating it, so the two can't drift
apart again without the test noticing. Run against the previous commit it fails seven ways,
which is the only real evidence that a regression test guards anything.

### Chapter 46 — One number, and the user was right (2026-09-19)
Follow-up to Chapter 45, same day. I had settled on *two* numbers with a stated reason: the
headline counted money held back from the budget (it is still money spent), the budget meter
did not, and the meter explained the gap. The user pushed back: *if a user chose to exclude an
expense from the daily budget, why is that expense shown in the trip's expenses?*

They're right, and the argument is better than mine. **A trip is a date range**, so it sweeps
up whatever happened to be charged while you were away — a car repair at home, an annual
insurance bill. `excludeFromBudget` is currently the only way a user can say *"this isn't my
normal spending"*, so reading it as *"not travel either"* matches what they meant. And my
version was internally inconsistent: confirmed subscriptions were already excluded from
**every** trip figure, and this is the same kind of flag treated differently.

So `tripTotals`, `tripCharts` and `tripBudgetStatus` now share one filter, and a trip shows
exactly one total. The meter's "not counted in the budget" line is gone — nothing differs any
more, so there is nothing to explain there.

What stayed is the principle from Chapter 40: **excluded is not hidden.** The note under the
charts now covers both reasons and names both amounts — *"Not counted as travel: 12,99 € of
confirmed subscriptions and 300,00 € you kept out of the budget"* — so the trip total being
narrower than "everything charged that week" is visible, not silent.

Two suites needed the new dependency: `trip-charts` had to stub `budgetSkipReason` (its subject
is drawing, not the rule) and its assertion pinned the old wording of that note. Worth noting
which kind of failure each was — one was a real missing dependency, the other was a test
asserting a sentence rather than a behaviour. The second kind is the one to write more
carefully.

### Chapter 47 — The flight you bought in July (2026-09-19)
A trip has always been *a date range*, which is why it both missed the flight bought five weeks
early and swept in the car repair that happened at home while you were away. The user proposed
the fix themselves: an **Add** button in the trip recap that searches earlier transactions,
attaches several at once, counts them toward what the trip cost — and leaves the money exactly
where it was spent. *"If I buy a ticket in August, the money spent is in August."* That is more
honest than moving money between months, which is what most budgeting apps do.

Shipped as `tripId` on the transaction (not a list of ids on the trip: deleting a transaction
then cleans up by itself, one trip per transaction is enforced, and it generalises later to
"this is *not* a trip expense"). Three questions went to the user with mockups; all three
recommendations approved — any pre-paid cost rather than only tickets, the headline showing the
full cost with a breakdown, and the trips list agreeing with it.

Rules, each chosen for a reason:
- **Only out-of-range tags become "booked ahead".** Inside the dates the date rule already
  counts them; honouring the tag as well would count them twice.
- **Per day stays the days you were there.** 394,60 € of flights would otherwise add 39 €/day
  to a ten-day trip that actually ran at 60 €/day.
- **The charts ignore them.** A flight bought in July has no day inside the trip to be drawn on,
  and folding it into the donut would stop the charts adding up to the days you were there —
  the exact confusion Chapters 45 and 46 had just finished removing.
- **Nothing about the month changes.** No `countsInBudget` or `countsInStats` edit: the hotel
  keeps its August date, its August budget and its August stats. The tag is for trip reporting
  only.
- **Booked-ahead costs always display in euro.** On a lira trip, `fmtTripMoney` would divide a
  €120 flight by the trip rate and render "4.562 TRY", which is nonsense — it was paid in euro
  at home. So when a foreign-currency trip has booked-ahead costs the headline switches to euro
  as well, since local currency and euro cannot be added; without any, nothing changes.
- **`tripId` went into the backup merge field list** immediately. That path rebuilds each
  transaction field by field, and it has now silently dropped data twice — `origAmount` and
  `toAccountId` in Chapter 40. A new field on a transaction is not done until it is in that list.

`tests/trip-totals.test.js` grows to 27 checks: the flight found despite its date, the total
rising while on-trip spending, the budget meter, the charts and per-day all stay put, a tagged
expense inside the dates not double counted, another trip's flight ignored, an untagged earlier
expense staying out, and a draft trip with no id. A 17-assertion browser pass covers the attach
sheet, the ordering by nearness to the trip, the running selection total, the split headline,
the list and grand total agreeing, and removal.

### Chapter 48 — The bus home, and a Save button nobody could reach (2026-09-19)
Two reports from using Chapter 47 for real.

**The Save button was at the bottom of everything.** Tick one row near the top of a
sixty-row list and the action is a long scroll away. Now a bar sticks to the bottom of the
sheet and appears only once there is something to save — *including un-ticking everything*,
which is a change worth keeping too, so the condition is "differs from what's stored" rather
than "at least one selected". `.sheet-body` is already the scroll container, so
`position: sticky; bottom: 0` was all it took.

**A ticket bought during the trip couldn't be attached.** The filter only offered expenses
*outside* the dates, because those are the ones that change the arithmetic. But a flight home
booked on day 8 is travel exactly as much as the outbound one — it just happens to be counted
already. The concept was too narrow, so it grew: the card is now **Travel & bookings**, and
in-trip expenses can be tagged as well.

The arithmetic stays honest by separating two ideas that had been one:
- `tripTagged()` — everything attached to the trip, which is what the list shows.
- `tripBookedAhead()` — only the out-of-range ones, which is what gets *added* to the total.

So the bus home appears in the travel list, keeps drawing on the trip budget (it was spent
during the trip, out of that month), and is not added a second time. Each row says which it is
— *"8 set · during the trip"* versus *"28 lug · booked ahead"* — and the card's footer does the
arithmetic out loud: *"214,60 € was paid before the trip and is added to its total, outside the
trip budget. 35,00 € was spent during the trip and already counts in both."*

**Ordering turned out to matter more than it looked.** Sorting purely by nearness to the trip
put every restaurant meal of those ten days above the bookings — you open a screen called
Travel & bookings and the first row is RISTORANTE 10. Now: what's already attached, then
bookings around the trip, then the days themselves. The first row is the flight again.

Also removed a duplicated figure — the running total was printed both above the list and in the
new bar; the bar just says "Unsaved changes" and lets the number live in one place.

### Chapter 49 — Three bugs in one screenshot (2026-09-19)
A photo of the real app on the real phone, which found what synthetic data could not.

**The save bar had rows scrolling underneath it.** `position: sticky; bottom: 0` keeps an
element pinned while the *rest of the list carries on behind it* — which is exactly what a
sticky footer does, and exactly what looks broken: a bar floating mid-list with two more
transactions visible below. The fix was to stop faking a footer. `openSheet` now builds a real
`.sheet-foot` as a **sibling of the scrolling body**, and `api.setFooter(node)` fills it. The
sheet is already a flex column, so the footer simply takes the bottom and nothing can pass it.

**A ticket bought during the trip never appeared in the picker.** Chapter 48 ranked rows —
attached, then around the trip, then during it — which reads fine until the history is real.
With months of transactions, the whole "around the trip" group outranks the during-the-trip
one, and the visible slice of 60 was exhausted long before a single trip day appeared. Ranking
plus a global cap silently starves the last group. Now the list is **grouped with a limit
each** (30, with "…and N more — search to find them"), so no group can crowd out another, and
searching looks through everything rather than the slice.

**And the real find: a ticket excluded from the daily budget could not be counted at all.** The
user bought a flight during the trip and marked it as not counting toward the daily allowance —
sensible, a ticket shouldn't eat your spending money. But Chapter 46 had made `budgetSkipReason`
mean "not travel", so the trip total dropped it; and Chapter 47 only *added* out-of-range costs,
so tagging it added nothing. It appeared in the travel list contributing to nothing.

The fix replaced "is it outside the dates?" with the question actually being asked:

```
countsAsTripSpending(trip, t)  — does the date rule already count this?
tripBookedAhead(trip)          — tagged costs it doesn't, which must be added
```

One rule now covers three cases that were heading toward three special cases: bought before
leaving, bought during but held back from the budget, or a confirmed subscription. The bus home
left in the budget still isn't added, because it *is* already counted. Rows say which they are —
*"during the trip · outside its budget"* — so the arithmetic stays legible.

The lesson is about test data. Every earlier suite used a tidy ten-day trip with a handful of
expenses, and all three of these needed *volume* and a real flag combination to show up. A
screenshot from the phone is worth a lot of synthetic fixtures.

### Chapter 50 — Wallet notifications, one account per card (2026-10-03)
An iOS automation already appends every Apple Wallet payment notification to a text file —
card name as the title, `Merchant. City, Region` as the subtitle, the amount as the body, then
the date. The question was whether the app could pick those up on its own. It can't: a web app
can't read a file it wasn't handed, and nothing runs while it's closed. What it *can* do is make
the hand-off cheap and safe to repeat.

- **Settings → Import transactions → Import Wallet notifications.** Pick the file, done. No
  a-Shell, no converter — `js/wallet.js` parses it in the app.
- **The file is never cleared.** Each payment gets a stable `externalId` (date, minute, amount,
  card, merchant, plus an occurrence count for a genuine same-minute repeat), so the whole log is
  re-read every time and goes through the same upsert as statement files: old rows are "already
  up to date", only new ones are added, and a payment you'd already typed in by hand is merged.
- **Each card is its own account.** The notification title picks the account: the one it was
  matched to before, else an account with the same name (any case), else a new one named after
  the card — paying with N26 for the first time creates "N26". The match is remembered per card,
  so renaming the account later doesn't spawn a twin.
- The merchant is split from the place at the last `". "` before a `City, Region` tail, so the
  note reads "The Book Pub" and rules match on the name. Foreign-currency charges are skipped
  and counted (there's no euro amount to record yet); refunds (`+` / "rimborso") are income.

**And a bug the browser run found.** Driving the real import in headless Chrome crashed on the
first merge: inside `applyBankSync` the adopted row was called `merged` — the same name as the
counter — so `merged++` threw "Assignment to constant variable". Every import that merged with a
hand-entered transaction had been failing since Chapter 26's foreign-currency work. Renamed; the
statement import gets the fix too.

Not done yet: a statement import and a Wallet import of the *same* payment don't recognise each
other (they carry different ids, and adoption only considers hand-entered rows), so using both
for one card would double it.


**Follow-up — a sync button on Home.** The import worked on the phone, and Settings is three taps
deep for something done daily, so Home's header got a ↻ button beside Arrange, Search and the
privacy eye. It runs the same import (file picker → summary sheet). Checked at 360 px with a
six-digit balance: the total wraps to two lines, nothing overflows.

### Chapter 51 — Only payments from the Wallet log (2026-10-07)
The automation fires on *every* Wallet notification, not just payments. The first stray one was
a loyalty pass: title `tappa-mi`, body `2/10 stamps earned`. The importer took the first number
it found and read no currency mark as euro, so the stamp card became a €2 expense on a brand-new
"name" account.

The question was where to filter: in the iOS automation or in the app. The app won. The log is
the raw record, so if a filter is wrong, fixing the parser and re-importing recovers everything.
A filter in Shortcuts loses data silently, and simple rules there ("title is buddy", "body
contains €") either break on a new card or drop foreign charges.

The rule: **a body is a payment only if it is an amount with exactly one currency mark, and
nothing else** (an optional sign and an optional "Rimborso:" in front). `5,00 €`, `+12,50 €`,
`$8.99` and `8,99 USD` pass. `2/10 stamps earned`, `12`, and a promo like `Hai risparmiato 2,00 €
sul tuo ordine` don't. The number shapes it accepts are only the ones `parseAmount` reads
correctly, so `12.5 €` is turned away instead of being misread as €125. The check runs before
the account lookup, so a pass can never create an account. Skipped blocks are counted in the
import summary ("1 notification that wasn't a payment skipped"). If Apple ever changes the
payment format, that number is how we'll notice.

### Chapter 52 — The bank app's notifications, and edits that stick (2026-10-12)
Some payments never reach Wallet. Online and PayPal charges only show up in the buddybank app, so
the automation now logs that app's notifications too. The first one in the log was a €49 PayPal
payment, written **three times**: the 3-D Secure request `Autorizza pagamento e-commerce di
49,00EUR…` twice (once with the title "Pagamento e-commerce", once with no title), then the
confirmation `buddy UniCredit conferma op.Internet 49,00 EUR carta *0000 c/o PAYPAL *… 11/10/26
22:43`. The "only an amount" filter from Chapter 51 rejected all three, so the payment was lost.

- **Only the confirmation counts.** An approval request can still be declined, so it's skipped
  like a stamp card. The confirmation is read for its amount, merchant (`c/o …`) and its **own
  timestamp**, which is when the card was actually charged. The name in front of "UniCredit"
  ("buddy") picks the account, the same one as the card's Wallet notifications. A confirmation
  logged twice is one payment.
- **Wallet + bank = one transaction.** When both notified, they're paired if the card and amount
  match and Wallet's time falls between 15 minutes before and two days after the bank's. Closest
  pairs go first, so two equal coffees on two mornings each pair with their own day. The row keeps
  Wallet's clean merchant and place and the bank's date, and it carries **both ids**
  (`externalId` + `altIds`). The import finds it by either one, so it doesn't matter which
  notification was logged first or whether the file was imported in between. This also fixes the
  "Not done yet" from Chapter 50 for the notification log.
- **Your edits stick.** An offline payment notifies late, sometimes the next day, so the import
  put it on the wrong date. Fixing that by hand used to be undone by the next import, because
  imported date/amount/type always won. Now, saving an imported transaction with a changed
  date, amount or type marks it `userEdited`, and later imports leave those fields alone.
  Unedited rows are still corrected: when a bank confirmation turns up for a late Wallet row,
  the row moves to the real date.

`applyBankSync` is now tested directly (fake DB, real function): re-importing after an edit,
bank-before-Wallet and Wallet-before-bank, and the real log imported twice (the €49 shows up once).

### Chapter 53 — Defaults for anyone, and a restore that stays restored (2026-10-12)
Two questions — "what does a new user see on day one?" and "is everything in my backup?" —
turned up three problems.

- **A restore brought deleted things back.** The personal starter rules (Chapter 9) and the
  `ANTHROPIC` example were added by *one-time* blocks in `DB.init()`, each guarded by a meta flag
  (`starterRulesSeeded`, `regexRulesSeeded`). The backup doesn't carry those flags and a restore
  wipes meta, so on the next launch both blocks ran again: any default category you had deleted
  or renamed (University food, Software, Dining…) and every starter rule you had removed came
  back. Both blocks are gone; defaults now live only in `seed()`, which runs on an empty
  database and nowhere else.
- **Day one was someone else's phone.** A fresh install got "University food" and ~30 rules for
  one person's Florence canteens, bars, and health providers. The seed is now the 9 standard
  categories and ~40 generic rules (ESSELUNGA, CONAD, DELIVEROO, TRENITALIA, VODAFONE, NETFLIX…).
  Rules are read back in random-id order, so the old "earlier rules win" comment was never true
  after a reload; the new set is built so **no two rules match the same text**. Short words are
  word-bounded regexes, because plain substrings misfire: `BAR` caught BARCLAYS, `ALDI`
  GARIBALDI, `ENEL` PENELOPE, `ATM ` cash withdrawals, and `FLIX` (meant for FlixBus) NETFLIX.
- **Export file naming** (dated vs fixed) was a hand-made setting the backup silently dropped.
  It's in the backup and in merge now.

**Existing installs are untouched.** The removed blocks only ever *added* data and have already
run everywhere they were going to; nothing deletes or rewrites stored rules or categories.
`tests/seed.test.js` runs the real `db.js` on a fake IndexedDB that survives between launches:
fresh install, a months-old install (byte-identical after launch), and restore → relaunch
(nothing comes back). Run against the previous commit, it fails on exactly those points.

### Chapter 54 — One file became thirty (2026-11-17)
Goal: make the code easier to find and edit, **without changing a single behaviour**.
`js/app.js` had grown to ~7,070 lines inside one closure, so every change meant scrolling
through Home, Stats, trips, backups and the CSV wizard at once.

Shipped:
- `js/app.js` is now `js/app/`, 30 files cut along the section banners the code already had:
  `core/` (state, navigation, sheets, icons, blocks), the money model (`budget`, `trips`,
  `categories`, `merchants`, `subscriptions`), `privacy`, `onboarding`, `views/` (one file per
  screen), `data/` (backup, autosave, encryption, reminders, statement import, review, CSV
  wizard) and `boot.js`. A few helpers that had drifted into the wrong section moved next to
  their callers: trip accounting into `trips.js`, category sheets and pickers into
  `categories.js`, `repairData` into `data/backup.js`, and `refreshToday` into `core/state.js`.
- **Plain scripts, not ES modules.** Top-level declarations in classic scripts share one global
  scope, so the code needed no rewriting: same lines, two spaces less indent. Modules would have
  meant hundreds of hand-written imports, plus setters for shared mutable state (`now`,
  `fileHandle`, …), which is a lot of risk for a refactor that promised no change. The cost:
  load order matters for anything that runs at load time. So nothing does except declarations,
  and work starts in `boot()` on `DOMContentLoaded`.
- The cut was done by a script, not by hand. It refused to run unless every cut fell between
  top-level statements, and it checked that every one of the 6,632 code lines came out exactly
  once.
- Tests: `tests/app-source.js` reads the script list from `index.html`, so the suite extracts
  functions from the same text the browser runs. New `load-order.test.js` loads all scripts
  into one context in page order. It fails on a name declared twice, on a file that uses
  another's code at load time, and on a script missing from `sw.js`. Each of those was
  mutation-tested.
- Cache `v56`, because every script path changed.

How we know nothing changed: the old commit and the new tree ran side by side in headless
Chromium on the same demo data. The walk-through covered 22 steps: every tab and Stats
sub-view, the trip, category, search, arrange, account, add and edit sheets, private mode, all
Settings sections open, and an edit saved to the database. The rendered DOM and the stored data
were identical at every step. The only difference was the version label (`v55` → `v56`), and
neither version logged an error.

One lesson from the comparison. On a first visit the service worker installs, claims the page
and the app reloads itself (Chapter 39's update logic). With more files to precache, that
reload landed later, so a scripted restore raced it and the backup reminder snoozed itself on a
page that was being replaced. The app was fine; the harness now waits for the worker to take
control before seeding.

### Chapter 55 — Lowering the keyboard lost the form (2026-11-17)
Two things from using the app on the phone.

- **Pushing the keyboard away threw the sheet away.** Fill in a new transaction, type the
  description last, lower the keyboard to reach Add, and the whole sheet was gone. An iPhone
  web app has no "hide keyboard" key, so people lower it by swiping down or by tapping above
  the sheet. Both were already gestures for closing the sheet: drag-to-dismiss and a tap on the
  backdrop, which is most of what you can still see while the keyboard is up. Now, **while a text field in the sheet has focus, either gesture only lowers the
  keyboard**. The next one closes as before, and Close always closes. Whether you were typing is
  read on touch-down, before the browser has a chance to move focus. Checkboxes and buttons take
  focus without a keyboard, so they don't count. This lives in the shared sheet code, so every
  sheet gets it.
- **The rule suggested in the review queue is the whole description now**, exactly as written,
  instead of its first word of 4+ letters in capitals. It's still an editable field: shorten it
  when the description carries parts that change every time (dates, card digits), or the rule
  won't match the next one.

`tests/sheets.test.js` runs the real sheet code on a fake DOM: swipe and tap while typing,
after the keyboard is down, never typed, sideways and upward swipes, a focused checkbox, and
the suggested rule. The sheet fix was also checked in headless Chromium with emulated touch on
the real "New transaction" sheet: swipe down while typing keeps the sheet and the amount, and the
second swipe closes it; same for taps above the sheet. Cache `v57`.

### Chapter 56 — Reading files as bytes, and a plan for the spreadsheet year (2026-12-05)
A Google Sheets "Budget annuale" template, filled with fake data, set the agenda for the next
few releases. It has things the app lacks: groups of categories, a categories × months grid
with totals and averages, income broken down by source, and the end-of-month balance across
the year. It also counts refunds as income, which the app did too. The comparison and every
decision are in `docs/design/annual-overview.md`:

- **Linked refunds:** a refund points at the expense it refunds, stops being income and reduces
  that expense's category, in the expense's month. The expense keeps its original amount and
  shows "refunded …" underneath.
- **Category groups**, strictly opt-in: with none defined, nothing looks different.
- **A year table in Trends:** calendar year, income, expenses, net and end balance, then the
  grids, with an export in the same shape the import reads.
- **Importing a yearly sheet** from Excel or CSV: one category per line, file groups become app
  groups, and an explicit choice between a *monthly recap* (kept out of every view that works
  by day) and *one payment per cell* on a chosen day.

The first step is shared by both imports, and fixes a bug that was already there.
**`pickFile()` used `readAsText()`, which always assumes UTF-8.** A CSV saved by Excel on
Windows is Windows-1252, so `CAFFÈ` arrived as `CAFF�` and `€` vanished. Files are now read as
bytes and decoded by `decodeFileBytes()`: a byte-order mark decides when there is one (UTF-8,
UTF-16 LE/BE); otherwise strict UTF-8, falling back to Windows-1252 when the bytes aren't valid
UTF-8. That fallback can't misfire on a real UTF-8 file, because accented 1252 text is never
valid UTF-8. The raw bytes are handed on too, for the `.xlsx` reader to come.

`tests/encoding.test.js` covers UTF-8, Windows-1252 with È, Ù and €, both BOMs, ASCII and an
empty file. Cache `v58`.

### Chapter 57 — A refund comes off what it refunds (2026-12-05)
Until now a refund was just income. Return a 12,99 € purchase for 8 € and the app saw 8 € more
income and 12,99 € of Shopping, so the category, the budget and the savings rate were all a
little wrong. Now an income can be **linked to the expense it refunds**.

- **The rule:** a linked refund isn't income any more; it is negative spending on its expense,
  in that expense's category, month and trip. Net doesn't move, because income and spending both
  drop by the same amount. The savings rate stops being inflated. A refund arriving in March for a
  February purchase reduces February, so March's allowance isn't paid for by February's money.
- **The refund stays its own row** (`refundOf: <expense id>`). Balances need it dated when the
  money came back, and a bank re-import would bring a deleted row back anyway.
- **How it counts:** `ledger()` in the new `js/app/refunds.js` is the list "as spending sees
  it": linked refunds dropped, refunded expenses replaced by copies at their net amount
  (carrying `gross` and `refunded`), fully refunded ones gone. A refund bigger than what's left
  keeps the excess as income, so no money disappears. Budgets, trips, Home, Stats, Trends,
  Calendar and Places read it; balances, Activity, search, subscriptions and every write keep
  the stored rows. **With nothing linked it returns `DB.state.transactions` itself.** That is why
  all fifteen existing suites pass untouched, apart from being handed the real `ledger()`.
- **Copies never get written back.** `rawTx()` maps one to its stored row. `openTxSheet`,
  `txRow` and the "leave it out of the budget" prompt go through it, so editing a partly
  refunded expense from a Stats list edits the real thing, not its net copy.
- **Linking:** in the add sheet, Income shows *↩ It's a refund of an expense ›*. The picker puts
  the same place first, then anything big enough, then the most recent, and hides expenses
  already fully refunded. The refund takes the expense's category, so the category chips go
  away. From the other side, an expense's sheet lists its refunds and offers *Record a refund*,
  prefilled with what's left. Refunding more than is left is refused.
- **Rows:** the expense keeps its original amount, with *↩ Refunded 8,00 € · 5 dic · net
  4,99 €* underneath (or *Fully refunded*, amount struck through). The refund row is muted and
  says *↩ Refund of AMAZON · 2 dic*. That line wraps rather than truncates, because the net
  amount is at its end.
- **Deleting the expense unlinks without a write:** a link only counts while its target exists
  and is an expense. Undo links it again.
- **A trap in merge:** `mergeBackup()` gives every transaction a new id, which would have cut
  every link. It now keeps a backup-id → device-id map, including rows skipped as duplicates, and
  remaps `refundOf` in a second pass. A refund whose expense isn't found arrives as plain income.
  Bank upserts already spread the existing row, so they keep the link.

`tests/refunds.test.js` covers partial, multiple, full and excess refunds, broken links, the
foreign-currency amount, the expense's month in the budget, the daily allowance, a trip, the row
lines, and merge (new ids, refund listed before its expense, duplicate expense). The whole flow
was also driven in headless Chrome on the real app. That covers the picker ranking, the hidden
category, saving the link, Home income, the Activity rows, *Record a refund* prefilled with
4,99, the refusal of 6 €, the full refund, and unlinking by delete, with no page errors. Cache
`v59`.

### Chapter 58 — Categories in groups, if you want them (2026-12-05)
The spreadsheet files ~100 lines under 15 headings: *Casa › Condominio*, *Trasporti ›
Autostrada*. The app had one flat list. Groups bring that second level, but **only for whoever
makes one**: the decision was that nothing may change for anyone else.

- **The model is two small things:** `meta.categoryGroups` (an ordered list of `{ id, name,
  icon, color }`) and an optional `groupId` on a category. A meta key rather than a new store, so
  there's no IndexedDB version bump. Transactions still point at a category, limits stay per
  category, and the quick chips in the add sheet are untouched.
- **`hasGroups()` is the gate:** true only when a group exists *and* holds a category (one
  that still exists). Every view that offers a group level checks it first.
- **Where groups show:** Settings → Categories gets a *Groups…* button. Once groups are in use,
  the grid is sectioned by group, with "Not grouped" last. A group's sheet edits its name, icon,
  colour and members in one place, because that's where you think "Casa is these five". Ticking a
  category that sits in another group moves it. The category sheet shows group chips once a
  group exists. The full picker shows each category's group and finds categories by group name
  ("casa" lists everything in Casa). In Stats → Overview, spending by category gets a
  **Categories / Groups** toggle. It defaults to Categories. A group row expands into its
  categories, and ungrouped categories stay as themselves, so both views add up to the same
  total.
- **Deleting a group** keeps its categories, just ungrouped.
- **Backups:** `categoryGroups` joins the payload whitelist (restore already writes back every
  meta key). Merge matches groups by name. A category new to this device joins its group, and so
  does an existing one that has no group here. One already grouped here keeps its grouping, the
  usual "this device wins" rule.
- Budgets per group were deliberately left for later.

`tests/groups.test.js` covers the opt-in gate (no groups, empty groups, a stale `groupId`),
section order, the backup payload, and three merge cases. In headless Chrome on the real app:
no toggle before any group; a group made through the sheets with two members; Settings sections;
picker search by group; the category sheet's chips; Stats default, group totals and expanding;
deleting the group, after which Stats is back to plain categories. No page errors. Cache `v60`.

### Chapter 59 — The year, as a table (2026-12-05)
The spreadsheet's *Riepilogo* sheet, filled in automatically: **Stats → Trends → The year**, a
new block (last by default, movable and hideable like the others), in `views/stats-year.js`.

- **A calendar year with its own ‹ 2026 › stepper**, starting at the year Stats points at.
  The 6/12/24-month window doesn't apply. A rolling year would make "Total" mean something
  different from what a spreadsheet means by it. If the window above has no spending,
  Trends still shows this block, so the stepper can reach a year that does.
- **Summary:** Income, Expenses, Net and the end-of-month **balance**, the real money in all
  accounts, counted exactly as `accountBalance()` counts. A line chart of the balance sits
  above, drawn with a new `fit` option on `Charts.line`: zero is far from a 12.000 € balance,
  and forcing it in flattened the line into the top edge. Months not started yet are blank.
- **Expenses and Income grids:** one row per category, or per group with groups in use
  (tap to expand). Each row has Total and Ø/month first, then the twelve months. The name
  column stays pinned while the months scroll, and amounts are in whole euros so fifteen
  columns fit a phone. A light tint per cell, scaled to its row's maximum, shows which month
  spiked. Tapping a cell opens that category for that month; tapping a name opens the year.
- **It has to reconcile.** Categories read `ledger()`, so refunds are netted where they belong.
  "Expenses" is *everything* spent: when trips are kept out of Stats, their spending is a
  **✈︎ Trips** row instead of vanishing. Without it, income − expenses wouldn't match the
  change in the balance. A test checks exactly that, with a trip and a refund in the year.
- **Ø/month is the total ÷ months elapsed** (12 for a past year), not the spreadsheet's
  average over months with data, which turns one 600 € insurance bill into "600 €/month".
- **Export CSV** writes the year in the yearly-sheet shape the coming importer will read. Each
  section (Expenses, Income) starts with a header row whose months carry the year (`gen 2026`),
  then each group's total row followed by its categories. In the file, trip spending goes back
  to its own categories: a file records what was spent, not how Stats files it.
- Columns have fixed widths, so Summary, Expenses and Income line up. Private mode blurs the
  summary at the "balances" level and every cell at "all amounts".

`tests/year.test.js` covers months and totals, transfers, balance (current month to today,
future blank, past and future years), the trips row, a refund across months, the group rollup
and the export. In headless Chrome on the demo dataset it covers rendering, the
net-equals-balance-change check, a cell opening its month, the stepper, groups expanding, the
export and private mode. That run caught a real bug: an expanded group produced nested arrays of
rows, which broke the render. Cache `v61`.

### Chapter 60 — A yearly sheet comes in (2026-12-07)
Phase 4 of `docs/design/annual-overview.md`: the spreadsheet's *Uscite* and *Entrate* sheets,
saved as CSV, become transactions. So does a year exported from the year table, which makes
"export, import, compare" a real check. New file `js/app/data/grid-import.js`; detection is
`Detect.detectGrid` in `js/detect.js`.

- **Finding the grid.** A row with January → December in twelve cells in a row: names in
  it/en/es/fr/de, full or short, with or without a year, `01/2025`, ISO, or the raw date
  serials a spreadsheet stores (the template's headers are dates in the year 2000). Lines are
  the busiest text column left of January, groups a sparser one further left that carries down
  until the next group. Total rows (`Totali mensili:`), Totale/Media columns, empty lines and
  zero cells are left out; negative cells are skipped and counted. A file with several header
  rows has several sections, which is how the app's own export carries Expenses and Income
  together. The type comes from the section title or the file name.
- **The year is always confirmed.** Prefilled from the file name (`Budget annuale 2025`), else
  from headers that agree on a plausible year.
- **Summary sheets are refused.** A section of only income / expenses / net / balance lines
  (the *Riepilogo*) repeats the other sheets, so importing it would create fake categories.
- **One category per line**, in a group per file group, matched by name or through a small
  it↔en table (Supermercato → Groceries). A name that repeats across groups gets its group:
  *Altro (Casa)*. An existing category with no group joins the file's; one already grouped stays
  put. Any line, or a whole group, can be sent to a category you have instead, and the line name
  stays as the note. The categories step says what it will create before anything is written.
- **What a cell is, decided once:** a month's total (`monthly: true`, stored on the 1st) or
  one payment on a day you pick, switchable per line.
- **Month totals stay out of anything that works by day or by place:** the calendar (a
  "Monthly totals" line under the grid instead), day bars in Overview (with a note), pace and
  weekday rhythm, outliers, subscription detection, Places, repeat chips, trips and trip
  detection. The daily allowance counts them as spent before today, never "today" or "ahead".
  Activity shows them at the head of their month with a 📅 badge, and the edit sheet shows
  "Monthly total · March 2025" with a switch to give it a real date.
- **No double counting.** Months that already hold transactions of that type are listed and
  skipped unless you tick them. Rows from earlier imports don't count as "already tracked".
- **Re-importing updates.** Each cell has an id (`grid:2025-03:expense:casa/affitto-mutuo`):
  the same file again changes nothing; a changed cell updates its row; an emptied cell removes it
  (only in that year, that type, and the months being imported). An amount or date you edited
  yourself is kept. The category follows the mapping you just confirmed.
- **Fix in the export:** ungrouped categories now come before the groups. A reader carries a
  group down the rows, so after the last group they were being read as part of it.
- Starting balance: a `Saldo iniziale` cell in the file is offered for the account, only if
  nothing in that account predates the year. In the template it lives on another sheet, so it
  really matters once the .xlsx reader (phase 5) reads whole workbooks.

`tests/grid.test.js` covers month headers in every form, detection on a fixture shaped like the
template, the summary refusal, naming and matching, creations, cells to transactions, the
re-import diff, the export→import round trip (cent for cent), the allowance and trip rules, and
the real wizard driven end to end on a fake DOM: open, Next, Import, import again (nothing to
add), and a month already tracked being skipped. On the real template, the detector reads
41.004,62 € of expenses and 34.416,78 € of income, the totals its own *Riepilogo* shows.
Then in the real app (Chromium, the template's two sheets as Google Sheets would download
them): 261 expense and 64 income rows; every month in the year table matches the template's
*Riepilogo*; re-importing finds nothing to change; the calendar keeps day 1 clear with a
"Monthly totals" line; Overview's day bars carry the note; Activity heads each month with its
totals; the edit sheet shows the month. That run found three things, now fixed: a stray "null"
in the summary card (the DOM's own `append()` prints it), the year field stretched across the
sheet, and an `.xlsx` read as text, which failed with "No month columns found". Excel files
are now recognised by their bytes and get a plain message: save each sheet as CSV.

One thing the files themselves do: the template formats amounts as whole euros (`#,##0 €`),
and a CSV download writes what's displayed, so the cents are gone (41.004,62 € comes in as
40.998 €). Changing the cells' format before saving keeps them. The .xlsx reader (phase 5)
would read the stored values instead. Cache `v63`.

### Chapter 61 — Excel, read as Excel (2026-12-07)
Phase 5: `js/xlsx.js`, about 200 lines and no library. The reason it mattered showed up in
Chapter 60: the template formats amounts as whole euros, so its CSV download had lost the
cents. A workbook stores the real numbers.

- **The reader.** An .xlsx is a zip of XML. `XLSX.read()` walks the zip's central directory,
  inflates entries with the browser's own `DecompressionStream('deflate-raw')` (iOS 16.4+), and
  reads the workbook (sheet names in tab order, the 1904 date flag), shared strings (rich text
  joined, phonetic guides dropped, entities decoded), styles (which cells are dates: built-in
  formats plus custom ones like `mmm 'yy`, while `#,##0[$ €]` stays a number) and each sheet.
  A formula's stored result is used as is. XML is read with small regular expressions instead of
  DOMParser, so the same code runs in the Node tests. Out come dense rows of numbers, text and
  `YYYY-MM-DD` dates, plus how many numbers each sheet has and how many are formulas.
- **A whole workbook in one import.** `Detect.detectWorkbookGrid` runs the grid detection on
  every sheet. Uscite and Entrate become two sections of one wizard. Riepilogo is left out as a
  summary (its lines are overview lines, or every number in it is a formula) and Configurazione
  as having no months, and the wizard says so. The starting balance is found on whichever sheet
  has it. `detectGrid` now takes real numbers as they are, with no decimal guessing.
- **A bank's Excel export** goes through "Import CSV or JSON" like a CSV: no grid in the
  workbook, so its first sheet with data opens the ordinary column mapper.
- What can't be read says why: an old `.xls`, a LibreOffice or Numbers file, or an iPhone
  without `DecompressionStream`.

`tests/xlsx.test.js` builds a real workbook byte by byte (deflated and stored entries, shared and
inline strings, date styles, formulas, a namespaced sheet, the 1904 system) and checks the
reader and the workbook detection on it. Writing it caught a bug: rows come out sparse, and
`map()` skips holes, so the width came out NaN and every row was empty.

In the real app with the real template, on top of last chapter's CSV import: "0 to add, 198 to
update, 127 unchanged". The whole-euro rows got their cents back, with no duplicates. With the
starting balance from Configurazione, December's balance in the year table is 14.055,16 €, the
template's own *Saldo finale*, and the year's net is −6.587,84 €, its *Risparmi netti*. A small
bank-style .xlsx opened in the column mapper with its dates and amounts recognised. Cache `v64`.

### Chapter 62 — Home leads with the budget (2026-12-07)
A walk through every screen at iPhone size found the app doing a lot and showing all of it at
once. The plan is in `docs/design/simpler-app.md`, five phases. This is phase 1. The trigger
was the feature that matters most. "Left to spend today" was the third thing on Home, under a
backup banner and a four-step checklist, and a backup popup could cover it at launch. With no
budget, the only way in was a checklist row marked "Optional".

- **One block instead of three.** The hero, the budget card and its explanation all repeated
  the same figure. Now: the big number, today's bar with "12,80 € spent of 24,76 €" and
  "Tomorrow 25,26 €", then a "This month" card. The sentence about why today isn't the base
  (`budgetWhyText`) moved into a sheet behind "Why this amount ›", next to the base, what's
  booked ahead and what's kept out. Tomorrow is plain text: a 55-cent difference was in
  warning red. Over budget reads "Over budget today 3,20 €", in red, without a minus.
- **No budget: Home asks.** "How much can you spend a day?", per day or per month, each
  showing the other as you type. The amount is suggested from your last 3 months with
  spending. "Leave out fixed costs" lists rent, internet and the like, and when ticked adds
  them to what the budget keeps out. "Not now" puts the card away for 30 days and Home shows
  the month's net. The budget sheet is the same form, with "spread per day / one monthly cap"
  only shown for a monthly amount.
- **Per day stays per day.** A budget typed per day is stored as `perDay`.
  `budgetAmountFor(y, m0)` turns it into the month's amount everywhere: the allowance, the
  Calendar, the Trends budget line. `amount` is kept alongside for older copies reading a
  backup.
- **Bug:** a past month in daily mode said "0,00 €/day base", because the base was only
  worked out for the current month.
- **Fixed costs, tightly.** The first rule, within 15 % in 3 of 4 months, called Dining
  fixed on the yearly sheet, where each category is one total a month. Real fixed costs
  repeat almost to the cent, so it is now 2 % or 1 €. That catches Affitto, Casa, Internet,
  Musica, Abbonamenti and the hairdresser, and not Dining (207–236 €).
- **The rest of Home.**
  - The balance is readable at the top right, and tapping it opens Accounts.
  - The four unlabeled icons became one ⋯ menu.
  - The month arrows are gone: Home is always this month, and `focusLatestData` now only
    moves Stats.
  - The checklist lost its budget and backup steps, so it only appears until the first
    transaction, and below the budget.
  - Backup and "to categorise" share one quiet row at the bottom.
  - The launch popup no longer fires on the first day of use.

Tests:
- New `budget-setup.test.js`: recent months, fixed costs (including a yearly sheet's
  dining), the suggestion, the summary.
- `budget-card.test.js` rewritten for the block and the why sentence.
- `budget.test.js` gains per-day months (August 620 €, February 560 €) and the past-month
  base.

Checked in the app at 375 px:
- the block with your 800 € budget (11,96 € left today);
- the why sheet;
- the editor round-tripping 800 a month ↔ 25,81 a day;
- the setup card suggesting 47 € a day with fixed costs out (71 € with them in);
- Start, the ⋯ menu, and Hide amounts blurring the balance and the month figures.

Cache `v65`.

### Chapter 63 — Quick fixes: amounts, colour, empty charts (2026-12-07)
Phase 2 of `docs/design/simpler-app.md`: small changes that touch every screen.

- **Amounts look the same everywhere.**
  - Italian formatting leaves the thousands dot off 4-digit numbers. "2278,69 €" sat next
    to "14.055,16 €", and the year table had "3192" next to "34.417".
  - Every formatter in `js/util.js` now groups always (`useGrouping: 'always'`).
  - Negatives get a real minus sign (U+2212) instead of Intl's hyphen: −6.588 €.
  - `CSV.parseAmount` and `Detect.parseAmountSmart` read that minus back.
- **Red means a warning.** Stats showed spending in red: the Expenses tile, "+362,80 €" vs
  last month, every rising category in Biggest changes and What changed, "ahead of" in Pace.
  Spending is normal, so all of those are plain text now. Green stays for income and for
  spending less. Red stays for a negative net or balance, over budget, and a trip running
  ahead of its budget. Chart series colours are unchanged.
- **No empty charts.** A month made only of monthly totals (a yearly sheet) drew two full
  charts on a 0–10 axis. Now it gets one line: "Only monthly totals in Dicembre 2025, so
  there are no day-by-day charts. The figures above include them." In Trends, an empty
  window above the year table is one line instead of a big empty state.
- **After a yearly import,** Stats points at that year's December, so Trends, Overview and
  Calendar show the imported months instead of an empty current month.
- **Smaller things.**
  - The + button is hidden on Accounts and Settings, where it had nothing to add.
  - Home's bottom notice keeps its button clear of the +.
  - Activity rows stop repeating the name: "Monthly total · Checking", not
    "📅 Monthly total · Affitto/mutuo · Checking" under a title that already says Affitto/mutuo.
  - Biggest changes puts "20,00 € → 366,40 €" under the name, so names no longer get cut
    off ("Arreda…").
  - The swipe tip is a toast, not a caption wedged between the first two rows.
  - Wallet sync is back as its own button on Home, next to ⋯, because it's used every
    day and shouldn't take two taps. The ⋯ menu keeps Search, Hide amounts and Arrange.

New `tests/format.test.js` covers grouping, the minus sign and reading it back. Checked in the
app at 375 px: Stats Overview for December 2025 (tiles, comparison card, the one-line note in
place of the charts), Trends, the year table (`−6.588`, `3.192`), Activity, and Accounts
without the +. Cache `v66`.

### Chapter 64 — One Import button (2026-12-07)
Phase 3 of `docs/design/simpler-app.md`. Settings → Import had five buttons: Import CSV or
JSON, Import a yearly sheet, Import statement file, Import Wallet notifications, and (under
Backup) Import backup. You had to know what kind of file you held before you could pick one.

- **One button, Import a file.** It takes `.csv`, `.json`, `.txt` and `.xlsx`. `importKind()`
  looks at the contents, not the name:
  - an Excel zip (or an old `.xls`, so it can say why it can't be read) → Excel;
  - JSON with `app: 'expense-tracker'` or the encrypted marker → backup restore (merge or
    replace, as before);
  - JSON with `kind: 'bank-sync'` → the statement-file import;
  - other JSON → the column mapper;
  - text with `Titolo:`/`Title:` and `Data:`/`Date:` lines → Wallet notifications;
  - everything else is CSV: a yearly grid goes to the grid wizard, the rest to the mapper.
- **"What can I import?"** opens a sheet with one short paragraph per kind, in place of the
  paragraphs that used to sit above each button.
- **Getting started** uses the same button ("A bank export, Excel or CSV — the app works out
  what it is").
- **Wallet keeps its shortcut.** Home's sync button still imports the notification file in one
  tap; Settings says when it last ran.
- **Gone:** `openCsvWizard`, `openGridImport` and `importBankSync`. The plan said to keep them
  as internal entry points, but nothing called them any more. The backup importer's body
  became `handleBackupText(text)` so the router can call it with a file it has already read.
- Detecting a Wallet log by its header lines, rather than by running the Wallet parser, keeps
  the check cheap and means a CSV with a "Data" column never looks like one.

New `tests/import-route.test.js` runs the real `importKind` on 13 samples: xlsx by header
(also renamed), old xls, plain and encrypted backups, bank-sync, other JSON, broken JSON,
Wallet logs in Italian and English, a bank CSV, a yearly sheet as CSV, and a CSV whose first
line starts with "Data:". In the app at 375 px: the Import section, the help sheet, and a Wallet
log, a backup, a CSV, a JSON array and the real `Budget annuale 2025.xlsx` each reaching the
right flow (handlers stubbed, so no data changed). Cache `v67`.

### Chapter 65 — Settings as grouped lists (2026-12-07)
Phase 4 of `docs/design/simpler-app.md`. Settings was ten separate cards in no clear order,
starting with "How it works" and ending with a "Danger zone" card.

- **Three groups,** each one rounded block with hairlines between the rows, starting at the
  text as on iOS. The group names are plain sentence case:
  - **Money:** Budget, Categories, Trips.
  - **Data:** Import, Backup.
  - **App:** Private mode, Home / Lock Screen quick-add, How it works.
  - **Delete all data** is a red text row on its own at the bottom. It still asks twice.
- Rows still open in place (`settingsSection()` is unchanged apart from dropping the card).
  An open row gets a full-width line under it, so it reads as one block.
- **Category rules moved into Categories.** Categories' subtitle counts them ("68 total ·
  14 groups · 39 rules"). Inside, a "Category rules" row opens the same searchable list as a
  sheet (`openRulesSheet()`). Saving or deleting a rule re-renders Settings, and the open
  sheet redraws with it.
- **Backup is two buttons.** A line says when it was last saved on the phone and when a
  file was last exported. Then **Export backup**, **Restore a backup**, and **More options**,
  which opens a sheet with:
  - the snapshot switch and Restore a snapshot;
  - encrypted export;
  - the dated-file-name switch;
  - backup reminders;
  - file auto-save, only where the browser can do it. On iPhone the paragraph explaining
    why it can't is gone.

  Its switches redraw the sheet in place. `reminderSettingsBody()` takes an `onChange` for
  that. The reminder popup's "Reminder settings" opens this sheet.
- "How it works" pointed at "Monthly budget → Not daily spending"; it now says
  "Budget → What's kept out".

The new functions joined the scope-check list. Checked in the app at 375 px, dark and light:
- the three groups and the red row;
- Backup open, and the options sheet;
- the file-name switch and a reminder interval, each changed and put back;
- Categories open with the rules row, and the rules sheet;
- a test rule added and deleted while the sheet was open, with the list going 39 → 40 → 39.

Cache `v68`.

### Chapter 66 — Calmer Stats and Activity (2026-12-07)
Phase 5, the last one in `docs/design/simpler-app.md`.

**Stats**
- **Sub-tabs first,** then only the control that tab uses:
  - the period bar on Overview, Places and Trips;
  - the 6/12/24 window alone on Trends, where the period bar did nothing;
  - a plain ‹ month › on Calendar. It used to show the period pill on top of its own month
    stepper when the period was a year.
- **All five tabs fit at 375 px** (padding 12 → 9 px), and a narrower screen scrolls the open
  tab into view.
- **The category list matches the donut:** the top 7 and "Other (14)". Tapping Other opens
  the rest as indented rows. November 2025 went from 21 rows to 8. `splitOther()` is the one
  rule for both, so the donut and the list can't disagree.
- **Headings in normal case.** Card headings, sheet sub-headings ("Snapshots on this phone"),
  picker group names and the year table's labels lost their spaced capitals and grey. Activity's
  day headers keep them, since they're for scanning.

**Activity**
- **One block per day** with hairlines between rows, instead of a bordered card per row. An
  open month of 27 totals shows about 12 rows a screen instead of 8.
- **An imported month is one row:** "📅 Dicembre 2025 · 27 monthly totals · 2.278,69 €".
  Tap to open, tap again to close. Twelve imported months used to fill the list with 325
  rows. Now the six real December days come first and the year sits under them as 12 rows.
- `txSections()` builds the sections (one per day, one per imported month, each with its net),
  and `buildList()` draws them. "Show more" counts a folded month as one row.
- **Export CSV moved into Filter,** as "Export all 331 as CSV" or "Export these 15 as CSV",
  updating as the filters change. The title row is just the title now.
- Reset all and Done in the Filter sheet got a gap between them.

New `tests/activity.test.js` checks the sections (two days and two imported months, nets with
income and a transfer, every transaction in exactly one section, the plain list when sorted
by amount) and the Other split (8 stay, 9 fold two, 20 → 7 + 13). Checked in the app at 375
px, dark and light: the tab bar fitting, Overview's 8 rows and the open Other, each tab's
control, Activity's days and folded months, a month opened, "Show more (312 left)" at a limit
of 20, the export label following a category filter, and Home's headings. Cache `v69`.

### Chapter 67 — Plan by month (2026-12-07)
Phase 1 of `docs/design/monthly-plan.md`. Real years aren't flat. Leisure is 150 € most months
and 900 € in August, and December has presents. With one budget for every month, the month
you planned for was the one the app shouted about: August read as 400 € over, and the daily
figure shrank for spending decided months before.

- **A month can have its own budget, category limits and a note.** Only exceptions are
  stored, in `meta.plan.months['YYYY-MM']`. A month you don't touch keeps the default, and a
  month with nothing left to say is deleted (`cleanPlanMonth()`).
- **Everything that shows a budget asks for that month's figure.**
  - `budgetAmountFor(y, m0)` takes a planned month's amount first. It was already the one
    place Home, Trends' pace line and the calendar read the budget from, so those followed
    for free.
  - The new `catLimitFor(catId, y, m0)` does the same for category limits, and
    `catBudgetStatus()` uses it.
  - The allowance maths didn't change: it spreads August's number in August.
  - A planned month works even with no default budget.
- **Budget → Plan by month** (also in Settings → Budget) opens the year:
  - twelve rows with each month's budget;
  - only planned months say why (their category limits, the note, a budgeted trip) and get
    a ●;
  - "Budgeted in 2026" under them;
  - ‹ › to step the year.
- **A month's sheet** has:
  - the budget, empty meaning the default;
  - a note;
  - the category limits that have a default or a plan, with "Add a limit for…" for any
    other;
  - **Same as default** to clear it.
- **Raising a category offers to raise the month,** ticked: "Also raise the month's budget by
  300,00 € (to 1.100,00 €)". Without it the limit says yes and the daily allowance still says
  no. It only appears while you haven't typed a budget yourself. It counts only what you
  changed in this sheet, so opening and saving a month twice doesn't raise it twice.
- **Trips:** a trip with its own budget overlapping the month gets a note in the sheet. Its
  spending already comes out of the trip's pot, so raising the month for it would plan the
  money twice.
- **Home:**
  - the month card takes the note as its name ("Natale" instead of "This month");
  - the "why" sheet adds "Planned for this month (Natale): 1.100,00 € instead of 800,00 €";
  - a planned month drops the default's per-day figure, since its total is its own.
- **Settings' budget line** adds "· 1 month planned" (this month and later ones).
- **Backups carry the plan.** It is in `buildBackupPayload()`. A merge adds months planned
  only in the backup, remapping their category ids, and leaves months planned here alone
  (`mergePlans()`).

Decisions from the design, taken as recommended:
- one budget mode for every month;
- raising a category offers to raise the month, ticked.

Phase 0, the Windows-1252 fix, was already in place (`decodeFileBytes()`).

New `tests/plan.test.js` has 29 checks:
- which budget and which limit a month has, with a monthly and a per-day default;
- August with 1.200 € spent: 400 € over without the plan, 950 € left with it, today's
  figure spread over the 22 days left;
- a planned month with no default;
- category status against the month's limit;
- what gets stored;
- counting planned months;
- the backup merge.

Checked in the app at 375 px. December 2026 was planned with Dining 300 € and the note
"Natale". The raise offer read 300 → 1.100 €. The year sheet marked December, with a total of
9.900 €. Home showed 23,96 € left today on the 1.100 € plan, with "Natale" on the card; the
"why" sheet showed the planned row; the backup payload carried the plan. "Same as default" then
took it all back. New file `js/app/plan.js`. Cache `v70`.

### Chapter 68 — Plan vs actual (2026-12-07)
Phase 2 of `docs/design/monthly-plan.md`: the yearly "am I on track?" answer.

- **Planned income.**
  - The year sheet has a **Usual monthly income** field (`meta.plan.income`).
  - Each month's sheet has **Income this month** for a bonus month or one without pay.
  - Empty uses the usual figure; one equal to the usual isn't stored as an exception.
  - "Same as default" now clears a month's income too.
  - `incomeFor(y, m0)` reads it the way `budgetAmountFor()` reads the budget.
- **`yearPlan(y)`** gives the plan side of a year, month by month:
  - **budget**: the month's budget, planned or default;
  - **trips**: trip budgets. A trip budget is money planned outside the monthly budget, so it
    is planned spending. A trip across two months is split by days: 900 € from 28 July to
    5 August is 400 € in July and 500 € in August (`tripBudgetsByMonth()`);
  - **spend**: budget + trips;
  - **saving**: income − spend;
  - **outside**: actual spending kept out of the budget. It is real money the plan doesn't
    cover, so it shows as its own row instead of quietly making the planned saving look
    better (decision 3 in the design, as recommended).
- **Where it shows: Stats → Trends → The year**, not a new Overview block (decision 4,
  changed). The design was written before the year table existed. The table already is the
  year month by month, with its own year stepper, so the plan joins it as a **Plan** section
  under Summary:
  - a headline, e.g. "Planned to save 3.000,00 € in 2027. By the end of Ottobre:
    2.400,00 € saved, against 2.500,00 € planned." A year that went backwards says "Spent
    1.200,00 € more than came in", never "saved −1.200 €";
  - bars of budget against spent per month;
  - rows **Income**, **Budget** (with **trips** under it), **Spent** (with **kept out** under
    it), **To save** and **Saved**. Short names, because the section heading already says
    "Plan" and the name column cuts at about ten letters;
  - a planned cell opens that month's plan;
  - the section only appears for a year with a plan. A year planned ahead with nothing
    recorded yet still shows it;
  - the foot gets **Plan 2027** / **Edit plan** next to Export CSV;
  - the year sheet's foot reads "Planned spending in 2025: … · planned saving: …".
- **Fixed on the way.** A month's "Also raise the month's budget by 0,00 €" switch showed
  when there was nothing to raise. `.switch-row` sets `display: flex`, which beats the
  `hidden` attribute. The stylesheet now starts with `[hidden] { display: none !important }`,
  so `hidden` always hides. The only other element it changes is Activity's empty
  filter-pill row, which was meant to be hidden all along.

`tests/plan.test.js` grew to 53 checks. New ones cover:
- planned income, the usual and a bonus month;
- which years have a plan;
- trip budgets split across months and across New Year;
- planned spending and saving for a year with a bonus, a big August and a trip;
- one-offs kept out counted on their own;
- no saving without income;
- months that are over;
- the headline for a year in progress, finished, gone backwards and not started.

Checked in the app at 375 px on the 2025 data, with a test plan: 3.000 € a month, 4.500 €
in December, and August at 1.200 € ("Ferie").
- The Plan section showed the bars, the rows and the headline.
- With rent kept out of the budget, the "kept out" row appeared, 8.959 €.
- December's income cell opened December's sheet with 4.500 € in it.
- The year sheet showed the income field and the saving total.

The test plan and setting were removed afterwards. Cache `v71`.

### Chapter 69 — A plan from a file, and last year as a hint (2026-12-08)
Phase 3 of `docs/design/monthly-plan.md`: making a plan quick to set up.

- **Last year's month.** A month's sheet shows, under the budget, what the same month
  cost last year in the budget ("Dicembre 2026 cost 193,80 € in the budget"), with **Use
  it** to fill the field. It counts what the budget counts (`spentInBudget()`, the same
  filter as `budgetStatus()`): spending kept out and budgeted trips don't.
- **Reading a planner's sheet** (`Detect.detectPlanTable`, in `js/detect.js` so the tests
  run it for real). The shape is a budget planner's year: a **Mese / Month** header, a row
  per month, income and spending columns across. The month rows stop at the first row
  that isn't a month (a `TOTALE ANNUO` row, a daily table's 1, 2, 3).
  - Columns are sorted by their name. Typed-in **income** (Stipendio, Altre entrate, bonus…)
    and **spending** (anything else) are the plan. The sheet's own sums are kept only as a
    fallback (**Entrate previste**, **Spese previste**, **Budget spese**): a summary sheet
    with nothing finer still imports. Actuals, balances, saving and what's left (reali,
    saldo, residuo, risparmio) are left out: they're not a plan.
  - Amounts as stored in Excel, or as text in whichever convention the CSV uses; `-` is
    nothing, brackets are negative, a spending column written as negatives reads as
    positive, a column that plans nothing is dropped.
  - The year: a cell above the table ("Anno di riferimento | 2027"), the month cells, then
    the file name. A bare number counts only next to a label that says "anno" / "year",
    because 2000 above a table can just as well be an amount.
  - A workbook: the sheet with the most typed-in columns wins, so "Piano annuale" beats the
    "Riepilogo" that restates it (`detectWorkbookPlan`).
- **The import sheet** (`openPlanImportSheet`): the year (from the file, else this year, or
  next year from October on), each column with its year's total and what it becomes:
  - income: **Income** or **Leave out**;
  - spending: **In the budget**, a category (its limit for the month, and part of the
    budget unless the budget keeps that category out, which it says), or **Leave out**.
    A column goes to the category with its name, then one it is part of ("Affitto" is
    "Affitto/mutuo", "Auto" is "Auto/Moto"), then a synonym ("Alimentari" is Groceries,
    "Svago" Entertainment; rent and car joined the grid import's synonyms);
  - a preview of each month's budget and income, redrawn on every change;
  - a note when the year already has planned months: their budget, income and limits are
    replaced, notes written here stay.
- **What's stored** (`planFromTable`, `withImportedPlan`): only exceptions, as always.
  - A month whose budget equals the default stays plain.
  - The usual income is the one set already, else the commonest month's. Only bonus months
    keep their own.
  - A limit equal to the usual one isn't stored. Months the file doesn't cover and other
    years are left alone.
- **Where it comes in.** The one **Import** button recognises a plan before anything else,
  and a plan needs no account, since it adds no transactions. A workbook that also holds a
  yearly grid offers **Import it as spending instead**. The year sheet has its own **Import
  a plan from a file**, which turns away anything that isn't a plan. "What can I import?"
  lists it.

`tests/plan-import.test.js` (new, 39 checks) builds a planner CSV in the exported shape:
title and "Anno di riferimento" above, `1.500,00 €`, `-`, brackets, the sheet's totals and
actuals beside the typed-in columns, `TOTALE ANNUO` under December. The figures are made up.
It checks:
- reading the table, its year, its columns, and what isn't a plan (a statement, a grid,
  daily rows);
- the workbook's best sheet;
- the default for each column and category matching;
- each month's budget, income and limits, with a category kept out of the budget;
- the merge, last year's month.

Checked in the app at 375 px with the real 2027 planner, both the `.xlsx` and the CSVs in
`data_test_add/`:
- the workbook picked "Piano annuale" and matched rent, car, groceries, health, leisure and
  "spese varie" to categories;
- importing filled all twelve months and the usual income;
- December 2027's sheet offered December 2026's spending and **Use it** filled it;
- the summary CSV, with no year, proposed 2027 and warned that its months were planned.

The imported plan was removed afterwards. Cache `v72`.

### Chapter 70 — Minus cells come in as money back (2026-12-08)
Checked the app against the spreadsheet it imports. `Budget annuale 2025.xlsx`, imported
with the real detection and planning and read back through the real year table, matches its
Riepilogo **to the cent**:
- Entrate, Uscite, Risparmi netti and Saldo finale, all 12 months;
- the 2 income groups and the 15 spending groups, month by month.

Its formulas explain why. You type only the line cells. Each group's "Totali mensili" is a
`SUM` over its block of rows (spacer rows included). Riepilogo copies those rows with
`UNIQUE` / `MATCH` / `INDIRECT`, then adds them up. The import reads the same cells and the app
adds them itself, so the two agree. They part ways only where the sheet adds differently:
- **A minus cell.** `SUM` takes it off, but the import skipped it. Fixed here.
- **Riepilogo's Media** is `AVERAGEIF(">0")`. For Risparmi netti that averages only the
  positive months, so a year that lost money shows a positive average. The app's figure is
  the right one; nothing to change.
- **A 16th spending group.** Riepilogo's Uscite total adds a fixed 15 slots, all in use, so
  a new group would be left out of the sheet but counted by the app.

**The fix.** A cell holds one number per line per month, so a minus cell (Supermercato, May,
−20) means that month the line had no spending, only money back: usually a return of
something bought earlier. The app has no negative spending; its refunds come off an earlier
purchase. Two ways were possible, and the user chose the first:
1. A refund of the line's latest earlier spending. The year's totals per line, group and
   sheet match, and so does the balance every month; the 20 € comes off April instead of May.
2. Plain income in May. Net and balance match, but Entrate and Uscite are both 20 € high and
   the line's year never drops.

How it works:
- `Detect.detectGrid` keeps minus cells apart, as each line's `refunds`, so `values` still
  holds only what was spent. A line with only money back is no longer "empty".
- `gridTransactions` makes each one an **income row in its own month**, in the line's category,
  with `refundOfExt` naming the line's latest earlier month with spending. If there's none,
  or it's a skipped month, it looks further back; with nothing at all it stays plain income.
- `gridLinkRefunds` turns that into a real `refundOf` id at import. New rows get their ids
  first, so a refund can point at a row being added in the same import.
- `gridDiff` treats a changed link as a change, and a cell that flips between spending and
  money back updates the same row.
- The ledger does the rest, as for any linked refund: it comes off the month it refunds, and
  anything bigger than that month's spending stays income.
- A minus cell on an **income** line has nothing to undo and is still left out.
- The wizard says "1 minus cell imported as money back", or "… on income left out". The
  line, group and sheet totals it shows are the sheet's: spending less money back.

`grid.test.js` covers:
- the detector, and the money-back row with its link;
- a line with only money back, and a skipped earlier month;
- income lines, the wizard's counts and line totals;
- linking to a new or a stored row, and losing a link;
- the ledger taking it off February, re-imports with links;
- the wizard end to end, saving the refund linked to February.

Checked against the real file with Supermercato's May set to −20:
- the year's Uscite, Entrate, Risparmi, the group total and Saldo finale every month all
  equal the sheet's recalculated figures;
- April and May trade 20 €, as chosen.

In the app at 375 px, the wizard said "1 minus cell imported as money back" and showed
Supermercato's year less the 20 €. The preview already held this year's import, so it offered
"1 to update"; nothing was imported. Cache `v73`.

### Chapter 71 — Any app's notifications, from MacroDroid (2026-12-19)
Moving to Android, payments are logged by **MacroDroid**, not by the iOS Shortcut. It writes one
record per notification: `App ~ ticker ~ text ~ sub text ~ title ~ text lines ~ date`. The
apps are PayPal, Wallet, Revolut and the banks, and they will change. So `js/notify.js` reads
any app by its words and amounts, not by a template. Design: `docs/design/notification-log.md`.

**What the parser does:**
- **A record ends at its date.** A text can span lines (PayPal's "…💳⏎Saldo EUR"). Old ` - `
  lines, which have no app name, are skipped and counted.
- **The app is the account.** PayPal is a prepaid card with its own account. Each app's account
  is created the first time it shows up, with the same remembered mapping that Wallet cards use.
- **Euro wins.** "1,06 € (1,12 USD)" is 1,06 € and remembers the 1,12 USD. A balance line is
  never the amount.
- **What happened** comes from the words:
  - pagato / inviato is spending, and ricevuto / rimborso is money in;
  - requests, codes, pending payments and promotions are skipped;
  - top-ups and transfers between your own accounts are skipped and counted, to add by hand.
- **Title and text are read together**, because PayPal swaps them for "Hai ricevuto".
- **Two notifications from one app are two payments**, even 40 s apart. Only a record written
  twice counts once.

**One payment, several apps (option C).**
- *Candidates:* two notifications from different apps, the same kind, the same euro amount
  (or the same foreign amount), at most 10 minutes apart.
- *Sure, so merged on import:* the amounts match to the cent, the gap is ≤ 5 minutes, and one
  text names the other app (Revolut saying "PayPal").
  - The row lands on the paying account and keeps both ids.
  - If the twin only arrives in a later import, the existing row moves to the paying account,
    unless you edited it yourself.
- *Otherwise, Review asks "Same payment?":* keep it on one account, or say "two payments". The
  answer is kept in `meta.notifPairs`, so a re-import never asks again or brings back a merged
  row (`applyBankSync` now also finds a row by its `altIds`).

**Money from a person** ("ricevuto … da Marco") waits in Review with *Link to an expense*,
which uses the refund picker, or *Not a refund*. Home and Settings count these questions with
the uncategorised rows (`reviewCount`).

**Also fixed:** the Categories grid in Settings. With a long category name, the second column
went off a phone screen, because `1fr` won't shrink below its content. It is now
`minmax(0, 1fr)`.

`notify.test.js` covers:
- the real PayPal lines and the old format;
- requests, codes, transfers and balances;
- Revolut naming PayPal, Revolut in USD only, a doubtful pair, and remembered answers;
- end to end through the real `applyBankSync`, including a twin arriving later, your own edit
  winning, and a Review merge staying merged.

`import-route.test.js` recognises the new file. In the app at 375 px, a sample log imported
5 rows:
- the old line was skipped;
- PayPal and Revolut were merged on Revolut;
- one pair was asked about and two refunds were offered.

"Two payments", "Link to an expense" and "One · keep on Revolut" all worked, and re-importing
added nothing and asked nothing. Cache `v74`.

**Follow-up: the encoding test on CI.** `encoding.test.js` had been failing on GitHub since
Chapter 70, though it passed locally. CI runs Node 20, whose `TextDecoder('windows-1252')`
reads bytes 0x80–0x9F as Latin-1 control characters, so € became U+0080. The workflow can't
be bumped from here (the token lacks the `workflow` scope). Instead, `decodeFileBytes` now
maps those 32 bytes itself, which is right on any engine. A test reproduces Node 20's
behaviour. Cache `v75`.

### Chapter 72 — Google Wallet isn't an account, and your changes win (2026-12-22)
A longer MacroDroid log, now with Revolut, Google Wallet and Intesa, showed what Chapter 71 got
wrong. Every contactless payment landed on a "Google Wallet" account. A friend's expense in a
shared Revolut group counted as spending. An announced refund had the wrong name, and would have
counted again on arrival. Wallet arriving 15 minutes late made a duplicate.

**Reading.**
- **A wallet app is a channel.** "34,00 € con Revolut" goes to Revolut, even when only Wallet
  notified. Payments already filed under Google Wallet move on the next import, and the summary
  says when that account is empty and can be deleted.
- **Late Wallet.** Same card, same amount: up to 48 hours apart is one payment; up to a week,
  Review asks; beyond that, two payments.
- **Group expenses** are skipped. **"Ti ha inviato"** is money in. An **announced refund** is
  imported once and absorbs its own arrival (same app and amount, within 7 days).
- The old ` - ` lines were early tests, so they're skipped without being mentioned.

**Whose card is it?** The first time an app or a card has a name no account has, the import asks
*Which account is this?*, and suggests the app that announced the same amount at the same time.
A card is tied to an **app**, not just to an account: with two cards grouped in one account,
Wallet still pairs only with the right bank.

**Settings → Accounts.** *Merge two accounts* moves transactions, starting balance and future
imports, drops transfers between the two, and can be undone. *Where imported payments go* lists
every app and card with its account; choosing the same one twice groups two cards.

**What you did in the app wins.** The new `js/app/data/import-memory.js` remembers deleted
imports (`meta.deletedImports`) and which fields you changed (`userFields`, next to
`userEdited`). Deleted rows stay out, and the summary can add them back. This covers
notifications, the iOS Wallet log, statements, CSVs (rows imported from now on) and yearly
sheets. Backups carry all of it.

**Found on the way.**
- Two rows that turn out to be one payment are now folded, keeping your edits, the trip and any
  refund linked to either. Before, the second one was left behind.
- A Wallet notification first paired with yesterday's identical coffee, because its real twin
  wasn't in the file yet, would have swallowed today's. The next import now puts it right.
- In the app, the first try named an account "revolut": the name came from the lookup key.

`import-memory.test.js` loads all the real scripts with the in-memory DB and presses the real
buttons: first-time question, late Wallet, folding, edits, deletions, CSV, yearly sheet, account
merge and undo. In the app at 375 px, the log gave the right accounts and amounts. An edit and a
deletion made in the transaction sheet survived a re-import, and so did an account merge. Cache
`v76`.

### Chapter 73 — The app in Italian (2026-12-22)
Dates and amounts were always Italian, but every word was English. The whole interface now
speaks both. **Settings → Language** is Automatic (the phone's language), English or Italiano,
changes at once and travels in backups. A merge keeps this phone's choice.

**How it works.** The English text stays in the code and is the key: `tr('Added {amount}', …)`
looks it up in `js/i18n-it.js` (about 1,100 entries) and falls back to English. `trn()` picks
singular or plural. It's `tr` and not `t` because `t` is a transaction almost everywhere. Some 230
sentences were glued from pieces ("3" + " days" + " left"); each is now one text with named
params, since Italian puts them in another order. Where one English word needs two Italian ones,
the key has a context English never shows: `Income|one` is *Entrata*, `Income` is *Entrate*.
A few English counts got their singular on the way ("1 transactions").

**Your names are yours.** Categories, accounts and notes are never translated. A new install is
seeded in the chosen language (*Supermercato*, *Conto corrente*). The app used to find "Other" and
"Uncategorized" by their English names; they now carry a `role`. Data from before is marked once,
at launch or after a restore, and keeps its names.

**Files stay compatible.** CSV and year exports keep English headers in both languages, and
"Other" in a file finds your "Altro", or the other way round.

**Found on the way.**
- The tool that wrapped the strings also wrapped some stored values: `type: tr('expense')` would
  have saved "spesa" as the type. English never shows it. A test now looks for exactly that.
- Toasts never wrapped, so a long one ran off both sides of a phone. They wrap now.
- A stray "null" under the main button when adding a transaction, and in the password prompt of an
  encrypted backup: the DOM's `append()` prints a null as text. Both are fixed, and
  `append-null.test.js` fails if any `append()` in `js/app/` can do it again.

`i18n.test.js` reads every string in the code with a small tokenizer (`tests/js-strings.js`). It
fails on a text with no Italian, an entry nothing uses, a `{param}` or tag that doesn't match,
and a label that skips `tr()`. It also covers the roles, both-language files and the language in
backups. `seed.test.js` has an Italian first launch. The other tests still run in English.

In the app at 375 px, every tab and some forty sheets were opened with each Italian text wrapped
in ⟦ ⟧, so anything outside the brackets was a miss, then measured for cut-off labels. An
English CSV with "Other" and "Uncategorized" went into an Italian install without making a second
one of either. Cache `v77`.

### Chapter 74 — Data that is safe, or says it isn't (2026-12-24)
An audit of the whole app found that its weak side wasn't the features: it was what happens when
saving, backing up or restoring goes wrong. This chapter is the first part of the fixes.

**A save that fails says so.** On a full phone IndexedDB aborts the transaction at the very end,
and the app only listened for success and errors: the save never ended, and the row was already on
screen, gone at the next launch. `db.js` now writes the disk first and `DB.state` after. A write
that fails changes nothing, keeps the sheet open with what you typed, and shows a message. Safari
can also drop the database connection while the app is in the background; the next write reopens it
and tries once more. A launch that can't read the data says that nothing was deleted, instead of
showing a blank page.

**A restore is all or nothing.** It used to empty the stores and refill them one at a time.
`DB.replaceAll` is one transaction over all of them. The file linked for automatic backups stays
linked.

**Encrypted backups of any size.** The export passed every byte to one function call, which
overflows the stack: past about 124 KB in Chrome it just failed. It goes in blocks now. New files
use 600,000 PBKDF2 rounds; each file says its own number, so the ones made with 250,000 still open.

**Snapshots that stay useful.** The check for changes included the time of the export, so each
closing of the app saved the same data again, and twelve closings pushed out the last good copy.
Now the data is compared (row order, the export time and hidden amounts don't count), and the
hash is kept in `meta.snapshotHash` so a relaunch doesn't save a copy either. Kept: the five
latest, one a day for a week, one a week for a month. Days and weeks without a snapshot don't
count, so a phone left alone loses nothing.

**A backup is checked before it is used.** One row without a date was enough to stop every page
from drawing. `checkBackup` leaves out what can't be read, and the sheet says how many rows before
you choose. A file from a newer version is refused. `BACKUP_META` is the one list of settings a
backup carries, `LOCAL_META` the ones that belong to the device, and a test fails if a new setting
is in neither. That's how the dismissed trip suggestions turned out to be missing from backups.

**When a step in the middle fails.** Now that a failed save says so, people will press the button
again, and a second reviewer checked what happens then. Importing a CSV or a yearly sheet again
used to create the new categories twice; merging two accounts could add a starting balance twice.
Both now pick up where they stopped. The copy taken before restoring a snapshot could fail in
silence: the restore now stops and asks. Settings are the exception to "disk first": they are read,
changed and written back whole, so `DB.setMeta` shows the new value at once and takes it back if the
write fails. `DB.setNote` is for what the app notes for itself (last backup, changes since): losing
one never stops, or contradicts, what you asked for.

`tests/app-world.js` now holds what the whole-app tests share: all the real scripts in one context,
and a fake IndexedDB that can fill up or lose its connection. On it: `storage`, `encryption`,
`snapshots`, `backup` and `interrupted.test.js`. In the app at 375 px, in Italian: 1,500 transactions went out
encrypted and came back identical, fifteen relaunches left the old snapshots alone, and a backup
with two broken rows said so. Still to try on a real iPhone: an encrypted backup of real data.
Cache `v78`.

### Chapter 75 — The right numbers (2026-12-24)
Second of the three phases that follow the December 2026 analysis: cases where the app lost, doubled
or changed money without saying so.

**Deleting an account leaves the others alone.** It took away the transfers too, and with them the
money those had moved: the other accounts' balances jumped. That amount now goes into their starting
balance, in the same write (`DB.saveAll`: several stores and settings, all or nothing), and there's
an Undo.

**Two equal payments are two payments.** Two coffees on the same day, same price, were one when
merging a backup or importing a CSV. `DB.dupMatcher()` pairs a file's rows with the saved ones one
to one, so the second coffee comes in and importing the same file again still adds nothing. The CSV
preview has a switch for those rows. Merging a backup also joins the trips of the two phones, instead
of ignoring the second phone's when the first had any.

**Dates with a time.** `03/07/2026 14:32` fell through to the browser's own parser, which reads it as
March 7. The time is now cut before anything looks at the date, and the browser's parser is asked only
about months written in words. February 31 is refused. Also read: amounts with the minus at the end.

**A foreign amount you didn't touch stays as it is.** Changing the note of a hotel the bank had
converted at its own rate recalculated it at the trip's, and with no trip on that day the original
amount was lost. `moneyFields` recalculates only when the amount or its currency changed.

**Sheets that follow your edits.** A day, category, place, subscription, search or trip sheet kept
the rows it opened with: edit one from it, open it again, and the old amount was back in the form,
ready to be saved. Each now sets `api.refresh`, and `render()` calls it on every open sheet. The
transaction sheet always starts from the saved row and writes only the fields you changed. `U.oneTap`
ignores a second tap while the first is still saving; a closing sheet takes no more taps; a question
swiped away counts as no.

**Trips.** Deleting one frees the bookings attached to it, and has an Undo. The total across trips
counts an expense once even when two trips share the day. `repairData()` clears what older versions
left tied to trips that are gone.

**A new day.** An installed app sleeps for days: Home used to notice only a new month, and showed
yesterday's allowance in the morning. Filtering by account also shows the transfers coming in.

New suites: `accounts`, `detect`, `tx-sheet` and `day-change.test.js`. In the app at 375 px, in
Italian, with made-up data: the main case of each section was tried and survived a relaunch, with a
clean console (the category and subscription sheets only in the tests). These fixes don't repair numbers that were already wrong. Still to try on a real
iPhone: an edit made from a day's sheet, and Home the next morning. Cache `v79`.

### Chapter 76 — The finishing touches (2026-12-25)
Last of the three phases that follow the December 2026 analysis: nothing here was losing money, but
each of these got in the way.

**Updates wait for you.** A new version used to reload the page the moment it was ready, with whatever
you were typing. `whenIdle()` now waits until no sheet is open, no Undo is on screen, no field has the
focus and nothing has been written for two seconds. The very first installation no longer reloads.
An app that can't start still looks for an update: it may be the cure.

**A slow network counts as none.** The service worker still asks the network first, but after three
seconds it shows the saved copy, and keeps the late answer for next time. The files after the first
don't wait again. A site that answers with an error page counts as down. A new version is installed
from the network, never from the browser's own old copies.

**The page runs its own files and nothing else.** A Content-Security-Policy in `index.html` forbids
inline scripts, scripts from elsewhere and sending data to any other address. `load-order.test.js`
fails if some code needs what the policy forbids.

**Screen readers and keyboards.** A sheet is a dialog named by its title. What's under it is `inert`,
Esc closes the one in front, and the focus goes back to the button that opened it (never into a field:
the keyboard would jump up). Fields are tied to the label above them by `el()` itself. Messages are
read out. The page can be enlarged, and the small gray text is darker in light mode and lighter in
dark. Closing the password question with Close now counts as an answer too.

**Trips.** Looking for unfamiliar places compared every expense with every other: 7 seconds with
10,000 of them. One pass that remembers when each place was last seen takes 24 ms, and gave the same
answer on 800 made-up histories.

**English dates.** In English the months and weekdays were still Italian. `U.locale()` decides, for
dates only: amounts stay `1.234,56 €` in both.

**CSV.** Exports start with the mark that makes Excel read the accents. The app's own CSV, read back,
used to turn transfers into expenses: they stay out, and the summary says how many.

New suites: `sw` and `trip-detect.test.js`. Tried in a clean browser at 375 px, light and dark, in both
languages, with made-up data: every tab, an Excel import, both exports, the keyboard, touch; then with
a server taking 9 seconds a file (the app opens in 3), answering 503, switched off, and publishing a
new version while an expense was half-written (it stayed; the new version came after closing it).
Still to try on a real iPhone: VoiceOver on a sheet, enlarging the page, and an update. Cache `v80`.

### Chapter 77 — All the files at once (2026-12-25)
Version 80 opened slowly online. After a Content-Security-Policy in the page the browser stops looking
ahead for files to fetch, so the 47 scripts came one at a time, each waiting for the one before: with
150 ms per file, 7.9 seconds instead of 1.9. It went unnoticed because the local server answers at once;
the check of the live site, right after publishing, found it.

Every `<script>` in `index.html` now has `defer`: all fetched together, still run in order, before
`DOMContentLoaded`. The policy stays. `load-order.test.js` fails if a script loses it. When a change
touches how the page loads, try it with some latency per file, not only against a local server.
Cache `v81`.
