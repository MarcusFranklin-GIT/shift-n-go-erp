# Confidential profit
**Route:** `/confidential`
**Files:** `src/app/(protected)/confidential/{page,confidential-list}.tsx`

## Today
Total and list (date, car, note, amount). Amounts are hidden until "Show amounts"; hidden again on every visit. Add (optional car) in a drawer, remove behind a confirm (the amount is named only when revealed).

## Data
`private.confidential_profits` through `record_confidential_profit()`, `list_confidential_profits()`, `remove_confidential_profit()`, `company_earnings_private()`.

## Rules
- Never on car, investor, statement or Home screens, and never in `ledger_entries`.

## Known issues
- None known.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: masked amounts with reveal, remove confirm, shared components, IST dates, comma-safe amounts, load and save errors shown.
