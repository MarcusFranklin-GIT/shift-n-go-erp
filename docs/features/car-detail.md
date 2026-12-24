# Car detail (capital and expenses)
**Route:** `/cars/[id]`
**Files:** `src/app/(protected)/cars/[id]/{page,car-detail,contributions-section,expenses-section,money-entry}`
Sale section: [car-sale.md](car-sale.md).

## Today
- Shared card, table, field and drawer look.
- Tiles: purchase price, expected price (shown as none when blank), total cost, purchase date; status chip.
- "Capital in this car" per party.
- Contributions and expenses: add, edit and remove in drawers (remove asks first and names the amount). Hidden once sold.
- Edit changes amount (contribution) or amount, category and note (expense); party and date are fixed.

## Data
MongoDB, via `src/server/cars/`: `carPage` through `ownerRead` (car, contributions, expenses, capital summary, total cost, company, investors with free balance, sale and its current shares). Writes are the Server Actions in `actions.ts` (add, update and remove for contributions and expenses).

## Rules
- Car cost = purchase price funding + expenses.
- Investor money in (contribution or expense) needs enough free balance. The expense "Paid by" list offers only the company and investors who already have money in this car and a free balance above 0. That is a form limit, not a rule: the server accepts any investor with enough free balance. Contributions can come from any investor.
- Company money in (contribution or expense) lowers [company capital](capital.md) and is blocked if there is not enough. Removing it gives it back. Investor money is never logged.
- A blocked or failed save shows the message and keeps the drawer open.
- Company and investor contributions and expenses take a Cash + Bank split on add and edit (empty = all cash). An investor's cash or bank cannot go below 0 while free balance is 0 or more; removing money only gives it back. An old row with no split counts as all bank; changing its amount needs the split typed again.
- Nothing changes on a sold car (write gateway); purchase price never changes.
- Never show confidential profit here.
- Every car write locks the car, then the party, then company capital, so parallel writes cannot spend the same money twice.

## Known issues
- Adding, editing or removing a contribution can leave funding different from the purchase price; business rule to confirm.
- Removing an expense does not recompute `cars.kind`.
- No tabs (Funding / Expenses / Sale / Documents) as fix-plan section 5 describes; no editing of car details.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: edit/remove for contributions and expenses; total cost from SQL; drawers, commas, IST dates.
- 2026-12-14: company funding and expenses move company capital; inline errors; commas accepted.
- 2026-12-15: company contributions and expenses take a Cash + Bank split. Not yet checked in a browser.
- 2026-12-22: MongoDB port step 10: reads and writes moved to the server; total cost comes from the service. Not checked in a browser.
- 2026-12-22: MongoDB port step 9: contributions, expenses, capital summary and car page service; same rules and error messages.
- 2026-12-22: Expense "Paid by" dropdown now shows only the company and investors who have capital in this car (filtered from the capital summary). Contributions still accept any investor.
- 2026-12-24: "Listed price" tile renamed "Expected price" (plan ps-owner-payout).
- 2026-12-24: merged into the MongoDB version; the "Paid by" limit is on the form only.
- 2026-12-24: capital summary and the "Paid by" list checked in a browser on MongoDB.
- 2026-12-24: investor contributions and expenses take a Cash + Bank split; old rows count as all bank. Not yet checked in a browser.
- 2026-12-24: shared card, table, field and drawer look. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; car expense saved end-to-end at phone size (WebKit); add/edit drawers and remove confirm opened and closed with Esc.
