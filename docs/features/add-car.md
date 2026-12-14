# Add car
**Route:** `/cars/new`
**Files:** `src/app/(protected)/cars/new/{page,new-car-form}.tsx`

## Today
- Car details: reg no, year, make, model, purchase price, listed price, purchase date.
- Funding: a company row (with "Fill remaining") plus any number of investor rows. Investor dropdown shows only investors with free balance, with the amount.
- Shows funded total and what is left or over. Opens the new car after saving.

## Data
`investors_with_free_balance()`, company row from `parties`, `create_car(p_car, p_funding)`.

## Rules
- Funding must equal the purchase price exactly.
- An investor cannot fund more than their free balance (database locks and checks).
- No profit% or loss% fields.
- The company row lowers [company capital](capital.md); the car is not created if there is not enough, and the message shows inline.
- The company row has a Cash + Bank split (empty = all cash); investor rows have none.

## Known issues
- Funded and remaining totals are float sums in JavaScript, so paise can show a false mismatch.
- Company is not pre-filled with the remainder; the button must be tapped.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: company funding lowers company capital; inline errors; commas accepted.
- 2026-12-15: company funding takes a Cash + Bank split. Not yet checked in a browser.
