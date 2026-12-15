# Park and Sell
**Route:** `/park-sell`
**Files:** `src/app/(protected)/park-sell/{page,park-sell-list}.tsx`

## Today
Income total, list (cards on phone, table at lg+): owner, phone, owner price, listed price, status, final price, income. Add/edit in a drawer. Reserve, Unreserve, Mark unavailable, Relist directly; Sell (drawer, then a confirm naming price and income) and Cancel sale (confirm). A final price below the owner's price is warned, not blocked.

## Data
`ps_cars` (direct insert/update), `record_ps_sale()`, `cancel_ps_sale()`, `company_items_summary()`.

## Rules
- Not stock and not an investment. Income = final price - owner's price, only when Sold.
- Statuses: Available, Reserved, Sold, Unavailable.
- The income of a Sold car is added to [company capital](capital.md). Cancelling the sale reverses it and is blocked if the money is already spent.
- The sell drawer takes a Cash + Bank split of the income (empty = all cash), repeated in the confirm.

## Known issues
- Records no car details (make, model, reg no), so two cars from one owner look identical; needs new columns.
- Sold status can also be set by a direct table update; only the UI uses the functions.
- Sale date is always the database's current (UTC) date; `record_ps_sale` takes no date.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sale and cancel confirms, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on sale.
