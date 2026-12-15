# Investors list
**Route:** `/investors`
**Files:** `src/app/(protected)/investors/{page,investors-list}.tsx`

## Today
List (cards on phone, table on laptop): free balance, in cars, net value; "Negative balance" badge. "Add investor" drawer: name, phone, notes, initial investment (blank means none).

## Data
`investor_positions()`, `create_investor()`.

## Rules
- Total capital = deposits - withdrawals + profit - loss. In cars = contributions + expenses on unsold cars. Free = total - in cars. All derived, never stored.

## Known issues
- No way to edit or remove an investor (no SQL function).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: drawer, commas, IST date, text badge for negative balance.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
