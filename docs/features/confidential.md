# Confidential profit
**Route:** `/confidential`
**Files:** `src/app/(protected)/confidential/{page,confidential-list}.tsx`

## Today
Total, list (date, car, note, amount), add (optional car), remove.

## Data
`private.confidential_profits` through `record_confidential_profit()`, `list_confidential_profits()`, `remove_confidential_profit()`, `company_earnings_private()`.

## Rules
- Never on car, investor or statement screens, and never in `ledger_entries` or the capital log.
- Active amounts count in the [company capital](capital.md) total on Home and `/capital` (one number, no breakdown).
- Removing one is blocked if the total would go below 0; the message shows inline.

## Known issues
- Amounts are not masked with a reveal (design README requires it).
- Remove has no confirm. Add errors are ignored.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: active amounts count in the company capital total; removal can be blocked.
