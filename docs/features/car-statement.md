# Car statement
**Route:** `/cars/[id]/statement`
**Files:** `src/app/(protected)/cars/[id]/statement/{page,car-statement}.tsx`, `src/server/car-statement/service.ts`
Opened by "Create statement" on [car detail](car-detail.md).

## Today
- One car over its whole life, on the printable statement sheet, with a Print button and a link back to the car.
- Header: car name, registration number, "As of" today, and "In stock" (any unsold car) or "Sold".
- Figures: buying price, purchase date, paid towards buying price, total expenses, total cost.
- Holding charge (only if the car has one): amount, from whom, and when and by whom it was received, or "Not received yet".
- Sale (sold cars only): sale price, date, buyer (dash when blank), and the figure labelled "Profit" or "Loss".
- "Who paid what": each party's money towards the price, expenses paid and total paid; on a sold car also their share, with the word "Profit" or "Loss".
- Every expense, oldest first: date, category, who paid, note, amount.
- An unknown car shows not found. Loading and error states are the app's shared ones.

## Data
MongoDB: `forCar(reader, carId)` through `ownerRead`. Read live; nothing is stored or written. All totals come from the service.

## Rules
- No confidential profit.
- No profit or loss percentage.
- An unsold car shows no sale figures.
- Totals are never worked out in the browser.

## Known issues
- No seller details yet.
- "Paid towards buying price" can differ from the buying price if a contribution was added, edited or removed (see [car detail](car-detail.md)).

## Change log
- 2026-12-31: added (plan statements-in-place). Checked in a browser on a throwaway test database (360px and 1440px, A4 print to PDF in a Chromium browser).
