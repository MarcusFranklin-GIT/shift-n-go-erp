# Receivables and payables
**Route:** `/receivables-payables`
**Files:** `src/app/(protected)/receivables-payables/{page,rp-list}.tsx`, `src/server/receivables-payables/{service,actions}.ts`

## Today
Tile icon. Totals to receive and pay, two lists (cards on phone), open entries first, overdue highlighted. Add/edit in a drawer. Mark settled, Reopen and Delete behind a confirm.

## Data
MongoDB `receivables_payables` (amounts in paise; delete sets `deleted_at`). Reads: `list`, `openTotals`. Writes: `createEntry`, `updateEntry`, `settleEntry`, `reopenEntry`, `deleteEntry`, each one transaction through the write gateway.

## Rules
Entered by hand, separate from investor balances, no installments.
- Settling moves [company capital](capital.md): a receivable adds, a payable subtracts. Reopening or deleting a settled entry reverses it. A change that would take capital below 0 is blocked and the message shows. An investor who receives a holding charge does not move company capital.
- Mark settled opens a drawer with a Cash + Bank split (empty = all cash). Editing a settled row takes the split again; changing the amount needs it retyped or "All cash".

- Settled date is today in India, set by the server. Settling an entry already settled does nothing.

## Holding charges
- A receivable with a car is that car's holding charge (`car_id`). Its amount is part of the car's cost. Add, change and remove it on the car's page.
- It shows "Waiting for sale", then "Ready to receive", then "Received <date> by <name>".
- Mark received is the only way to receive it here. Either receiver takes a Cash + Bank split (empty = all cash). The company's receipt adds company capital. An investor with money in that car gets returned capital, never profit, and company capital does not change. Reopen takes the money back from the same cash and bank accounts.
- Not before the sale, not after today, not before the sale date.
- An investor receipt is blocked when that investor's statement up to that date is approved, or when the car's charge was reopened on a later date. Reopen is blocked if the money is no longer free.
- The generic edit, settle, reopen and delete actions refuse these rows.

## Known issues
- A charge already typed by hand as a manual receivable must be deleted before adding it to the car, or it counts twice.
- A sale edit that moves "Sold on" later can leave a receipt dated before the sale. Not re-checked.
- A thin-margin car can show a loss that the refund later covers.

## Change log
- 2026-12-25: holding charges: a car's refundable charge waits here, then is received by the company or an investor as returned capital. Checked in a browser on a throwaway test database.
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: reopen and delete, confirms, phone cards, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: Cash + Bank split on settle and settled-row edit.
- 2026-12-22: moved to MongoDB (port step 17).
- 2026-12-24: tile icon. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; add saved at 1440px; all row dialogs opened and closed with Esc; settle, edit and delete were not saved.
