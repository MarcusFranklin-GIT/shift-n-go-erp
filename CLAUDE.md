# Shift N GO ERP

> Status: planning only. No app code yet; start with M0 in `docs/build-plan.md`.

Private, owner-only ERP for a used-car business: stock cars (company-owned and investor-funded), Park & Sell cars, company income/expenses, and investor statements.

## Stack (assumed, confirm before M0)
- Next.js (App Router, TypeScript, Server Actions), Tailwind + shadcn/ui
- Supabase: Postgres, Auth, Row-Level Security, Storage (private bucket for PDFs)
- Tests: pgTAP (SQL), Vitest (TS), Playwright (screens)
- Hosting: Vercel

## Commands
- `pnpm dev` / `pnpm build` / `pnpm lint` / `pnpm typecheck`
- `supabase start` then `supabase db reset` (applies migrations + seed)
- `supabase test db` (pgTAP) · `pnpm test` (Vitest) · `pnpm e2e` (Playwright)

## Golden rules
1. **Money is `numeric(14,2)` in rupees.** Never JS floats for sums: do money maths in SQL, or with integer paise in TS.
2. **Every table has RLS on** with `using (is_owner())`. No exceptions. New table = new policy in the same migration.
3. **Confidential profit lives in the `private` schema** and must never be joined into investor views, statements or the general dashboard.
4. **Money writes only through SQL functions** (`record_car_sale`, `record_payout`, ...). The browser never inserts into `ledger_entries`.
5. **Ledger is the source of truth.** Balances are computed, never stored as editable numbers.
6. **Payouts on a sale must add up exactly to the sale price.** Rounding remainder goes to the company.
7. **Investor balance never goes negative.** Loss beyond it is absorbed by the company.
8. New money rule = worked example in `docs/worked-examples.md` first, then a failing pgTAP test, then code.
9. Migrations are append-only (`supabase/migrations/`). Never edit an applied migration.
10. Service-role key only on the server. Never read or print `.env*` files.

## Domain words
- **Party**: the company or an investor. **Contribution**: capital a party put into a car.
- **Car expense**: cost on a car; counts as capital of whoever paid it.
- **Profit%/Loss%**: company share per car, default 50/50, editable even after sale (engine re-runs).
- **Park & Sell (P&S)**: someone else's car we sell; income = final price - owner's price, only on Sold.
- **Confidential profit**: owner-only earnings, optional car link, adds to company capital.
- **Statement**: investor PDF; draft -> owner approves -> locked.

## Layout
- `app/` routes · `components/` UI · `lib/` helpers · `supabase/migrations/` SQL · `supabase/tests/` pgTAP · `tests/` Vitest + Playwright · `docs/` plan and worked examples

## Not in V1
Roles, public showroom, investor portal, tax/GST, receivable reminders, installments.
