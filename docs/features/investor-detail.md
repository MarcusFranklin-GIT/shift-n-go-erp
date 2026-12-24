# Investor detail
**Route:** `/investors/[id]`
**Files:** `src/app/(protected)/investors/[id]/{page,investor-detail}.tsx`, `investors/money-movement-drawer.tsx`, `src/server/investors/{actions,service}.ts`

## Today
Name and phone, tiles (total capital, in cars, free, net value, deposited, withdrawn, profit, loss, and a full-width net return tile shown when deposited > 0), negative balance warning, Deposit and Withdraw drawers with date and note, history with car reg no. Withdraw is checked against the free balance and confirmed in a dialog naming the amount. Profit, loss and net return have a corner badge with the % of deposited.

## Data
MongoDB via `src/server/investors`: `investor`, `position`, `history` (page, through `ownerRead`), `recordInvestorDeposit` and `recordInvestorWithdrawal` actions. The drawer is also used by `/statements` for payouts.

## Rules
- Withdraw at most the free balance (row locked). Deposit any positive amount.
- Ledger is append-only.

## Known issues
- No list of the cars they are in, no Month/Year/All-time report tab (the statement `report()` is only used for statement totals), no statements list.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: date field, withdrawal confirm, history shows reg no instead of ids.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
- 2026-12-22: MongoDB port step 8: screen moved to server reads and actions (not run in a browser).
- 2026-12-22: Profit and loss cards show percentage of deposited (e.g. "2.1%") as subtitle. Net return, total earnings, total loss row added below main tiles when deposited > 0. Profit card uses success tone, loss card uses danger tone.
- 2026-12-22: percentages are corner badges; "Total earnings" and "Total loss" removed; net return moved into the main grid. Not yet checked in a browser.
- 2026-12-24: merged into the MongoDB version.
- 2026-12-24: tiles and history checked in a browser on MongoDB.
