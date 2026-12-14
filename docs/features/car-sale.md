# Car sale and profit split
**Route:** `/cars/[id]` (Sale section)
**Files:** `src/app/(protected)/cars/[id]/{sale-section,sale-drawer}.tsx`, `src/lib/sale.ts`

## Today
- "Record sale" / "Edit sale" drawer: sale price, buyer, date, live cost and profit/loss, one share per party. Company is listed last and takes the remainder (read-only).
- Edit prefills the current shares.
- "Review" opens a confirm dialog naming price, result and every share; saving happens there.
- After sale: price, date, buyer, version and the ledger rows (reversals are labelled "Adjustment").

## Data
`preview_car_sale()` (once for the result, once with the shares), `record_car_sale()`, `edit_car_sale()`, `car_sale_shares`; writes `car_sales`, `car_sale_shares`, `ledger_entries`.

## Rules (examples W2-W7, W9 in `docs/worked-examples.md`)
- Result = sale price - cost. Shares are typed, each between 0 and |result|, summing exactly to it.
- Only parties with money in the car get a share; a company-only car needs no typing.
- Block if any investor's total capital would drop below zero; warn if free balance goes negative.
- Edits add reversing rows and new rows, **both dated the edit day**. Ledger rows are never changed.
- On a car that already has a sale, the preview and the edit ignore that sale's ledger rows, and a party left out of the shares is checked at 0, including on a break-even edit (W11).

## Known issues
- Each edit reverses all earlier rows for the sale (net is right, history gets noisy).
- Edit reversal rows are dated with the database date (UTC), which is yesterday before 05:30 IST.
- W9 shows a net "Adjustment" per car; screens show the reversal and new rows separately.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: fixed reversal dates and edit double counting; company-only edit no longer needs typed shares (`p_shares` defaults to `[]`).
- 2026-12-14: fixed Confirm disabled, party order, prefill and confirm dialog; database fixed reversal dates and double counting.
