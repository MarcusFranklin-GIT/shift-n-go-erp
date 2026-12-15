# Investor detail
**Route:** `/investors/[id]`
**Files:** `src/app/(protected)/investors/[id]/{page,investor-detail}.tsx`, `investors/money-movement-drawer.tsx`

## Today
Name and phone, tiles (total capital, in cars, free, net value, deposited, withdrawn, profit, loss), negative balance warning, Deposit and Withdraw drawers with date and note, history with car reg no. Withdraw is checked against the free balance and confirmed in a dialog naming the amount.

## Data
`parties`, `investor_position()`, `ledger_entries`, `record_investor_deposit()`, `record_investor_withdrawal()`.

## Rules
- Withdraw at most the free balance (row locked). Deposit any positive amount.
- Ledger is append-only.

## Known issues
- No list of the cars they are in, no Month/Year/All-time report tab (`investor_report()` is only used for statement totals), no statements list.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: date field, withdrawal confirm, history shows reg no instead of ids.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
