# Cars list
**Route:** `/cars`
**Files:** `src/app/(protected)/cars/{page,cars-list,add-car-form,load-add-car}`

## Today
Non-deleted cars, newest first (cards on phone, table on laptop): car, reg no, funded by, status, purchase price. "Add car" opens the add-car drawer. Empty, loading and error states.

## Data
`cars`; for the drawer the company party and `investors_with_free_balance()`; `create_car()`.

## Rules
- `cars.kind` comes from the funding at creation (`company_owned` or `investor_funded`).
- `Sold` is set only by the sale functions.

## Known issues
- No status filter, cost so far, days in stock or photo placeholder (fix-plan section 5).
- No screen can set a stock car to Reserved or Unavailable.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: shared components; Add car opens in a drawer.
