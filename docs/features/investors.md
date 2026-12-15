# Investors list
**Route:** `/investors`
**Files:** `src/app/(protected)/investors/{page,investors-list}.tsx`

## Today
List with free balance, money in cars and net value; warning icon when free balance is negative. "Add investor" dialog: name, phone, notes, initial investment. Amounts accept Indian grouping; bad or negative input shows an error and nothing is sent.

## Data
`investor_positions()`, `create_investor()`.

## Rules
- Total capital = deposits - withdrawals + profit - loss. In cars = contributions + expenses on unsold cars. Free = total - in cars. All derived, never stored.

## Known issues
- No way to edit or remove an investor.
- Negative balance is marked only by an icon with no text label.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-15: initial amount checked with `parseAmount`; dated with India's date.
