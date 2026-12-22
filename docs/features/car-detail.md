# Car detail (capital and expenses)
**Route:** `/cars/[id]`
**Files:** `src/app/(protected)/cars/[id]/{page,car-detail,contributions-section,expenses-section,money-entry}`
Sale section: [car-sale.md](car-sale.md).

## Today
- Tiles: purchase price, listed price, total cost, purchase date; status chip.
- "Capital in this car" per party.
- Contributions and expenses: add, edit and remove in drawers (remove asks first and names the amount). Hidden once sold.
- Edit changes amount (contribution) or amount, category and note (expense); party and date are fixed.

## Data
`cars`, `car_contributions`, `car_expenses`, `car_sales`, `car_sale_shares`, `ledger_entries` (excluding `confidential`), `car_capital_summary()`, `preview_car_sale()` (total cost), `investors_with_free_balance()`, `add_/update_/remove_car_contribution()`, `add_/update_/remove_car_expense()`.

## Rules
- Car cost = purchase price funding + expenses.
- Investor money in (contribution or expense) needs enough free balance. Expenses can only be paid by investors who have capital in this car; contributions can come from any investor.
- Company money in (contribution or expense) lowers [company capital](capital.md) and is blocked if there is not enough. Removing it gives it back. Investor money is never logged.
- A blocked or failed save shows the message and keeps the drawer open.
- Company contributions and company-paid expenses take a Cash + Bank split on add and edit (empty = all cash).
- Nothing changes on a sold car (triggers); purchase price never changes.
- Never show confidential profit here.

## Known issues
- Adding, editing or removing a contribution can leave funding different from the purchase price; business rule to confirm.
- `remove_car_expense` does not recompute `cars.kind` (database).
- No tabs (Funding / Expenses / Sale / Documents) as fix-plan section 5 describes; no editing of car details.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: edit/remove for contributions and expenses; total cost from SQL; drawers, commas, IST dates.
- 2026-12-14: company funding and expenses move company capital; inline errors; commas accepted.
- 2026-12-15: company contributions and expenses take a Cash + Bank split. Not yet checked in a browser.
- 2026-12-22: Expense "Paid by" dropdown now shows only the company and investors who have capital in this car (filtered via `car_capital_summary`). Contributions still accept any investor.
