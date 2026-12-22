# Investors list
**Route:** `/investors`
**Files:** `src/app/(protected)/investors/{page,investors-list}.tsx`, `src/server/investors/{actions,service}.ts`

## Today
List (cards on phone, table on laptop): free balance, in cars, net value; "Negative balance" badge. "Add investor" drawer: name, phone, notes, initial investment (blank means none).

## Data
MongoDB via `src/server/investors`: `positions` (page, through `ownerRead`), `createInvestor` action (`create`).

## Rules
- Total capital = deposits - withdrawals + profit - loss. In cars = contributions + expenses on unsold cars. Free = total - in cars. All derived, never stored.

## Known issues
- No way to edit or remove an investor (no service function).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: drawer, commas, IST date, text badge for negative balance.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
- 2026-12-22: MongoDB port step 8: screen moved to server read and action (not run in a browser).
