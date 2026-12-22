# Add car
**Route:** `/cars/new`
**Files:** `src/app/(protected)/cars/{add-car-form,load-add-car}`, `cars/new/page.tsx`

## Today
- One form, used by the drawer on `/cars` and the `/cars/new` page: reg no, year, make, model, purchase price, listed price, purchase date (IST today).
- The company amount follows what investors do not cover until it is typed; "Fill the remainder" restores that.
- Investor rows list investors with free balance.
- Shows what is left or over (whole paise). Amounts accept Indian commas; invalid text is rejected. Opens the new car after saving.

## Data
`investors_with_free_balance()`, company row from `parties`, `create_car(p_car, p_funding)`.

## Rules
- Funding must equal the purchase price exactly.
- An investor cannot fund more than their free balance (database locks and checks).
- No profit% or loss% fields.
- The company amount lowers [company capital](capital.md); the car is not created if there is not enough, and the message shows by the submit button.
- The company row has a Cash + Bank split (empty = all cash); investor rows have none.
- Each investor row has a "Use full balance" button that fills their entire free balance; hidden when the typed amount already equals the balance (commas allowed), disabled when the balance is zero or negative.

## Known issues
- An investor row can be typed above that investor's free balance; only the database check reports it.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: fixed commas, float totals, company pre-fill and labels.
- 2026-12-14: company funding lowers company capital; inline errors; commas accepted.
- 2026-12-15: company funding takes a Cash + Bank split. Not yet checked in a browser.
- 2026-12-22: "Use full balance" button added to each investor row, fills the investor's entire free balance as their contribution amount.
- 2026-12-22: fixed the button filling 1/100th of the balance. Not yet checked in a browser.
