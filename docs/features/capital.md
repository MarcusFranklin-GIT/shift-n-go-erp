# Company capital
**Route:** `/capital`
**Files:** `src/app/(protected)/capital/{page,capital-view,capital-forms,categories,loading}.ts*`; `src/server/capital/{service,actions,hooks}.ts`

## Today
- Cash, Bank and Total cards.
- Deposit drawer: amount, date (IST today), source (owner funds, bank loan, other), received from, note, Cash + Bank split. Source bank loan presets All bank.
- Withdraw drawer: amount, date, reason (salary, other), paid to, note, Cash + Bank split; then a confirm naming amount and split.
- Transfer drawer: from (cash or bank), amount, date, note.
- Split inputs have "All cash" / "All bank" buttons; both empty means all cash.
- Log, 25 per page, newest first (cards on phone, table at lg+); filters for category, account and from/to date, kept in the URL. A From date after To is rejected.
- Each row: date, recorded-at, category, in/out/moved amount, Cash and Bank parts, source linked to its screen, counterparty, note, "Corrects ..." line, total, cash and bank balance after. The reason is part of the source text.
- Reverse on manual rows (deposits, withdrawals, transfers) not yet reversed: drawer with an optional note, then a confirm naming the amount.
- Amounts accept Indian commas; write errors show in the drawer or confirm.
- Business errors keep their wording; any other failure reads "Something went wrong. Please try again." (writes and loading).
- Car contributions and expenses take the split on add only.

## Data
`/capital` reads and writes MongoDB.
- `page.tsx` loads through `ownerRead`: `accounts` and `log` from `src/server/capital/service.ts`.
- `actions.ts` (Server Actions, each an `ownerAction` with zod input): `recordCapitalDeposit`, `recordCapitalWithdrawal`, `recordCapitalTransfer`, `reverseCapitalEntry`. Amounts go in as typed rupee text and become paise on the server.
- `service.ts`: split, check, post, accounts, log, deposit, withdrawal, transfer, reverse; rupees come out. Collections `capital_entries` (insert only, `seq` from `locks/company_capital`, writer supplies `cash_amount` and `direction`), `confidential_profits`, `locks`.
- `hooks.ts`, run by `src/server/db/write.ts`: Cash/Bank split on the 6 source tables and log sync for the 7 (sale sync just before commit).
- Writers of source rows lock the car, then parties; capital is locked by check and post.
- Automatic dates (reversals, undated posts) are in India time.
- Login and the owner check still use Supabase.
- Home and the unported screens still use the Supabase SQL (`company_capital()`, `supabase/migrations/*capital*.sql`).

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

Each row's Cash and Bank parts are set when the row is written. Changing an amount needs the split retyped or "All cash".

## Rules (examples C1-C10 in `docs/worked-examples.md`)
- Total = sum of the log + active confidential profits ; its Cash and Bank balances include confidential profit too, never as a separate figure. It never goes below 0: deposits aside, any write that would do that is blocked with "Not enough company capital: available X, this needs Y."
- The log is append-only. A changed or deleted source posts a `reversal` row, then a new row if an amount remains.
- Only manual deposits, withdrawals and transfers can be reversed here, once. Correct other rows on their own screen.
- Salary withdrawal needs "paid to"; reason or source "other" needs a note.
- Balance after = capital at that moment, including confidential profit, so two rows may not add up exactly.
- Funding, expense and sale writes lock the car row first; the id of a commission, Park & Sell, receivable/payable or office expense row cannot be changed.
- Cash and Bank (examples B1-B12): every company movement splits into cash + bank that sum to the amount; neither account goes below 0; a transfer moves money between them; cash + bank = total.

## Known issues
- No backfill: capital starts at 0, so the first deposit is the opening cash.
- Records that existed before capital: changing the amount posts the whole new amount, not the difference; deleting one posts nothing.
- Changing only a date or label posts no row; the log keeps the old one.
- Soft-deleting a car does not change capital (no screen does it).
- Cash/Bank screens are not yet checked in a browser.
- Until the other screens are ported, their writes go to Supabase: they do not show in this log, and the capital on Home differs from `/capital`. Deposits here do not fund Supabase company money, so unported screens may block it as not enough capital, and `e2e/full-flow.spec.ts` (deposit, then company car) is expected to fail.

## Change log
- 2026-12-14: written from the plan and migration; screen not yet checked against the code.
- 2026-12-14: car row locked on funding, expense and sale writes; id changes blocked.
- 2026-12-15: capital rows from a sale edit are dated the edit's entry date.
- 2026-12-15: Cash and Bank split, transfer and per-account blocks added in the database.
- 2026-12-15: Cash/Bank UI added to `/capital` (cards, split inputs, Transfer dialog, log split and account filter); screens not yet checked in a browser. Car contributions and expenses take the split on add only; paid office expenses gained an Edit button.
- 2026-12-15: moved to shared drawers, confirms and table; withdrawal confirm, amount and date-range validation.
- 2026-12-15: Cash/Bank split, transfer and account filter on the shared components.
- 2026-12-22: capital engine ported to MongoDB (service and write-gateway hooks); screen unchanged.
- 2026-12-22: `/capital` switched to MongoDB (owner read and actions); same look and wording.
