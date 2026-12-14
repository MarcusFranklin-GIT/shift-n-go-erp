# Park and Sell
**Route:** `/park-sell`
**Files:** `src/app/(protected)/park-sell/{page,park-sell-list}.tsx`

## Today
Table: owner, phone, owner price, listed price, status, final price, income. Add/edit car; Reserve, Unreserve, Sell, Unavailable, Relist, Cancel sale.

## Data
`ps_cars` (direct insert/update), `record_ps_sale()`, `cancel_ps_sale()`, `company_items_summary()`.

## Rules
- Not stock and not an investment. Income = final price - owner's price, only when Sold.
- Statuses: Available, Reserved, Sold, Unavailable.
- The income of a Sold car is added to [company capital](capital.md). Cancelling the sale reverses it and is blocked if the money is already spent. The sell dialog takes a Cash + Bank split of the income (empty = all cash).
- A failed save, sale or cancel shows the message and keeps the dialog open.

## Known issues
- Records no car details (make, model, reg no), so two cars from one owner look identical.
- Sold status can also be set by a direct table update; only the UI uses the functions.
- Cancel sale has no confirm. Sale date is always today.
- Wide table on phones.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sales post to company capital; inline errors; commas accepted.
- 2026-12-15: sell dialog takes a Cash + Bank split. Not yet checked in a browser.
