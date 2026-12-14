# Receivables and payables
**Route:** `/receivables-payables`
**Files:** `src/app/(protected)/receivables-payables/{page,rp-list}.tsx`

## Today
Totals to receive and pay, two tables, add/edit, Settle.

## Data
`receivables_payables` (direct writes), `company_items_summary()`.

## Rules
- Entered by hand, separate from investor balances, no installments.
- Settling moves [company capital](capital.md): a receivable adds, a payable subtracts and is blocked if there is not enough.
- A failed save or settle shows the message.

## Known issues
- No delete or unsettle. Settle has no confirm.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: settling posts to company capital; inline errors; commas accepted.
