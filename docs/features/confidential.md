# Confidential profit
**Route:** `/confidential`
**Files:** `src/app/(protected)/confidential/{page,confidential-list}.tsx`

## Today
Total and list (date, car, note, amount). Amounts are hidden until "Show amounts"; hidden again on every visit. Add (optional car) in a drawer, remove behind a confirm (the amount is named only when revealed).

## Data
`private.confidential_profits` through `record_confidential_profit()`, `list_confidential_profits()`, `remove_confidential_profit()`, `company_earnings_private()`.

## Rules
- Never on car, investor or statement screens.
- Active amounts count in the [company capital](capital.md) total on Home and `/capital` (one number, no breakdown). Never in `ledger_entries` or the capital log.
- Removing one is blocked if the total would go below 0; the message shows in the confirm.

## Known issues
- None known.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: masked amounts with reveal, remove confirm, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
