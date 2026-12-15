# Car sale and profit split
**Route:** `/cars/[id]` (Sale section)
**Files:** `src/app/(protected)/cars/[id]/car-detail.tsx` (`SaleSection`, `RecordSaleSection`, `SaleForm`)

## Today
- "Record sale" dialog: sale price, buyer, date, live cost and profit/loss, one share field per party, investors first. The company's share fills in the remainder and is read-only; a blank investor share counts as 0. With no company money in the car, every share is typed. Confirm is enabled once the exact shares to be sent pass the preview. Split logic: `src/lib/sale-shares.ts` (whole paise).
- After sale: sale price, date, buyer, version, ledger "Distribution", "Edit sale".

## Data
`preview_car_sale()`, `record_car_sale()`, `edit_car_sale()`; writes `car_sales`, `car_sale_shares`, `ledger_entries`.

## Rules (examples W2-W7, W9 in `docs/worked-examples.md`)
- Result = sale price - cost. Shares are typed, each between 0 and |result|, summing exactly to it.
- Only parties with money in the car get a share; a company-only car needs no typing.
- Block if any investor's total capital would drop below zero; warn if free balance goes negative.
- [Company capital](capital.md) gets back the company money in the car plus its profit share (minus its loss share), dated `sold_on`. An edit posts a `reversal` and a new row. A sale or edit that would take capital below 0 is blocked when the transaction commits; the dialog stays open with the message.
- Edits add reversing rows **dated the edit day**, then new rows. Ledger rows are never changed.
- The company return (its contributions and expenses plus its profit share, or minus its loss share) is shown from the preview as "Company gets back ₹X" or "Company pays ₹X". When it is not 0, the Cash and Bank split is typed; when it is 0, no split is sent. Edit prefills the stored split.

## Known issues
- The preview does not warn that a sale or edit will be blocked for company capital; the block appears only on confirm.
- **High: reversal dates are wrong.** `edit_car_sale` dates reversing rows with the original row's date and new rows with `sold_on`, so no adjustment appears in the next statement (breaks W9).
- **High: edit checks double count.** `edit_car_sale` runs the preview before reversing the old rows, so loss blocks and warnings include the old shares; the edit form's preview does the same.
- Each edit reverses all earlier rows for the sale (net is right, history gets noisy).
- Edit form does not prefill the old shares.
- No confirm dialog naming the amounts.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sale and edit post to company capital; inline errors; commas accepted.
- 2026-12-15: company return split into Cash and Bank on record and edit; preview shows the company return. Not yet checked in a browser.
- 2026-12-15: fixed disabled Confirm; company share fills in; shares over the total show an error.
