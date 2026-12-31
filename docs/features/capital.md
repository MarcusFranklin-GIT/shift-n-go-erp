# Company capital
**Route:** `/capital`
**Files:** `src/app/(protected)/capital/{page,capital-view,capital-forms,categories,loading}.ts*`; `src/server/capital/{service,position,actions,hooks}.ts`

## Today
- Create statement: a drawer picks a month or a year and opens `/capital/statement` (see [`owner-statement.md`](owner-statement.md)).
- Stat cards: Total capital (double width), In cars, Free balance, Deposited, Withdrawn, Profit, Loss, Cash, Bank, Net return (profit - loss, shown when deposited > 0). Profit, Loss and Net return have a corner badge with the % of deposited (none when deposited is 0).
- Deposit drawer: amount, date (IST today), source (owner funds, bank loan, other), received from, note, Cash + Bank split. Source bank loan presets All bank.
- Withdraw drawer: amount, date, reason (salary, other), paid to, note, Cash + Bank split; then a confirm naming amount and split.
- Transfer drawer: from (cash or bank), amount, date, note. Now the shared `src/components/cash-bank-transfer.tsx`, also used for investor transfers; company capital is never logged for investor money.
- Split inputs have "All cash" / "All bank" buttons; both empty means all cash.
- Log, 25 per page, newest first (cards on phone, table at lg+); filters for category, account and from/to date, kept in the URL. A From date after To is rejected.
- Each row: date, recorded-at, category, in/out/moved amount, Cash and Bank parts, source linked to its screen (dark link, red underline, 44px on phone), counterparty, note, "Corrects ..." line, total, cash and bank balance after. The reason is part of the source text.
- Reverse on manual rows (deposits, withdrawals, transfers) not yet reversed: drawer with an optional note, then a confirm naming the amount.
- Amounts accept Indian commas; write errors show in the drawer or confirm.
- Business errors keep their wording; any other failure reads "Something went wrong. Please try again." (writes and loading).
- Car contributions and expenses take the split on add only.

## Data
`/capital` reads and writes MongoDB.
- `page.tsx` loads through `ownerRead`: `position` from `src/server/capital/position.ts` and `log` from `src/server/capital/service.ts`. Home uses `accounts`.
- `actions.ts` (Server Actions, each an `ownerAction` with zod input): `recordCapitalDeposit`, `recordCapitalWithdrawal`, `recordCapitalTransfer`, `reverseCapitalEntry`. Amounts go in as typed rupee text and become paise on the server.
- `service.ts`: split, check, post, accounts, log, deposit, withdrawal, transfer, reverse; rupees come out. Collections `capital_entries` (insert only, `seq` from `locks/company_capital`, writer supplies `cash_amount` and `direction`), `confidential_profits`, `locks`.
- `hooks.ts`, run by `src/server/db/write.ts`: Cash/Bank split on the 6 source tables and log sync for the 7 (sale sync just before commit).
- Writers of source rows lock the car, then parties; capital is locked by check and post.
- Automatic dates (reversals, undated posts) are in India time.
- `position.ts` (read only): the 10 position figures, from the log, the company's ledger shares and its money in unsold cars; formulas in [`data-model.md`](../data-model.md).

## What moves capital
| Event | Effect | Entry date |
| --- | --- | --- |
| Deposit / withdrawal | + / - | chosen |
| Company car funding or expense | - | row date |
| Car sale | + company money in the car, plus profit or minus loss share | sale date; after an edit, its entry date |
| Commission | + | received date |
| Park & Sell, Sold | + income (sold price - owner's money; none when our share is 0) | sale date |
| Receivable / payable settled | + / - | settled date |
| Holding charge received by the company | + (cash and bank split) | received date |
| Holding charge reopened (company) | reversal | today |
| Office expense paid | - | paid date |

Investor money is never logged.

Each row's Cash and Bank parts are set when the row is written. Changing an amount needs the split retyped or "All cash".

## Rules (examples C1-C10, B1-B12 and CP1-CP9 in `docs/worked-examples.md`)
- Position: free balance = cash + bank; total capital = free + in cars (company contributions and expenses on unsold cars).
- Position: deposited, withdrawn, profit and loss are signed sums, a reversal counting under the category it corrects. Profit = company profit shares + commission + Park & Sell; loss = company loss shares + office expenses. Receivables and payables are neither. A holding charge received by the company counts in free balance and total capital, not in deposited, withdrawn, profit or loss. A holding charge returned to an investor is not logged here.
- Free balance = sum of the log + active confidential profits; its Cash and Bank balances include confidential profit too, never as a separate figure. It never goes below 0: deposits aside, any write that would do that is blocked with "Not enough company capital: available X, this needs Y."
- The owner accepts (2026-12-24) that confidential profit can be worked out here by subtracting deposits, withdrawals and net return from the total. No card, line or label shows that gap.
- The log is append-only. A changed or deleted source posts a `reversal` row, then a new row if an amount remains.
- Only manual deposits, withdrawals and transfers can be reversed here, once. Correct other rows on their own screen.
- Salary withdrawal needs "paid to"; reason or source "other" needs a note.
- Balance after in the log is the free balance (cash + bank) at that moment, including confidential profit, so two rows may not add up exactly.
- Funding, expense and sale writes lock the car row first; the id of a commission, Park & Sell, receivable/payable or office expense row cannot be changed.
- Cash and Bank (examples B1-B12): every company movement splits into cash + bank that sum to the amount; neither account goes below 0; a transfer moves money between them; cash + bank = free balance.

## Known issues
- No backfill: capital starts at 0, so the first deposit is the opening cash.
- Records that existed before capital: changing the amount posts the whole new amount, not the difference; deleting one posts nothing.
- Changing only a date or label posts no row; the log keeps the old one.
- Soft-deleting a car does not change capital (no screen does it).
- The Transfer and Reverse drawers were opened in the browser check but not saved.
- At 1366 px the log table is wider than the page area, so the Actions column needs a sideways scroll.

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
- 2026-12-22: Position stat cards added (Total capital, In cars, Free balance, Net value, Deposited, Withdrawn, Profit, Loss, Cash, Bank, Net return) via `company_capital_position()` RPC. Profit and Loss show percentage of deposited. Net return card (profit - loss with %) shown when deposited > 0.
- 2026-12-22: position fixed in the database (free and total balance, reversed rows, loss after sale edits, receivables and payables excluded).
- 2026-12-24: Park & Sell income is sold price - owner's money (was final - agreed price); capital entry and position follow it (plan ps-owner-payout). Not run on a real database.
- 2026-12-22: percentages moved to corner badges. Not yet checked in a browser.
- 2026-12-24: merged into the MongoDB version: figures come from `src/server/capital/position.ts` (CP1-CP9).
- 2026-12-24: card amounts shrink with the card, so lakh and crore figures no longer spill over on a phone. Figures, badges and layout checked in a browser on MongoDB (360 px and laptop).
- 2026-12-24: Transfer drawer moved to the shared component; investor money stays out of the log. Not yet checked in a browser.
- 2026-12-24: source links dark with red underline, 44px on phone. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; company capital deposit saved end-to-end at phone size (WebKit); withdraw saved with its confirm at 1440px; transfer and reverse drawers opened and closed with Esc, not saved.
- 2026-12-25: "Net value" card removed: it always equalled total capital (plan remove-net-value). Checked in a browser on a local test database.
- 2026-12-25: holding charges: a company receipt adds capital (not profit); an investor receipt is not logged here. Checked in a browser on a throwaway test database.
- 2026-12-31: "Create statement" button added (monthly or yearly business statement). Checked in a browser on a throwaway test database.
