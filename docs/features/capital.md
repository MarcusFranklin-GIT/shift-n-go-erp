# Company capital
**Route:** `/capital`
**Files:** `src/app/(protected)/capital/{page,capital-view}.tsx`; SQL in `supabase/migrations/20261222000000_company_capital.sql`

## Today
- Cash, Bank and Total cards.
- Deposit dialog: amount, date (IST today), source (owner funds, bank loan, other), received from, note, and a Cash + Bank split. Source bank loan presets All bank. Empty Cash and Bank means all cash.
- Withdraw dialog: amount, date, reason (salary, other), paid to, note, and a Cash + Bank split (empty means all cash).
- Transfer dialog: from (cash or bank), amount, date, note (optional).
- Split inputs show "Cash + Bank must equal ₹X" with "All cash" / "All bank" buttons.
- Log, 25 per page, newest first; filters for category, from/to date and account (Cash, Bank, or both), kept in the URL.
- Each row: date, recorded-at, category, in/out amount, Cash and Bank parts, source linked to its screen, counterparty, reason, note, "Corrects ..." line, cash and bank balance after.
- Reverse button on manual rows (deposits, withdrawals, transfers) not yet reversed, with a confirm naming the amount.
- Errors show inline and the dialog stays open.
- Car contributions and car expenses have no edit screen, so their split is set on add only. Paid office expenses have an Edit button, which takes the split again.
- Screens have not been checked in a browser yet.

## Data
`company_capital()`, `capital_log()`, `record_capital_deposit()`, `record_capital_withdrawal()`, `reverse_capital_entry()`; table `capital_entries` (select only).
Cash/Bank (database): `company_capital_accounts()`, `record_capital_transfer()`; `capital_entries.cash_amount`/`bank_amount`; deposit and withdrawal take `p_cash`, `p_bank`; `capital_log()` returns the split and cash/bank balance after and takes `p_account` (an unknown account is rejected); SQL in `supabase/migrations/2026122300000{0,1}_capital_cash_bank*.sql`.

## What moves capital
| Event | Effect | Entry date |
| --- | --- | --- |
| Deposit / withdrawal | + / - | chosen |
| Company car funding or expense | - | row date |
| Car sale | + company money in the car, plus profit or minus loss share | sale date; after an edit, its entry date |
| Commission | + | received date |
| Park & Sell, Sold | + income | sale date |
| Receivable / payable settled | + / - | settled date |
| Office expense paid | - | paid date |

Investor money is never logged.

Each row's Cash and Bank parts are set when the row is written. Changing an amount later (on screens that allow it) needs the split retyped or "All cash"; the old split does not carry over.

## Rules (examples C1-C10 in `docs/worked-examples.md`)
- Total = sum of the log + active confidential profits and its Cash and Bank balances include confidential profit, never as a separate figure. It never goes below 0: deposits aside, any write that would do that is blocked with "Not enough company capital: available X, this needs Y."
- The log is append-only. A changed or deleted source posts a `reversal` row, then a new row if an amount remains.
- Only manual deposits and withdrawals can be reversed here, once. Correct other rows on their own screen.
- Salary withdrawal needs "paid to"; reason or source "other" needs a note.
- Balance after = capital at that moment, including confidential profit, so two rows may not add up exactly.
- Funding, expense and sale writes lock the car row first; the id of a commission, Park & Sell, receivable/payable or office expense row cannot be changed.
- Cash and Bank (examples B1-B12): every company movement splits into cash + bank that sum to the amount; no split given means all cash. Empty Cash and Bank means all cash. Neither account goes below 0. A transfer moves money between them and can be reversed. Each confidential profit counts in one account. cash + bank = total always.

## Known issues
- No backfill: capital starts at 0, so the first deposit is the opening cash.
- Records that existed before capital: changing the amount posts the whole new amount, not the difference; deleting one posts nothing.
- Changing only a date or label posts no row; the log keeps the old one.
- A manual reversal is dated with the database date (UTC).
- Soft-deleting a car does not change capital (no screen does it).
- Cash/Bank screens (capital, split inputs, transfer, log columns) are not yet checked in a browser.

## Change log
- 2026-12-14: written from the plan and migration; screen not yet checked against the code.
- 2026-12-14: car row locked on funding, expense and sale writes; id changes blocked.
- 2026-12-15: capital rows from a sale edit are dated the edit's entry date.
- 2026-12-15: Cash and Bank split, transfer and per-account blocks added in the database.
- 2026-12-15: Cash/Bank UI added to `/capital` (cards, split inputs, Transfer dialog, log split and account filter); screens not yet checked in a browser. Car contributions and expenses take the split on add only; paid office expenses gained an Edit button.
