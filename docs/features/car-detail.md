# Car detail (capital and expenses)
**Route:** `/cars/[id]`
**Files:** `src/app/(protected)/cars/[id]/{page,car-detail}.tsx`
Sale section: [car-sale.md](car-sale.md).

## Today
- Tiles: purchase price, listed price, total cost, purchase date; status chip.
- "Capital in this car" per party (contributions + expenses).
- Contributions list and add dialog (hidden once sold).
- Expenses list and add dialog (category, paid by, amount, date, note; no adding once sold).

## Data
`cars`, `car_contributions`, `car_expenses`, `car_sales`, `ledger_entries` (excluding `confidential`), `car_capital_summary()`, `investors_with_free_balance()`, `add_car_contribution()`, `add_car_expense()`.

## Rules
- Car cost = purchase price funding + expenses.
- Investor money in (contribution or expense) needs enough free balance.
- Company money in (contribution or expense) lowers [company capital](capital.md) and is blocked if there is not enough. Removing it gives it back. Investor money is never logged.
- Company contributions and company-paid expenses take a Cash + Bank split on add only (empty = all cash). Their split is not editable, since they have no edit screen.
- A blocked or failed save shows the message and keeps the dialog open.
- Nothing changes on a sold car (triggers); purchase price never changes.
- Never show confidential profit here.

## Known issues
- No edit or remove for contributions or expenses, though `update_/remove_car_*` functions exist.
- "Add contribution" can push funding above the purchase price; check whether that is wanted.
- Total cost is summed in JavaScript.
- No tabs (Funding / Expenses / Sale / Documents) as fix-plan section 5 describes.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: company funding and expenses move company capital; inline errors; commas accepted.
- 2026-12-15: company contributions and expenses take a Cash + Bank split on add. Not yet checked in a browser.
