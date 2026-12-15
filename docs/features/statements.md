# Statements list
**Route:** `/statements`
**Files:** `src/app/(protected)/statements/{page,statements-list,statement-drawer,approve-button,status-badge}`

## Today
List of statements (investor, period, status, closing balance), View, Approve (confirm dialog naming the closing balance; errors shown). "New statement" drawer with quick periods (IST). "Record payout" drawer: investors with free balance, limit shown and checked, confirm dialog.

## Data
`statements`, `investor_positions()`, `investor_report()` (draft closing), `create_statement()`, `approve_statement()`, `record_investor_withdrawal()`.

## Rules
- Owner approves each statement; approved ones are frozen.
- A payout is a withdrawal and is limited to the free balance.

## Known issues
- A draft cannot be deleted (no SQL function).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: dropped `record_payout()`, which skipped the free-balance rule.
- 2026-12-14: fixed payout balance, approve confirm and errors, period dates.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
