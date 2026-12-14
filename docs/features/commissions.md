# Commissions
**Route:** `/commissions` (the "Money" bottom tab)
**Files:** `src/app/(protected)/commissions/{page,commissions-list}.tsx`

## Today
Total, table (date, type, description, amount), add and edit. Types: car deal buyer, car deal seller, loan.

## Data
`commissions` (direct insert/update), `company_items_summary()`.

## Rules
- Company only, recorded when received, no investor split.
- The amount is added to [company capital](capital.md). Lowering it posts a `reversal` and a new row, and is blocked if capital is not enough.
- Add and edit take a Cash + Bank split (empty = all cash). Changing the amount needs the split retyped or "All cash".
- A failed save shows the message and keeps the dialog open.

## Known issues
- No delete. No car link in the form. Wide table on phones.
- Changing only the date or description leaves the capital log row with the old values.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: commissions post to company capital; inline errors; commas accepted.
- 2026-12-15: commissions take a Cash + Bank split on add and edit. Not yet checked in a browser.
