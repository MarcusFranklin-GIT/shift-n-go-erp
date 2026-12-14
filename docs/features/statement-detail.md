# Statement detail and print
**Route:** `/statements/[id]`
**Files:** `src/app/(protected)/statements/[id]/{page,statement-detail}.tsx`

## Today
Investor, period, status, rows with running balance, closing balance, Approve (drafts), Print (browser print).

## Data
Approved: `statement_lines` + totals on `statements`. Draft: live `ledger_entries` for the period. `approve_statement()`.

## Rules
- An approved statement renders only from the snapshot.
- Edits to old sales appear as adjustments in the next statement.
- No confidential profit.

## Known issues
- **Drafts start at 0.** Draft view ignores the opening balance, so running and closing balances are wrong until approved.
- No "Adjustment" label for edited sales (also see car-sale.md, reversal dates).
- No PDF file or storage; print only.

## Change log
- 2026-12-14: written from the code (read, not run).
