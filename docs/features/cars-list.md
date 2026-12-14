# Cars list
**Route:** `/cars`
**Files:** `src/app/(protected)/cars/{page,cars-list}.tsx`

## Today
Card grid of non-deleted cars, newest first: year/make/model, reg no, status chip, Company or Investor, purchase price. "Add car" button. Empty state.

## Data
Select from `cars`.

## Rules
- `cars.kind` comes from the funding at creation (`company_owned` or `investor_funded`).
- `Sold` is set only by the sale functions.

## Known issues
- No status filter, cost so far, days in stock or photo placeholder (fix-plan section 5).
- No screen can set a stock car to Reserved or Unavailable.

## Change log
- 2026-12-14: written from the code (read, not run).
