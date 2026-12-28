# Home (dashboard)
**Route:** `/dashboard`
**Files:** `src/app/(protected)/dashboard/{page,dashboard-view}.tsx`

## Today
- "Company free balance" tile (cash + bank, without money in cars) linking to [`/capital`](capital.md); with Cash and Bank lines; shows a dash if it could not be loaded. It is a dark hero tile; the eight linked tiles have icons.
- Linked tiles: cars in stock (available, reserved, money invested), sold this month, Park & sell income, commissions, expenses unpaid and paid, to receive (includes holding charges), to pay.
- "Due expenses" cards (due within 7 days or overdue, oldest first) with Mark paid opening a drawer for the Cash + Bank split.
- "Investors" list, linking to each investor: total capital, Cash available, Bank available and Invested in cars (cash + bank = free balance).
- A warning shows if this month's reminders could not be created; a failed load shows the error state with Try again.

## Data
MongoDB. The page loads through `ownerRead`: `generateDue()` (office expenses), then `home()` in `src/server/dashboard/service.ts`, which reads only and gives rupees:
- `summary`: counts and sums over `cars`, `car_contributions`, `car_expenses`, `car_sales`, `ps_cars`, `commissions`, `office_expenses`, `receivables_payables`.
- `investors`: investor `positions()`.
- `capital`: capital `accounts()`; null if it fails.

Mark paid calls the `markExpensePaid` action (office expenses). It lowers company capital; if blocked, the message shows in the drawer and the row stays unpaid.

## Rules
- No confidential profit. The one exception: the company capital total and its Cash and Bank balances include it, never as a separate figure.
- Money in stock: contributions plus expenses of Available and Reserved cars.
- "Sold this month" and the 7-day due window use India time.

## Known issues
- No "company profit this month" tile (fix-plan section 5); needs a total.
- Mark paid was opened in the browser check but not saved on MongoDB.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: investor_positions with a total capital heading, paid confirm, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: company capital tile; merged with the company capital change.
- 2026-12-15: Cash and Bank on the capital tile; Mark paid takes the split.
- 2026-12-22: moved from Supabase to MongoDB (port step 20); dates use India time.
- 2026-12-22: tile renamed from "Company capital" to "Company free balance"; the number is unchanged.
- 2026-12-24: merged into the MongoDB version.
- 2026-12-24: tiles and figures checked in a browser on MongoDB.
- 2026-12-24: each investor card shows Cash available, Bank available and Invested in cars. Checked in a browser on a local test database.
- 2026-12-24: dark hero for Company free balance and icons on the eight linked tiles. Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; figures identical to before; Mark paid drawer opened and closed with Esc, not saved.
- 2026-12-25: "To receive" includes holding charges; no new tile. Not yet checked in a browser.
