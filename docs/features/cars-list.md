# Cars list
**Route:** `/cars`
**Files:** `src/app/(protected)/cars/{page,cars-list,add-car-form,load-add-car}`

## Today
Non-deleted cars, newest first (cards on phone, table on laptop): car, reg no, funded by, status, purchase price. "Add car" opens the add-car drawer. Empty, loading and error states. Shared card, table, field and drawer look.

## Data
MongoDB, via `src/server/cars/`: `list` (live cars), `addCarData` (company party, investors with free balance) through `ownerRead`; the drawer saves with the `createCar` Server Action.

## Rules
- `cars.kind` comes from the funding at creation (`company_owned` or `investor_funded`).
- `Sold` is set only by the sale functions.
- Recording a sale marks the car Sold.

## Known issues
- No status filter, cost so far, days in stock or photo placeholder (fix-plan section 5).
- No screen can set a stock car to Reserved or Unavailable.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: shared components; Add car opens in a drawer.
- 2026-12-22: MongoDB port step 10: reads and create moved to the server. Not checked in a browser.
- 2026-12-24: shared card, table, field and drawer look. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; Add car drawer opened, fitted the screen and closed with Esc, not saved.
- 2026-12-24: Add car drawer cleans the registration number to capitals and digits and checks the format (see [add-car.md](add-car.md)). Checked in a browser on a local test database.
