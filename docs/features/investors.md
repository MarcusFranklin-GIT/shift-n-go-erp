# Investors list
**Route:** `/investors`
**Files:** `src/app/(protected)/investors/{page,investors-list}.tsx`

## Today
Summary stat cards at top (total deposited, net return, total profit, total loss; the last three with a corner % badge) when investors exist. List (cards on phone, table on laptop): profit and loss with % badges, free balance, in cars, net value; "Negative balance" badge. "Add investor" drawer: name, phone, notes, initial investment (blank means none). Percentages are of deposited amount per investor (individual) or across all investors (summary).

## Data
`investor_positions()`, `create_investor()`. `investor_totals()` (summary cards: deposited, profit, loss, net return over all investors).

## Rules
- Total capital = deposits - withdrawals + profit - loss. In cars = contributions + expenses on unsold cars. Free = total - in cars. All derived, never stored.

## Known issues
- No way to edit or remove an investor (no SQL function).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: drawer, commas, IST date, text badge for negative balance.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
- 2026-12-22: Summary stat cards added (total deposited, net return, total profit, total loss — all with % of deposited). Profit and loss columns added to investor table with per-investor percentages.
- 2026-12-22: `investor_totals()` added in the database.
- 2026-12-22: summary cards read `investor_totals()`; percentages are corner badges. Not yet checked in a browser.
