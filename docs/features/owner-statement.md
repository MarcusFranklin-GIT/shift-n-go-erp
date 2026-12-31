# Owner statement
**Route:** `/capital/statement?period=2026-01` (a month) or `?period=2026` (a year, January to December)
**Files:** `src/app/(protected)/capital/statement/{page,company-statement}.tsx`; `src/server/company-statement/service.ts`; `src/components/statement-period-drawer.tsx`

## Today
- Opened from "Create statement" on [`/capital`](capital.md): Monthly or Yearly, then the month (last 36) or year (last 5).
- A missing or bad `period` shows last month (India time).
- Live: nothing is stored or approved. View and print (A4, shared statement sheet). The back link and Print button are not printed.
- In order: profit summary; cars bought; cars sold; car expenses (marked as already in each car's cost); commissions; Park & Sell; office expenses; money in and out by category; deposits and withdrawals; cars in stock on the last day.
- An empty section says "None"; its totals are hidden. The profit summary always shows.
- A loss is written as "Loss", not only coloured. A reversed deposit or withdrawal shows as a negative row marked "Reversed".

## Data
`page.tsx` loads `forPeriod(ctx, {from, to})` through `ownerRead`. All totals come from the service. No writes.

## Rules (examples OS1-OS6 in `docs/worked-examples.md`)
- Profit = company car shares + commissions + Park & Sell - office expenses.
- No total capital, free, cash, bank, opening or closing balance, no net-money figure and no note that anything is left out: each would reveal confidential profit.
- Every total is the sum of its printed rows. A later sale edit changes the sale's own month.

## Known issues
- Loading and errors use the shared screens of the signed-in area.

## Change log
- 2026-12-31: added (plan statements-in-place). Checked in a browser on a throwaway test database (360px and 1440px, A4 print to PDF in a Chromium browser).
- 2026-12-31: "Cars bought" counts company and investor funding dated up to the period end only.
