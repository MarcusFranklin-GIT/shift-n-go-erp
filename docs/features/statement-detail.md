# Statement detail and print
**Route:** `/statements/[id]`
**Files:** `src/app/(protected)/statements/[id]/{page,statement-detail}.tsx`

## Today
Investor, period, status, opening and closing balance, rows with running balance, Approve (drafts, with confirm), Print (browser print, table layout).

## Data
Approved: `statement_lines` + totals on `statements`. Draft: live `ledger_entries` for the period, opening and closing from `investor_report()`. `approve_statement()`.

## Rules
- An approved statement renders only from the snapshot.
- Edits to old sales appear as adjustments (rows dated the edit day) in the statement covering that day.
- No confidential profit.

## Known issues
- Edited sales show as reversal rows labelled "Adjustment" plus new rows, not one net line (W9).
- No PDF file or storage; print only.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sale edits now land in the period of the edit (database fix); draft opening balance confirmed as a UI bug.
- 2026-12-14: drafts now include the opening balance; reversal rows labelled.
