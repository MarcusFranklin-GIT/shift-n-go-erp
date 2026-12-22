# Add car
**Route:** `/cars/new`
**Files:** `src/app/(protected)/cars/{add-car-form,load-add-car}`, `cars/new/page.tsx`

## Today
- One form, used by the drawer on `/cars` and the `/cars/new` page: reg no, year, make, model, purchase price, listed price, purchase date (IST today).
- The company amount follows what investors do not cover until it is typed; "Fill the remainder" restores that.
- Investor rows list investors with free balance.
- Shows what is left or over (whole paise). Amounts accept Indian commas; invalid text is rejected. Opens the new car after saving.

## Data
MongoDB, via `src/server/cars/`: `addCarData` through `ownerRead`; `createCar` Server Action (`actions.ts`: zod-checked, typed rupee text parsed on the server, blank text stored as nothing).

## Rules
- Funding must equal the purchase price exactly.
- An investor cannot fund more than their free balance (the service locks and checks).
- No profit% or loss% fields.
- MongoDB port: a party, the company included, has at most one funding row (W17).
- The company amount lowers [company capital](capital.md); the car is not created if there is not enough, and the message shows by the submit button.
- The company row has a Cash + Bank split (empty = all cash); investor rows have none.

## Known issues
- An investor row can be typed above that investor's free balance; only the server check reports it.
- main/Supabase only: a party listed in two funding rows can exceed its free balance (the SQL checks row by row). Fixed on the MongoDB port; the form never repeats a party.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: fixed commas, float totals, company pre-fill and labels.
- 2026-12-14: company funding lowers company capital; inline errors; commas accepted.
- 2026-12-15: company funding takes a Cash + Bank split. Not yet checked in a browser.
- 2026-12-22: MongoDB port step 10: create goes through a Server Action. Not checked in a browser.
- 2026-12-22: MongoDB port step 9: car service (`src/server/cars/service.ts`), tested on MongoDB.
- 2026-12-22: MongoDB port: the car service rejects a party listed twice in the funding (W17).
