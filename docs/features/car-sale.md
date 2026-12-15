# Car sale and profit split
**Route:** `/cars/[id]` (Sale section)
**Files:** `src/app/(protected)/cars/[id]/car-detail.tsx` (`SaleSection`, `RecordSaleSection`, `SaleForm`)

## Today
- "Record sale" dialog: sale price, buyer, date, live cost and profit/loss, one share field per party, investors first. The company's share fills in the remainder and is read-only; a blank investor share counts as 0. With no company money in the car, every share is typed. Confirm is enabled once the exact shares to be sent pass the preview. Split logic: `src/lib/sale-shares.ts` (whole paise).
- After sale: sale price, date, buyer, version, "Distribution" (current shares only, from `car_sale_shares` at the sale version; zero shares hidden), "Edit sale".
- "Edit sale" prefills price, buyer, date, investor shares and the Cash and Bank split, so it can be confirmed without retyping. It has an "Entry date" field, filled from `edit_sale_entry_date()` and refreshed when price, "Sold on" or shares change, until the owner types a date. "Sold on" (record and edit) and "Entry date" allow up to today (IST). SQL errors show in the dialog.

## Data
`preview_car_sale()`, `record_car_sale()`, `edit_car_sale()`, `edit_sale_entry_date()`, `today_ist()`; `car_sales.entry_date` (null = sale date); writes `car_sales`, `car_sale_shares`, `ledger_entries`.

## Rules (examples W2-W7, W9 in `docs/worked-examples.md`)
- Result = sale price - cost. Shares are typed, each between 0 and |result|, summing exactly to it.
- Only parties with money in the car get a share; a company-only car needs no typing.
- Block if any investor's total capital would drop below zero; warn if free balance goes negative.
- [Company capital](capital.md) gets back the company money in the car plus its profit share (minus its loss share), dated `sold_on` (after an edit, the entry date). An edit that changes the return posts a `reversal` and a new row. A sale or edit that would take capital below 0 is blocked when the transaction commits; the dialog stays open with the message.
- Edits add reversing rows (current net), then new rows, only for parties whose share changes, dated the **entry date**. Ledger rows are never changed.
- Entry date: default is the sale date, else today (IST). It must be after the latest approved statement period of every investor whose share changes (examples W9, W11-W15).
- Sale date and entry date are never after today (IST). Edit checks and preview leave out the sale being edited.
- The company return (its contributions and expenses plus its profit share, or minus its loss share) is shown from the preview as "Company gets back ₹X" or "Company pays ₹X". When it is not 0, the Cash and Bank split is typed; when it is 0, no split is sent. Edit prefills the stored split.

## Known issues
- The preview does not warn that a sale or edit will be blocked for company capital; the block appears only on confirm.
- No confirm dialog naming the amounts.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: sale and edit post to company capital; inline errors; commas accepted.
- 2026-12-15: company return split into Cash and Bank on record and edit; preview shows the company return. Not yet checked in a browser.
- 2026-12-15: database fix for sale edits (entry date, no future dates, only changed shares post, no double count). UI not changed yet.
- 2026-12-15: fixed disabled Confirm; company share fills in; shares over the total show an error.
- 2026-12-15: edit dialog prefills shares and has an Entry date; future dates capped; Distribution shows current shares only. Not yet checked in a browser.
