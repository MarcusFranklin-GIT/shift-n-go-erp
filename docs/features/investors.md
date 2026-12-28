# Investors list
**Route:** `/investors`
**Files:** `src/app/(protected)/investors/{page,investors-list}.tsx`, `src/server/investors/{actions,service}.ts`

## Today
Shared card, table, field and drawer look. Summary stat cards at top (total deposited, net return, total profit, total loss; the last three with a corner % badge) when investors exist. List (cards on phone, table on laptop): profit and loss with % badges, cash available, bank available, free balance, in cars, total capital; "Negative balance" badge. "Add investor" drawer: name, phone, notes, initial investment (blank means none). A Cash + Bank split appears once an amount is typed (left empty = all cash). Percentages are of deposited amount per investor (individual) or across all investors (summary).

## Data
MongoDB via `src/server/investors`: `positions` and `totals` (summary cards; page, through `ownerRead`), `createInvestor` action (`create`).

## Rules
- Total capital = deposits - withdrawals + profit - loss + holding charges returned (capital, never profit). In cars = contributions + expenses on unsold cars. Free = total - in cars. All derived, never stored.
- Cash + bank = free balance.

## Known issues
- No way to edit or remove an investor (no service function).

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: drawer, commas, IST date, text badge for negative balance.
- 2026-12-15: merged with main's amount check; one parser (`toRupeeString`).
- 2026-12-22: MongoDB port step 8: screen moved to server read and action (not run in a browser).
- 2026-12-22: Summary stat cards added (total deposited, net return, total profit, total loss — all with % of deposited). Profit and loss columns added to investor table with per-investor percentages.
- 2026-12-22: `investor_totals()` added in the database.
- 2026-12-22: summary cards read `investor_totals()`; percentages are corner badges. Not yet checked in a browser.
- 2026-12-24: merged into the MongoDB version: `totals` in the investor service.
- 2026-12-24: card amounts shrink with the card, so lakh and crore figures no longer spill over on a phone. Checked in a browser on MongoDB.
- 2026-12-24: Cash available and Bank available columns; split on the initial investment. Checked in a browser on a local test database.
- 2026-12-24: a Cash and Bank split error is also shown by the save button on the new investor form (on a phone it was below the visible part). Checked in a browser on a local test database.
- 2026-12-24: shared card, table, field and drawer look. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; add investor saved end-to-end at phone size (WebKit); Add investor drawer opened and closed with Esc.
- 2026-12-25: "Net value" column renamed "Total capital": it always equalled total capital (plan remove-net-value). Checked in a browser on a local test database.
- 2026-12-25: total capital includes holding charges returned. Checked in a browser on a throwaway test database.
