# Receivables and payables
**Route:** `/receivables-payables`
**Files:** `src/app/(protected)/receivables-payables/{page,rp-list}.tsx`

## Today
Totals to receive and pay, two lists (cards on phone), open entries first, overdue highlighted. Add/edit in a drawer. Mark settled, Reopen and Delete behind a confirm.

## Data
`receivables_payables` (direct writes; delete sets `deleted_at`), `company_items_summary()`.

## Rules
Entered by hand, separate from investor balances, no installments.
- Settling moves [company capital](capital.md): a receivable adds, a payable subtracts. Reopening or deleting a settled entry reverses it. A change that would take capital below 0 is blocked and the message shows.
- Mark settled opens a drawer with a Cash + Bank split (empty = all cash). Editing a settled row takes the split again; changing the amount needs it retyped or "All cash".

## Known issues
- None known.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: reopen and delete, confirms, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on settle and settled-row edit.
