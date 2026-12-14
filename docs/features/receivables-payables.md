# Receivables and payables
**Route:** `/receivables-payables`
**Files:** `src/app/(protected)/receivables-payables/{page,rp-list}.tsx`

## Today
Totals to receive and pay, two lists (cards on phone), open entries first, overdue highlighted. Add/edit in a drawer. Mark settled, Reopen and Delete behind a confirm.

## Data
`receivables_payables` (direct writes; delete sets `deleted_at`), `company_items_summary()`.

## Rules
Entered by hand, separate from investor balances, no installments.

## Known issues
- None known.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: reopen and delete, confirms, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
