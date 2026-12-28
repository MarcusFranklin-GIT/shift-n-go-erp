# Confidential profit
**Route:** `/confidential`
**Files:** `src/app/(protected)/confidential/{page,confidential-list}.tsx`, `src/server/confidential/{service,actions}.ts`

## Today
Lock icon. Total and list (date, car, note, amount). Amounts are hidden until "Show amounts"; hidden again on every visit. Add (optional car) in a drawer, remove behind a confirm (the amount is named only when revealed).

## Data
MongoDB `confidential_profits` (car_id, amount in paise, date, note, account, deleted_at). Read through `list` and `totals` (sum and count) in `src/server/confidential/service.ts`; written through the `recordConfidentialProfit` and `removeConfidentialProfit` owner actions. The car list comes from the cars service.

## Rules
- Only this module and the company capital total read the collection.
- Add: amount above 0, a date, account cash or bank; a chosen car must exist. Every add and remove takes the company capital lock and writes an audit row. Removal is a soft delete.
- Never on car, investor or statement screens.
- Active amounts count in the [company capital](capital.md) total and its Cash and Bank balances on Home and `/capital`, never as a separate figure.
- Each profit counts in one account: cash (default) or bank, chosen on add and shown in the list. Removing one is blocked if that account would go below 0. Never in `ledger_entries` or the capital log.
- Removing one is blocked if the total would go below 0; the message shows in the confirm.
- The list is newest date first.

## Known issues
- None known.

## Change log
- 2026-12-14: written from the code (read, not run).
- 2026-12-14: masked amounts with reveal, remove confirm, shared components, IST dates, comma-safe amounts, load and save errors shown.
- 2026-12-15: merged with the company capital change.
- 2026-12-15: account chosen on add; blocks per account.
- 2026-12-22: moved from Supabase to MongoDB (service and owner actions); same rules and messages.
- 2026-12-24: Lock icon; masking unchanged (amounts hidden until Show amounts). Checked (production build, sample data, 360px and 1440px): page opened with no console errors, overflow or clipped text; add saved at 1440px; amounts hidden, shown, and hidden again after reload; remove confirm opened and closed with Esc, not saved.
