# Park and Sell
**Route:** `/park-sell`
**Files:** `src/app/(protected)/park-sell/{page,park-sell-list}.tsx`, `src/server/park-sell/{service,actions}.ts`

## Today
Income total, list (cards on phone, table at lg+): owner, phone, owner price, listed price, status, final price, income. Add/edit in a drawer. Reserve, Unreserve, Mark unavailable, Relist directly; Sell (drawer, then a confirm naming price and income) and Cancel sale (confirm). A final price below the owner's price is warned, not blocked.

## Data
MongoDB `ps_cars`. Page: `list` and `income` through `ownerRead`. Writes: `savePsCar`, `setPsCarStatus`, `recordPsSale`, `cancelPsSale` (owner actions, one transaction each, through the write gateway). Home still reads Supabase until it is ported, so its Park & Sell numbers will not match.

## Rules
- Not stock and not an investment. Income = final price - owner's price, only when Sold.
- Statuses: Available, Reserved, Sold, Unavailable.
- The income of a Sold car is added to [company capital](capital.md). Cancelling the sale reverses it and is blocked if the money is already spent.
- The sell drawer takes a Cash + Bank split of the income (empty = all cash), repeated in the confirm.
- Only Available or Reserved cars can be sold, only Sold cars cancelled. Status buttons never set or clear Sold, and do nothing if the car's status changed meanwhile.
- The sale is dated today in India; so is the reversal on cancel.
- A final price below the owner's price lowers company capital, and is blocked if capital is not enough.

## Known issues
- Records no car details (make, model, reg no), so two cars from one owner look identical; needs new columns.
- The sale date cannot be chosen; it is always today.
- The server allows editing a Sold car (the screen offers no Edit button for it).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sale and cancel confirms, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on sale.
- 2026-12-22: moved to MongoDB; sale and reversal dates are India time (was UTC).
