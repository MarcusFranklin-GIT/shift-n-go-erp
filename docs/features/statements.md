# Statements list
**Route:** `/statements`
**Files:** `src/app/(protected)/statements/{page,statements-list}.tsx`

## Today
Table of statements (investor, period, draft/approved), View, Approve. "New statement" with quick periods (last month, last year, year to date). "Record payout" dialog (amount accepts Indian grouping; bad input shows an error).

## Data
`statements`, `parties`, `investor_balances()`, `create_statement()`, `approve_statement()`, `record_investor_withdrawal()`.

## Rules
- Owner approves each statement; approved ones are frozen.
- A payout is a withdrawal and is limited to the free balance.

## Known issues
- Payout dialog shows total capital as "Balance", not the free balance the database enforces.
- Old `record_payout()` is still executable and checks only total capital, so calling it directly skips the free-balance rule. It should be dropped.
- Approve has no confirm and ignores errors.
- Quick periods are built with local dates but "year to date" ends on a UTC date.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-15: payout amount checked with `parseAmount`; payout date defaults to India's date.
