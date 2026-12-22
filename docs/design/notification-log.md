# Design — any app's notifications, from one MacroDroid log

*Status: built 2026-12-19, revised 2026-12-22 after a log with Revolut, Google Wallet and
Intesa. The revision changes: wallet apps aren't accounts (§3), late Wallet notifications and
unknown cards (§4), refunds that are only announced (§3), and what a re-import may touch (§6).*

---

## 1. Why

Moving to Android, payments are logged by **MacroDroid**, not by the iOS Shortcut that feeds
today's Wallet importer (`js/wallet.js`). The apps that notify are PayPal, Wallet, Revolut and
the banks, and the list will change. So the importer has to read **any** app's payment
notification, not one template per app.

One payment often notifies twice. A PayPal purchase paid with the Revolut card shows up as a
PayPal notification and a Revolut one. Counting both doubles the spending, so they must become
**one** transaction.

## 2. The file

MacroDroid appends one record per notification. The fields are separated by ` ~ `:

    App ~ not_ticker ~ notification ~ not_sub_text ~ not_title ~ not_text_lines ~ datetime
    PayPal ~  ~ Hai inviato 1,00 € EUR a Filippo Di martino ~  ~ PayPal ~  ~ 2026-12-19 17:05:16

- A record **ends** at ` ~ YYYY-MM-DD HH:MM:SS` at the end of a line. The text can span lines
  ("…💳⏎Saldo EUR: 153,63 €"), so a newline alone doesn't end a record.
- Fields are read from both ends: the app comes first, the date last, and the text sits in the
  middle. A stray `~` in a text therefore can't shift the app or the date.
- Older lines in the ` - ` format, which have no app name, were early tests: skipped silently.
- The import recognises the file by its records. The single "Import a file" button keeps
  working, and the iOS Wallet log is still read as it is today.

## 3. Reading one notification

Title, text, sub-text and text lines are read **together**, because apps swap them. PayPal puts
"Hai ricevuto 1,00 € EUR" in the title and "da Filippo" in the text.

- **Account = the app name.** "PayPal", "Revolut" and so on each map to an account with that
  name. The account is created the first time an app shows up, and the mapping is remembered,
  so renaming the account later doesn't create a twin (the same rule Wallet cards follow today).
  PayPal is a prepaid card with its own account.
- **A wallet app is never an account.** Google Wallet (Samsung, Apple…) only carries other
  banks' cards: "34,00 € con Revolut" was paid by Revolut and goes there, with or without
  Revolut's own notification.
- **Amount.** If a euro amount is present, it wins: "1,06 € (1,12 USD)" becomes 1,06 € and
  remembers 1,12 USD. A line about a balance (saldo, balance, disponibile) is never the amount.
  A notification that only has a foreign amount is kept for matching (see §4), and skipped if
  nothing matches it, as today.
- **What happened**, read from the words in Italian or English:
  - spending: pagato, speso, inviato, addebito / paid, spent, sent
  - money in: ricevuto, accredito, rimborso / received, refund
  - "Filippo **ti ha** inviato 5 €" is money in, though "inviato" alone is spending
  - skipped and counted: "Ha aggiunto una spesa di 50 € al tuo gruppo" (a shared Revolut
    group: no money moved)
  - skipped and counted: transfers and top-ups between your own accounts (trasferito,
    ricarica, top-up); requests, pending, declined, codes, logins, promotions; anything
    without an amount.
- **Who.** The merchant or person comes from "presso / a / da / c/o / at / to / from…".
  Otherwise it is the title, when the title isn't the app's name or a sentence. Money **from a
  person** ("ricevuto … da Filippo") is marked as a refund to link (see §5).
- **A refund that's only announced** ("Dovresti riceverlo entro 5 giorni") is imported at once,
  from the shop that sends it, to link to its expense. If the same app then reports the same
  amount as received within 7 days, that's the same refund, not a second one.
- **Id** = app + date and time to the second + signed amount. Within one app, two different
  notifications are two payments, even 40 seconds apart (except the refund above). Only the same record written twice
  (same app, same second, same text) counts once.

## 4. One payment, several notifications (option C, chosen)

Two notifications are **candidates** for the same payment when all of these hold:

- they come from **different apps**;
- they are the same kind (both spending, or both money in);
- they have the same euro amount to the cent, **or** the same foreign amount in the same
  currency (Revolut may only say "1,12 $");
