# Plan: bug-sale-confirm-commas (sale Confirm disabled; commas in 3 money forms)

**Goal / done when:** W2-W6 and C10 can be recorded from the sale dialog (company share auto-fills when the company has money in the car; otherwise every share is typed); `4,00,000` saves as 400000 in add investor, deposit, withdraw and payout; bad amounts show an inline error and nothing is sent. No SQL change (pgTAP 00011 already proves W2-W6 server-side).
**Feature files:** `car-sale.md`, `investors.md`, `investor-detail.md`, `statements.md`, `README.md` (cross-screen issue).

## Owner decisions (override anything below that differs)
- Car with company money: the company's share is filled in automatically and is read-only.
- Car with no company money (C10, investor-only, including a single investor): nothing fills in. Every share is typed and Confirm stays disabled until they sum exactly to the profit or loss.
- `edit_car_sale` bugs are a separate later fix (`bug-edit-car-sale`).
- No SQL or DB change in this fix.
- The three money forms date entries with `todayIST()`, not `toISOString()`.

## Root cause
Bug 1, `src/app/(protected)/cars/[id]/car-detail.tsx`:
- :650 preview calls `buildSharesJson(null)`; :625-626 then sends the read-only last party as `parseINR("") = 0`. `preview_car_sale` (`20261218000000_sale_engine_v2.sql:333`) adds "shares sum to ..." -> `hasErrors` (:698) -> button disabled (:766). Only works when the last share really is 0.
- Circular: the remainder (:668-676) needs `preview.result`, which only exists after a preview.
- :675 float subtraction, :743 `String(float)` (e.g. `40000.049999999996`); :675 clamps to 0 when typed > total, so W4's "company would be -10,000" is never shown.
- :610 keeps `car_capital_summary` order (`order by p.kind, p.name`, `20261215000000_security_lockdown.sql:534`): company first, so an investor auto-fills, not the company (W2 says company).
- :621/:633 company-only car sends no shares; SQL auto-assigns only when `cars.kind = 'company_owned'` (`sale_engine_v2.sql:240`), else "shares sum" error.
- Typed shares use `parseINR`, so `12abc` counts as 12.

Bug 2: `investors-list.tsx:107`, `investors/[id]/investor-detail.tsx:193`, `statements/statements-list.tsx:271` use `parseFloat` (`4,00,000` -> 4). `parseINR` (`src/lib/format.ts:41`) is not enough alone: `"abc"`/`""` -> 0, `"-50,000"` -> -50000, `"12abc"` -> 12, `"1.2.3"` -> 1.2. Deposit/withdraw SQL rejects <= 0 and the forms show that error, but `create_investor` (`20261216000000_investor_accounts.sql:47`) silently skips a negative initial amount and creates the investor with no deposit.

## Steps
1. **test-writer** (fails first). `src/test/sale-shares.test.ts` for a pure `buildSaleShares(parties, typed, result)` (parties = those with money in the car; typed = text per party id; result = signed rupees) returning `{ shares: {party_id, amount}[], autoAmount: number | null, error: string | null }`. Company present: W2 (Ravi 40,000 -> company 40,000), W3 (Ravi 0 -> company 80,000), W4 (30,000 + 15,000 -> 45,000; 60,000 + 40,000 -> `autoAmount` -10,000 and an error naming company -10,000), W5 loss 30,000 (Ravi 15,000 -> 15,000), W6 (Meena 1,00,000 -> company 50,000), company-only (whole result), paisa (80,000.10 - 40,000.05 = 40,000.05). No company (`autoAmount` null): C10 Ravi-only and two investors, error until the typed shares sum exactly. Invalid typed text is an error; result 0 posts no non-zero share. Extend `src/test/format.test.ts` for `parseAmount`: `4,00,000` -> 400000, `₹1,234.50` -> 1234.5, `""`/`abc`/`12abc`/`1.2.3`/`-5`/`1.234` -> null. Check: `pnpm test` shows these red.
2. **small-edit** `src/lib/format.ts`: add `parseAmount(input): number | null` (strip ₹, commas, spaces; must match `^\d+(\.\d{1,2})?$`; at most 999999999999.99). Leave `parseINR` unchanged (used by 8 other forms). Check: step-1 format tests green.
3. **ui-builder** new `src/lib/sale-shares.ts` + `SaleForm` in `car-detail.tsx`. Helper works in integer paise; order = investors (as listed) then company last; auto-fill = company only, read-only; no company = every field editable and `autoAmount` null; returns `{ shares, autoAmount, error }` (error if any typed invalid, typed sum > total, or, with no company, typed sum != total). Form: get `result` from SQL (preview with typed shares only, cached per price), build shares, preview again with the full list; show auto value with 2 decimals; Confirm sends exactly the last previewed list and is disabled while stale, previewing, or on any helper/SQL error. Always send an explicit array (company-only too). Check: step-1 sale tests green; `pnpm typecheck`, `pnpm lint`.
4. **ui-builder** the three forms: replace `parseFloat` with `parseAmount`; on null (or 0 for deposit/withdraw/payout) show the inline error "Enter an amount like 4,00,000" via `FormError` and do not call the RPC; date with `todayIST()`; initial investment may be empty (= 0) but not negative. Check: manual (`pnpm dev`) 4,00,000 deposit shows +₹4,00,000 in history; `-5` and `abc` show the error.
5. **test-runner**: `pnpm test`, `pnpm typecheck`, `pnpm lint`, `supabase test db` (no change expected). Manual: record W2 and W5 in the dialog.
6. **small-edit** feature files: `car-sale.md` (delete Confirm-disabled and company-first issues; auto-fill rule; change log), `investors.md`, `investor-detail.md`, `statements.md` (commas accepted, inline error; change log), `README.md` (remove the commas cross-screen issue).

## Tests
Vitest units above (no React render test needed: the logic lives in the helper). Server rules stay covered by `supabase/tests/00011_sale_engine_v2.test.sql`. No e2e (not in CI).

## Edit mode (out of scope, verdict)
Same `SaleForm`, so after this fix Save works for profit edits. Still broken: `edit_car_sale` (`20261222000000_company_capital.sql:1151` preview before reversal; :1177 reversal dated `rec.date`, :1198 new rows dated `p_sold_on`) double-counts old loss shares, so loss edits can be falsely BLOCKED, and W9 statement adjustments are wrong. The preview also overstates free balance for a sold car. So edit is usable only for profit edits; needs its own plan `bug-edit-car-sale`.

## Risks
- Two previews per change (debounced 400 ms); acceptable for one user.
- Integer-paise maths in JS is exact for display only; SQL remains the judge of the sum.

## Questions for the owner
Answered: auto-fill and read-only company share, `todayIST()`, edit fix later (see Owner decisions).
Open, plan follows the recommendation:
1. Typed shares more than the total (W4): show the company field as a red negative with "more than the total; company would be -₹10,000" and disable Confirm.
2. Negative initial investment: client error now, SQL guard in `create_investor` in the next DB fix.
