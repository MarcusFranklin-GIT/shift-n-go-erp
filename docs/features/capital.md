# Company capital
**Route:** `/capital`
**Files:** `src/app/(protected)/capital/{page,capital-view}.tsx`; SQL in `supabase/migrations/20261222000000_company_capital.sql`

## Today
- Total card.
- Deposit dialog: amount, date (IST today), source (owner funds, bank loan, other), received from, note.
- Withdraw dialog: amount, date, reason (salary, other), paid to, note.
- Log, 25 per page, newest first; filters for category and from/to date, kept in the URL.
- Each row: date, recorded-at, category, in/out amount, source linked to its screen, counterparty, reason, note, "Corrects ..." line, balance after.
- Reverse button on manual rows not yet reversed, with a confirm naming the amount.
- Errors show inline and the dialog stays open.

## Data
`company_capital()`, `capital_log()`, `record_capital_deposit()`, `record_capital_withdrawal()`, `reverse_capital_entry()`; table `capital_entries` (select only).

## What moves capital
| Event | Effect | Entry date |
| --- | --- | --- |
| Deposit / withdrawal | + / - | chosen |
| Company car funding or expense | - | row date |
| Car sale | + company money in the car, plus profit or minus loss share | sale date |
| Commission | + | received date |
| Park & Sell, Sold | + income | sale date |
| Receivable / payable settled | + / - | settled date |
| Office expense paid | - | paid date |

Investor money is never logged.

## Rules (examples C1-C10 in `docs/worked-examples.md`)
- Total = sum of the log + active confidential profits (one number, no breakdown). It never goes below 0: deposits aside, any write that would do that is blocked with "Not enough company capital: available X, this needs Y."
- The log is append-only. A changed or deleted source posts a `reversal` row, then a new row if an amount remains.
- Only manual deposits and withdrawals can be reversed here, once. Correct other rows on their own screen.
- Salary withdrawal needs "paid to"; reason or source "other" needs a note.
- Balance after = capital at that moment, including confidential profit, so two rows may not add up exactly.
- Funding, expense and sale writes lock the car row first; the id of a commission, Park & Sell, receivable/payable or office expense row cannot be changed.

## Known issues
- No backfill: capital starts at 0, so the first deposit is the opening cash.
- Records that existed before capital: changing the amount posts the whole new amount, not the difference; deleting one posts nothing.
- Changing only a date or label posts no row; the log keeps the old one.
- A manual reversal is dated with the database date (UTC).
- Soft-deleting a car does not change capital (no screen does it).

## Change log
- 2026-12-14: written from the plan and migration; screen not yet checked against the code.
- 2026-12-14: car row locked on funding, expense and sale writes; id changes blocked.
