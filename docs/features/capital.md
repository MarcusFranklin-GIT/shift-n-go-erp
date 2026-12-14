# Company capital
**Route:** `/capital`
**Files:** `src/app/(protected)/capital/{page,capital-view,capital-forms,categories,loading}.ts*`; SQL in `supabase/migrations/20261222000000_company_capital.sql`

## Today
- Total card.
- Deposit drawer: amount, date (IST today), source (owner funds, bank loan, other), received from, note.
- Withdraw drawer: amount, date, reason (salary, other), paid to, note; then a confirm naming the amount.
- Log, 25 per page, newest first (cards on phone, table at lg+); filters for category and from/to date, kept in the URL. A From date after To is rejected.
- Each row: date, recorded-at, category, in/out amount, source linked to its screen, counterparty, note, "Corrects ..." line, balance after. The reason is part of the source text.
- Reverse on manual rows not yet reversed: drawer with an optional note, then a confirm naming the amount.
- Amounts accept Indian commas; write errors show in the drawer or confirm.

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
- 2026-12-15: moved to shared drawers, confirms and table; withdrawal confirm, amount and date-range validation.
