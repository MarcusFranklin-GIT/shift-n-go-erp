# Car sale and profit split
**Route:** `/cars/[id]` (Sale section)
**Files:** `src/app/(protected)/cars/[id]/{sale-section,sale-drawer}.tsx`, `src/lib/{sale,sale-shares}.ts`

## Today
- Shared card, table, field and drawer look.
- "Record sale" / "Edit sale" drawer: sale price, buyer, date, live cost and profit/loss, one share per party, investors first. The company share and the investor shares work both ways: the side typed last stays (also when the price or cost changes) and the other is calculated; every figure stays editable. Typing investors gives the company the rest (a blank counts as 0). Typing the company share fills the investors with an equal-share suggestion (typed amounts stay, or scale in proportion when none is blank or they exceed the rest; `fillInvestors`). Editing one investor leaves the other suggestions on screen, but they count as blank the next time the company share is typed; a typed amount that was scaled, and the saved shares of an existing sale, count as typed. A cleared company field stays empty, counts as 0 and says so. A company-only car has a read-only company field; with no company money in the car, every share is typed. "Review" is disabled until the shares pass the preview; shares over the total show an error. Split logic: `src/lib/sale-shares.ts` (whole paise).
- Edit prefills price, buyer, date, current shares and a bank split. It has an "Entry date" field, filled from the `saleEntryDate` action and refreshed when price, "Sold on" or shares change, until the owner types a date. "Sold on" (record and edit) and "Entry date" allow up to today (IST).
- "Review" opens a confirm dialog naming price, result, every share, the company return and, on edit, the entry date; saving happens there.
- After sale: sale price, date, buyer, version, "Distribution" (current shares only, from `car_sale_shares` at the sale version; zero shares hidden), "Edit sale".

## Data
MongoDB, via `src/server/sales/`: the drawer calls the Server Actions `previewSale` (once for the result, once with the shares), `saleEntryDate`, `recordSale` and `editSale` in `actions.ts`, which validate input, turn rupees into paise and call `preview`, `entryDate`, `record` and `edit` in `service.ts`. Previews are debounced (400 ms) and stale answers ignored. Writes `car_sales`, `car_sale_shares`, `ledger_entries`; `car_sales.entry_date` (null = sale date).

## Rules (examples W2-W7, W9, W18 in `docs/worked-examples.md`)
- Result = sale price - cost. The cost includes a holding charge. When it comes back it is capital, not profit, so it does not change the sale or its shares. Shares are typed or suggested (W18), each between 0 and |result|, summing exactly to it.
- Only parties with money in the car get a share; a company-only car needs no typing.
- A party, the company included, is listed once in the shares, in preview, record and edit (W17).
- An edit locks the car, then every party with money in the car or a posted share, then company capital, so it cannot pass a statement approval or a withdrawal running at the same time. With no split typed, the old split is kept if the return is unchanged, or becomes all cash if it was all cash; otherwise it is rejected.
- Block if any investor's total capital would drop below zero; warn if free balance goes negative.
- [Company capital](capital.md) gets back the company money in the car plus its profit share (minus its loss share), dated `sold_on` (after an edit, the entry date). An edit that changes the return posts a `reversal` and a new row. A sale or edit that would take capital below 0 is blocked when the transaction commits; the confirm dialog stays open with the message.
- Edits add reversing rows (current net), then new rows, only for parties whose signed share changes, dated the **entry date**. Ledger rows are never changed.
- Entry date: default is the sale date, else today (IST). It must be after the latest approved statement period of every investor whose share changes (examples W9, W11-W15).
- Sale date and entry date are never after today (IST).
- On a car that already has a sale, the preview and the edit ignore that sale's ledger rows, and a party left out of the shares is checked at 0, including on a break-even edit (W11).
- The company return (its contributions and expenses plus its profit share, or minus its loss share) is shown from the preview as "Company gets back ₹X" or "Company pays ₹X". When it is not 0, the Cash and Bank split is typed; when it is 0, no split is sent. Edit prefills the stored split when part of it is bank. The confirm dialog names the return and its split.
- Every investor with money in the car gets a return (including break-even and left-out investors), shown in the preview as "Ravi gets back ₹X" or "Ravi pays ₹X" with its own Cash + Bank split (empty = all cash). Each return is stored as `investor_returns`; a sale with none reads as all bank.
- An edit with no split: the old split is kept if the amount is unchanged; otherwise it becomes all cash or all bank when the stored split is all one side; otherwise it is rejected ("set cash and bank again").
- An entry or sale edit that takes an investor's cash or bank below 0 is blocked while free balance is 0 or more; a loss that takes free balance below 0 is allowed with the warning.

## Known issues
- The preview does not warn that a sale or edit will be blocked for company capital; the block appears only on confirm.
- A cash or bank block for an investor (see Rules) also shows only on confirm, not in the preview.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: fixed reversal dates and edit double counting; company-only edit no longer needs typed shares (`p_shares` defaults to `[]`).
- 2026-12-14: fixed Confirm disabled, party order, prefill and confirm dialog.
- 2026-12-14: sale and edit post to company capital; inline errors; commas accepted.
- 2026-12-15: company return split into Cash and Bank on record and edit; preview shows the company return. Not yet checked in a browser.
- 2026-12-15: database fix for sale edits (entry date, no future dates, only changed shares post, no double count).
- 2026-12-15: fixed disabled Confirm; company share fills in; shares over the total show an error.
- 2026-12-15: edit dialog prefills shares and has an Entry date; future dates capped; Distribution shows current shares only.
- 2026-12-15: only the company share fills in; investor-only cars type every share (`buildSaleShares`).
- 2026-12-15: both sale-edit fixes merged onto the shared components. Not yet checked in a browser.
- 2026-12-22: MongoDB sale service (preview, record) added; screen not yet switched.
- 2026-12-22: MongoDB port: sale preview and record reject a party listed twice in the shares (W17).
- 2026-12-22: MongoDB port step 14: drawer moved to Server Actions. Not checked in a browser.
- 2026-12-22: MongoDB port step 13: sale edit, changed parties and entry date added to the sale service.
- 2026-12-24: the sale drawer prefills from the expected price (was listed price), as before (plan ps-owner-payout).
- 2026-12-24: shared card, table, field and drawer look. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; car sale saved end-to-end at phone size (WebKit); sale edit drawer and confirm opened and closed with Esc, not saved.
- 2026-12-24: investor returns take a Cash + Bank split (`investor_returns`); returns for every investor in the car. Checked in a browser on a local test database.
- 2026-12-24: company share is editable and fills the investor shares (W18). Checked in a browser on a local test database.
- 2026-12-24: suggested investor shares no longer count as typed after another investor is edited (W18k, W18l); hint on a cleared company field.
- 2026-12-25: a holding charge stays in the cost; its return is capital and does not change the sale. Checked in a browser on a throwaway test database.
- 2026-12-31: a new sale starts with an empty price (it was prefilled from the expected price); editing still prefills the saved one (plan remove-info-prices). Checked in a browser on a throwaway test database.