- they are at most **10 minutes** apart.

What happens next:

- **Sure → merged on import.** The amounts match to the cent, they are ≤ 5 minutes apart, and
  one text names the other app (Revolut's says "PayPal").
- **Doubtful → asked in Review.** Any other candidate pair is imported as two rows, and Review
  asks "Same payment?". *Merge* asks which account to keep (the paying one is pre-selected) and
  removes the second row. *Different* keeps both. Either answer is remembered by the two ids,
  so re-importing the file never asks again or brings the removed row back.

**Wallet and the card's own app** follow their own rule, because Wallet names the card:

| Same card, same amount, apart by | Result |
|---|---|
| up to 48 hours (a phone that was offline notifies late) | one payment |
| 48 hours to 7 days | two rows, and Review asks |
| more | two payments |

Closest pairs first, each notification used once, so the same coffee on two mornings stays two.
A card known to be Revolut's is never paired with another app.

**Whose card is it?** If the card carries the app's name ("Revolut", "Carta Revolut") nothing is
asked. Otherwise ("Visa •••• 6181" and *Intesa Sanpaolo Mobile*) the first import that has it
opens **Which account is this?**, suggesting the app that announced the same amount at the same
time. The same sheet asks about an app whose name no account has. The answer is kept
(`meta.notifCards`: card → app, `meta.bankAccountMap`: source → account) and can be changed in
Settings → Accounts. If a card was kept apart and Review later hears "one payment", that teaches
it too, and answers the other open questions about the same two.

A merged row:

- is kept on the account the money **left**: never the wallet app's; otherwise the app whose text names the other one (Revolut
  naming PayPal). In a doubtful merge, the account is your pick.
- takes the merchant from the other app (PayPal's "presso X" is cleaner than a bank's
  "PAYPAL \*X").
- takes the earliest time.
- carries both ids. Whichever notification came first in the file stays the main id.

Re-imports. The file only grows, so the second notification of a payment may only arrive in a
later import. The row already in the app is found by either id. Unless you edited it yourself,
it then moves to the paying account and takes the better merchant. As today, your category and
note always survive.

If both notifications had already become rows, they're folded into one. If a notification was
first paired with the wrong payment because its real twin wasn't in the file yet, the next
import puts it right.

## 5. Money back from a person

"Hai ricevuto 1,00 € da Filippo" is imported as money in. It also waits in Review with
**"Link to an expense"**, which reuses the refund picker (`openRefundPickSheet`). Once linked,
it lowers that expense, as linked refunds already do. *Not a refund* clears the question.

## 6. What you did in the app wins

- **Changed**: date, amount or type (`userEdited`), account, category or note (`userFields`)
  stay as you left them.
- **Deleted**: `deleteTransactions` remembers the import ids (`meta.deletedImports`), so the row
  doesn't come back, not even through a twin that arrives later. The summary says how many
  stayed out and offers to add them back.
- The same goes for a CSV (its row is found by `importKey`, the date, amount and description it
  came in with) and for a yearly sheet.

**Accounts.** Merging moves the transactions and the starting balance, drops transfers between
the two, and points every app and card at the account that's left. Two cards on one account is a
choice in *Where imported payments go*. Grouped cards still count as different cards: two bank
apps announcing 10 € are two payments.

## 7. Approaches considered

- **A. Always automatic.** Merge every candidate pair. No taps, but it can silently fuse two
  real payments (1 € to a friend on PayPal and a 1 € coffee on Revolut in the same minutes).
- **B. Always ask.** Never wrong on its own, but it asks on every PayPal payment.
- **C. Merge when sure, ask when in doubt.** Chosen: PayPal + card payments need no taps, and
  the rare coincidence is never fused without asking.

## 8. Not in this version

- Transfers between your own accounts (PayPal → bank, top-ups). They are skipped and counted in
  the import summary, so you add them by hand.
- Using "Saldo EUR" to check the PayPal balance.
- Per-app templates. If an app's wording isn't understood, its notifications are counted as
  "not payments" in the summary, and a real sample is enough to teach it.
- Pairing with the iOS Wallet log. The two formats are imported separately.

## 9. Left to the builder

The exact word lists, where Review shows the two new questions (above the category queue), and
the shape of the remembered decisions (`meta.notifPairs`).
