# Car detail (capital and expenses)
**Route:** `/cars/[id]`
**Files:** `src/app/(protected)/cars/[id]/{page,car-detail,contributions-section,expenses-section,money-entry}`
Sale section: [car-sale.md](car-sale.md). Statement: [car-statement.md](car-statement.md).

## Today
- "Create statement" in the header opens the car's [statement](car-statement.md).
- Shared card, table, field and drawer look.
- Tiles: purchase price, total cost, purchase date; status chip.
- "Capital in this car" per party.
- Contributions and expenses: add, edit and remove in drawers (remove asks first and names the amount). Hidden once sold.
- Edit changes amount (contribution) or amount, category and note (expense); party and date are fixed.
- "Holding charge ₹5,000, included in cost" section with its state (waiting for sale, ready to receive, received). Add, edit or remove while pending, sold or not. A received charge is changed only after Reopen on the receivables screen.

## Data
MongoDB, via `src/server/cars/`: `carPage` through `ownerRead` (car, contributions, expenses, capital summary, total cost, company, investors with free balance, expense payers, sale and its current shares). Writes are the Server Actions in `actions.ts` (add, update and remove for contributions and expenses).

## Rules
- Car cost = purchase price funding + expenses.
- Investor money in (contribution or expense) needs enough free balance. The expense "Paid by" list offers only the company and investors with a contribution in this car, including those with 0 free; each investor option shows the free amount. The server also refuses an expense from an investor with no contribution in the car (a payer with 0 free still fails the free-balance check). Contributions can come from any investor with free balance.
- Company money in (contribution or expense) lowers [company capital](capital.md) and is blocked if there is not enough. Removing it gives it back. Investor money is never logged.
- A blocked or failed save shows the message and keeps the drawer open.
- Company and investor contributions and expenses take a Cash + Bank split on add and edit (empty = all cash). An investor's cash or bank cannot go below 0 while free balance is 0 or more; removing money only gives it back. An old row with no split counts as all bank; changing its amount needs the split typed again.
- The holding charge is part of the car cost. Adding, changing or removing it does not change the purchase price, funding or the cost, and it can be added to an older car.
- Nothing changes on a sold car (write gateway); purchase price never changes.
- Never show confidential profit here.
- Every car write locks the car, then the party, then company capital, so parallel writes cannot spend the same money twice.

## Known issues
- Adding, editing or removing a contribution can leave funding different from the purchase price; business rule to confirm.
- Removing an expense does not recompute `cars.kind`.
- No tabs (Funding / Expenses / Sale / Documents) as fix-plan section 5 describes; no editing of car details.
- Older cars may show a registration number in another format (saved before the Add car check, e.g. `KA-01` or lowercase); it shows as saved and cannot be edited.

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
- 2026-12-24: "Paid by" lists investors with a contribution in the car (0 free included, expense-only payers excluded); investor options show the free amount.
- 2026-12-24: a Cash and Bank split error on an expense or contribution is also shown by the save button (on a phone it was below the visible part). "Paid by", the refusal and the split error checked in a browser on a local test database.
- 2026-12-25: holding charge section (add, edit, remove while pending). Checked in a browser on a throwaway test database.
- 2026-12-31: "Create statement" button in the header (plan statements-in-place). Checked in a browser on a throwaway test database.
- 2026-12-31: expected price tile removed; three tiles across at lg (plan remove-info-prices). Checked in a browser on a throwaway test database.
