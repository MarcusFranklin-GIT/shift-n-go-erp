# Investor detail
**Route:** `/investors/[id]`
**Files:** `src/app/(protected)/investors/[id]/{page,investor-detail}.tsx`

## Today
Name and phone, tiles (total capital, in cars, free, net value, deposited, withdrawn, profit, loss), negative balance warning, Deposit and Withdraw dialogs, ledger history. Amounts accept Indian grouping; bad input shows an error.

## Data
`parties`, `investor_position()`, `ledger_entries`, `record_investor_deposit()`, `record_investor_withdrawal()`.

## Rules
- Withdraw at most the free balance (row locked). Deposit any positive amount.
- Ledger is append-only.

## Known issues
- No list of the cars they are in, no Month/Year/All-time report tab (`investor_report()` exists but no screen calls it), no statements list.
- Deposit and withdrawal are always dated today; no date field.
- No confirm step for withdrawal.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-15: amounts checked with `parseAmount`; dated with India's date.
