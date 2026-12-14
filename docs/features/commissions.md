# Commissions
**Route:** `/commissions` (a bottom tab)
**Files:** `src/app/(protected)/commissions/{page,commissions-list}.tsx`

## Today
Total, list (cards on phone, table at lg+) of date, type, description, amount. Add and edit in a drawer; delete behind a confirm. Types: car deal buyer, car deal seller, loan.

## Data
`commissions` (direct insert/update; delete sets `deleted_at`), `company_items_summary()`.

## Rules
Company only, recorded when received, no investor split.

## Known issues
- No car link in the form (`car_id` is never set).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: delete with confirm, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
