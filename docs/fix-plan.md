# Fix and update plan (read this first)

> **Note (2026-12-22):** the app now runs on MongoDB. Supabase, SQL function, table, migration and pgTAP names below are history; the business rules still win. Today's code: [`data-model.md`](data-model.md), [`security.md`](security.md), [`features/`](features/README.md).

Written 2026-12-14 after a review of commit `8586122` on `main` (the first full build, M0 to M7).
This file is for a **brand-new coding session that knows nothing about the project**. Read it top to bottom once, then work milestone by milestone from section 6.

If this file and an older doc disagree, **this file wins**. `docs/build-plan.md` describes the first build and is now history.

Contents
1. [The project in plain words](#1-the-project-in-plain-words)
2. [What exists today](#2-what-exists-today)
3. [Agreed business rules (new and kept)](#3-agreed-business-rules)
4. [Review findings to fix](#4-review-findings-to-fix)
5. [UI redesign direction](#5-ui-redesign-direction)
6. [Milestones F0 to F8, in order](#6-milestones)
7. [Worked examples with real numbers](#7-worked-examples)
8. [How to work in this repo (token workflow)](#8-how-to-work-in-this-repo)
9. [Open questions](#9-open-questions)

---

## 1. The project in plain words

**Shift N GO** is a small used-car dealer in India. The owner (one person) buys cars, sometimes with money from **investors**, spends money getting them ready (repairs, RTO, transport), and sells them. This app is the owner's private back office:

- Which cars are in stock, what each one cost, who paid for it.
- When a car sells, how the profit (or loss) is split between the company and the investors in that car.
- Each investor's account: how much they put in, how much is sitting in unsold cars, how much is free, their profit and loss, and monthly/yearly statements.
- Company-only money: commissions, office expenses, money owed in and out, **Park & Sell** cars (other people's cars sold for a fee) and **confidential profit** (owner-only earnings that investors must never see).

Only the owner logs in. Investors never log in in V1; they get PDF statements the owner approves.

Money is Indian rupees, shown in Indian grouping (₹1,23,45,678.00).

## 2. What exists today

> Historical: this describes the code **before** F0-F8. For the current state read [`features/README.md`](features/README.md).

Stack (confirmed by the code): **Next.js 16 App Router + React 19 + TypeScript**, Tailwind 4 + shadcn/ui (on `@base-ui/react`), **Supabase** (Postgres, Auth, RLS), pgTAP + Vitest, pnpm, GitHub Actions CI. Deploy target is Vercel.

| Area | Where |
| --- | --- |
| Migrations (11 files, append-only) | `supabase/migrations/2024120*.sql` |
| DB tests (pgTAP) | `supabase/tests/0000*_*.test.sql` |
| Screens | `src/app/(protected)/<area>/page.tsx` (server, loads data) + `<area>-list.tsx` / `*-detail.tsx` (client, forms) |
| Login | `src/app/login/`, `src/app/auth/callback/route.ts`, `src/middleware.ts`, `src/lib/supabase/*` |
| Owner gate in the UI | `src/app/(protected)/layout.tsx` (checks `app_owner`) |
| Types | `src/lib/types.ts` (hand-written) |
| Money formatting | `src/lib/format.ts` (`formatINR`, `formatDate`) |
| CI | `.github/workflows/ci.yml` (lint, typecheck, unit tests, `supabase test db`) |

Key tables today: `app_owner`, `audit_log`, `parties` (company row + investors), `cars` (has `profit_pct_company`, `loss_pct_company`), `car_contributions`, `car_expenses`, `car_sales`, `ledger_entries`, `private.confidential_profits`, `statements`, `ps_cars`, `commissions`, `office_expense_templates`, `office_expenses`, `receivables_payables`.

Key SQL functions today: `is_owner()`, `car_capital_summary()`, `_distribute_sale()`, `record_car_sale()`, `recompute_car_sale()`, `record_ps_sale()`, `cancel_ps_sale()`, `record_confidential_profit()`, `list_confidential_profits()`, `remove_confidential_profit()`, `approve_statement()`, `investor_balances()`, `dashboard_summary()`.

**Assume the hosted database holds test data only.** If you find real business data, stop and ask the owner before any migration that drops or rewrites it.

## 3. Agreed business rules

These replace the old per-car profit%/loss% rules. Rules marked **NEW** change the code.

### 3.1 Investors are accounts (NEW)
- An investor is its own record (`parties.kind = 'investor'`) with an **account**: an initial investment, later **add investment** (deposit) and **withdraw**.
- Per investor the app shows: total deposited, total withdrawn, total profit, total loss, **amount in cars** (tied in unsold cars), **free balance**, **net value**, and the cars they are in. Reports: **monthly, yearly, all-time**.
- Definitions (all **derived from the ledger and car tables, never stored**):
  - **Total capital** = deposits − withdrawals + profit shares − loss shares + holding charges returned (capital, never profit).
  - **Amount in cars** = this investor's contributions + car expenses they paid, on cars that are **not sold**.
  - **Free balance** = total capital − amount in cars.
  - **Net value** = free balance + amount in cars (equals total capital). Not shown since 2026-12-25 (owner's decision): screens show only total capital.
- **Free balance may go negative** for a while (a loss on one car while money is still in another car). The app shows a warning; that investor cannot invest or withdraw until it is back above zero. A later profit can fix it.
- **Total capital must never go negative.** Any action that would make it negative is **BLOCKED** with a clear warning (see example W6).
- **Withdraw** only up to the free balance. A payout happens only when the investor asks and the owner records it. Otherwise money stays in the account (reinvest is the default; there is no separate "reinvest" step).

### 3.2 Adding a car (NEW)
- The add-car form asks: car details, **purchase price**, **purchase date**, and **who paid**: company only, investor(s) only, or both. Any number of investors, each with an amount.
- **No profit% or loss% on the form.** The columns `cars.profit_pct_company` and `cars.loss_pct_company` go away.
- Funding must add up to the purchase price. The form shows what is left and puts the remainder on the company by default.
- The investor dropdown lists **only investors with free balance above zero**, showing that balance. An investor cannot be put into a car for more than their free balance. The database enforces this too, not just the form.
- Car expenses (repairs, RTO, transport, ...) are added on the car. Whoever paid an expense has that amount counted as their money in the car. An investor-paid expense also needs free balance.
- **Who can pay a car expense**: only the company, or an investor with money in that car (a contribution, even if their free balance is now ₹0). Having only paid an expense does not count. An investor-paid expense also needs free balance, and cannot be more than it. The server refuses any other investor.
- Profit, investor share and company profit are shown **only after the sale**.
- **Holding charge** (optional, No / Yes): the price can include a refundable charge, e.g. 5,000 of 4,50,000. It stays in the car's cost and waits on Receivables until the car is sold. Then the company or an investor with money in the car receives it as returned capital, never profit. It can also be added, changed or removed later on the car's page.

### 3.3 Selling a car (NEW)
- **Car cost** = purchase price + expenses. **Profit** = sale price − car cost. Negative means a loss.
- At sale, the dealer types **each party's share of the profit by hand** (the company and each investor in the car). The **last party auto-fills the remainder**. Typed amounts can't be negative, can't exceed the total, and must **sum exactly to the total profit**, to the paisa. Typing the company share fills the investors with an editable suggestion: amounts the owner typed stay and blank ones split what is left equally; when every investor is filled (or the typed amounts exceed what is left), the typed amounts scale in proportion and blank ones get 0. A suggestion still on screen counts as blank the next time the company share is typed; a typed amount that was scaled still counts as typed, as do the saved shares of an existing sale (W18).
- **Loss works the same way**: the dealer types each party's share of the loss (any split: 0, all, equal, anything), summing exactly to the total loss.
- The split is **independent of how much each party invested**. The dealer decides per car (often 50/50).
- Only the company and parties with money in that car can get a share. A company-only car gives everything to the company with no typing.
- After the sale, each investor's capital in that car stops being "in cars" and is free again, plus their profit (or minus their loss). They can reinvest it.
- A **sale preview** shows the split and each investor's new total capital and free balance before the dealer confirms.
- A sale can be **edited** later (price or split). The app posts reversing entries and new entries in one transaction, with the same checks. A loss that would make any investor's total capital negative is blocked.
- Edit entries carry an **entry date** the owner can pick (default: the sale date; today if that is not allowed). It must be after the latest approved statement period of every investor whose share changes. Sale date and entry date are never after today (IST). See W9, W11 to W15. A changed "Sold on" date takes no entry date: the whole sale moves to the new date, and is refused when the old or new date is in an approved period (ST11, ST12).

### 3.4 Kept from before
- **Park & Sell**: someone else's car. Not stock, not an investment. Income = sold price − money given to the owner; never a loss, recorded only when Sold. A listing (a car available with another dealer or owner) names the car (make, model, year, optional registration number) and has no price; amounts are typed only on sale. Statuses Available / Reserved / Sold / Unavailable. Can be shown on the future showroom.
- **Commissions** (car deal buyer or seller side, loans): company only, recorded when received, no investor split.
- **Confidential profit**: owner-only earnings, usually tied to a car, added to company capital, own owner-only page, enforced in the database, **never** on investor views, statements, dashboard tiles **or the car page**. The one exception is the company capital total (3.5).
- **Office expenses**: company only. Recurring items create a "Paid?" reminder each month; nothing is paid automatically.
- **Receivables / payables**: entered by hand (a car's holding charge is the exception, see 3.2), kept separate from account balances, no car installments.
- **Investor statements**: PDF, owner approves each one, and an **approved statement is frozen** (later edits show up as adjustment lines on the next statement).
- 2026-12-31 (in place, `feature/statements-in-place`): no Statements page. Investor statements are made from the investor page, car statements from the car page, owner statements from `/capital`; years run January to December. Sales, deposits and withdrawals dated inside an approved investor period are refused. Investor statements show deposits and withdrawals as totals; owner statements show no balances.
- Single owner login. Roles, investor portal, public showroom, tax/GST: later, not now.

### 3.5 Company capital (NEW, `docs/plans/capital.md`; Cash and Bank split in `docs/plans/capital-cash-bank.md`)
- Every company money movement is logged automatically in an append-only log; deposits and withdrawals are entered on `/capital`. Investor money is never logged.
- Total = log + active confidential profits, shown on Home and `/capital`. The Cash and Bank balances include confidential profit too; it is never shown as a separate figure.
- Any action that would take the total below 0 is blocked, including edits, cancels, deletes and reversals.
- No backfill: capital starts at 0.

## 4. Review findings to fix

Severity: **Critical** = data leak or anyone can change money. **High** = wrong money. **Medium** = wrong behaviour or broken build. **Low** = quality.

| # | Severity | Finding (where) | Fix | Milestone |
| --- | --- | --- | --- | --- |
| R1 | Critical | Every `security definer` function (`record_car_sale`, `recompute_car_sale`, `_distribute_sale`, `record_payout`, `approve_statement`, `record_confidential_profit`, `list_confidential_profits`, `remove_confidential_profit`, `record_ps_sale`, `cancel_ps_sale`, `car_capital_summary`, `investor_balances`, `dashboard_summary`) runs with owner rights but **never calls `is_owner()`**, and Postgres grants `EXECUTE` to `public` by default, so the **anon key can call them** over the API. `list_confidential_profits()` leaks the most secret data. | First line of each: `if not public.is_owner() then raise exception 'not allowed' using errcode = '42501'; end if;` (SQL-language functions: rewrite as plpgsql or add `where public.is_owner()`). `revoke execute on all functions in schema public from public, anon;` then `grant execute` on the public RPCs to `authenticated` only. Internal helpers (`_distribute_sale`, any `_` function): no grant at all. Add `alter default privileges in schema public revoke execute on functions from public;` so new functions start closed. | F1 |
| R2 | Critical | `app_owner` policy is `for all using (user_id = auth.uid())` (`20241201000000_app_owner.sql`). With no `with check`, the `using` clause also allows **insert**, so any signed-in user can insert their own row and become owner. | Drop that policy. Add `for select using (user_id = auth.uid())` only. No insert/update/delete policies; revoke those privileges from `anon, authenticated`. The owner row is added once by hand (SQL editor or seed). Confirm **sign-ups are off on the hosted project** (local `supabase/config.jsonc` has `enable_signup: false`, but that does not change the hosted project). | F1 |
| R3 | High | Money moved into a car is **not taken out of the investor's balance**. `car_contributions` are inserted straight from the browser (`cars/[id]/car-detail.tsx` ~line 481) with no ledger effect and no balance check, and the sale then posts `capital_return`, so balances double count. The `reinvest` type is never used. | New account model (section 3.1): ledger holds only deposits, withdrawals, profit and loss; "amount in cars" is derived from contributions + expenses on unsold cars. Contributions and expenses go through SQL functions that check free balance with a row lock. No more `capital_return` / `capital_in` / `reinvest` for new data. | F3, F4 |
| R4 | High | Loss cap is per car (an investor's loss is capped at their capital in that car, `_distribute_sale`). | **Superseded.** New rule: dealer types the loss split; block if any investor's **total capital** would go negative. | F5 |
| R5 | High | No automatic recompute after editing a sold car's contributions or expenses; `recompute_car_sale` exists but the UI only calls it by hand, and it can push a balance negative. Ledger rows are soft-deleted, which rewrites history. | Lock contributions, expenses and purchase price once a car is sold (trigger). All sale changes go through `edit_car_sale`, which posts **reversing entries** plus new entries (dated as in 3.3), and re-runs every check. Never update or delete ledger rows. Drop `recompute_car_sale`. | F5 |
| R6 | High | Approved statements are **not frozen**: `statements/[id]/page.tsx` reads live `ledger_entries` for the period, so an approved statement changes when the ledger changes. | On approve, copy the lines and totals into `statement_lines` (and opening/closing totals on `statements`). Approved statements render only from the snapshot. Later changes appear as "adjustment" lines on the next statement. | F6 |
| R7 | High | Confidential profit shows on the **car page**: `record_confidential_profit` writes a `confidential` row (with `car_id`) into `public.ledger_entries`, and `cars/[id]/page.tsx` lists all ledger rows for the car. | Stop writing confidential profit to `public.ledger_entries`. Keep it only in `private.confidential_profits`. Company capital/earnings totals that include it come from an owner-only function used only on the confidential page. Existing `confidential` ledger rows: reverse or exclude. pgTAP test: no public view/function used by car, investor, statement or dashboard pages returns confidential amounts. | F1 |
| R8 | Medium | CI was red: `supabase/tests/00005_m5_profit_engine.test.sql` said `plan(30)` but ran 27 tests. | **Done** on `main` (commit f985cc7, plan set to 27). The file is rewritten in F5 anyway. | F0 (done) |
| R9 | Medium | Ledger and other money tables are directly writable from the browser (`for all` policies). | Money tables get `for select using (is_owner())` only, and `revoke insert, update, delete` from `anon, authenticated`. Writes only through SQL functions. | F1 |
| R10 | Medium | Totals summed in JavaScript with floats (`.reduce(... Number(...))` in `commissions-list.tsx`, `rp-list.tsx`, `park-sell-list.tsx`, `expenses-list.tsx`, `confidential-list.tsx`, `car-detail.tsx`). | Return totals from SQL (a summary function or view). Format only in TS. | F7 |
| R11 | Low | Recurring office expenses: templates exist but nothing creates the monthly "Paid?" reminder. | `generate_due_office_expenses()` creates this month's unpaid rows from active templates (idempotent). Call it when the dashboard loads; show "Paid?" cards. | F7 |
| R12 | Low | E2E coverage thin (one smoke test). | Playwright for the core flows (section 6, F8). | F8 |
| R13 | Low | The GitHub repo is **public**. It holds business rules. | Owner makes it private (GitHub > Settings > General > Danger zone). Not a code task. | F0 |
| R14 | Medium | UI looks unstyled: `globals.css` sets `--font-sans: var(--font-sans)` (refers to itself) while `layout.tsx` defines `--font-geist-sans`, so text falls back to a serif font. Select menus inside dialogs overlap (both use `z-50`). Percent fields on the car form. | See section 5. | F2 |

## 5. UI redesign direction

The owner is unhappy with the current UI (New Car form looked unstyled with a serif font, a dropdown overlapping other fields, and profit/loss % fields that should not be there). Redesign mobile-first: the owner mostly uses a phone in the showroom.

**Design rules live in `docs/design/`** (`README.md`, `project-profile.yaml`, `ui-contract.md`, `ux-reference.md`). Build screens with `/ui <screen>` and check them with `/ui-review <route>`. This section says *what* each screen shows; `docs/design/` says *how* it should look and behave. If they conflict on looks, `docs/design/` wins; on business content, this file wins.

**Look and feel**
- Fix the font variable bug first (R14). Use Geist Sans everywhere, numbers in tabular figures.
- One clean light theme, generous spacing, 16px minimum input text (stops iOS zoom), 44px tap targets.
- Money: `₹4,20,000` in lists, `₹4,20,000.00` on statements. Use `formatINR` everywhere; add a compact form (`₹4.2 L`, `₹1.2 Cr`) for dashboard tiles.
- Status chips with fixed colours: Available (green), Reserved (amber), Sold (grey), Unavailable (red outline).
- Forms: one column, labels above fields, a sticky bottom action bar on mobile. Use sheets (bottom drawer on mobile, side panel on desktop) instead of small dialogs. Fix select z-index inside sheets.

**Navigation**: bottom tab bar on mobile (Home, Cars, Investors, Money, More), sidebar on desktop. "More" holds Park & Sell, Commissions, Office expenses, Receivables/Payables, Confidential. (No Statements entry; statements live on the investor, car and capital pages.)

**Screens**
| Screen | What it shows |
| --- | --- |
| Home (dashboard) | Tiles: cars in stock and money in stock, sold this month, company profit this month, Park & Sell income, commissions, due "Paid?" reminders, receivables/payables due. No confidential profit. |
| Cars | Card grid (one column on phone): photo placeholder, make/model/year, reg no, status chip, cost so far, days in stock. Filters by status. Big "+ Add car" button. |
| Add car | Details, purchase price, date, then **Funding**: toggle Company / Investors / Both; add investor rows (dropdown shows free balance), amount fields, "remaining" counter, company takes remainder. No % fields. |
| Car detail | Header with status chip and cost. Tabs: **Funding** (who paid what), **Expenses** (list + add), **Sale** (record or view), **Documents** (placeholder for later). |
| Sale tab | Sale price and date. Shows cost and profit/loss. One amount field per party; the last field auto-fills. Live **preview** card: each party's share, each investor's new total capital and free balance, warnings in amber, blocks in red with the reason. Confirm button disabled while blocked. After sale: read-only summary with "Edit sale". |
| Investors | List: name, free balance, in cars, net value; negative free balance flagged. |
| Investor detail | Balance card (total capital, in cars, free, net value), actions (Add investment, Withdraw), cars they are in, history (ledger), statements list with Create statement (monthly or yearly). |
| Statements | No separate page. Created from investor, car and capital pages; approved investor statements read-only from the snapshot. |
| Confidential | Owner-only earnings list and total. Visually distinct (lock icon). |

## 6. Milestones

Do them **in order**. Security first. One milestone per session (see section 8). Each milestone ends with CI green and a short entry in `docs/progress.md`.

New migrations go in new files named `supabase/migrations/2026MMDDHHMMSS_<name>.sql`. **Never edit the old migration files.**

### F0. Get oriented and make CI green (small)
- **Goal:** a clean starting point.
- **Steps:** read this file, `CLAUDE.md`, `docs/requirements.md`, `docs/data-model.md`, and skim `docs/design/README.md`. Check CI is green on `main` (the `plan(30)` fix, R8, is already merged). Owner tasks (tell the owner, don't block on them): make the repo private (R13); confirm sign-ups are off in the hosted Supabase project (Authentication > Sign In / Providers > "Allow new users to sign up" off).
- **Files:** `docs/progress.md`.
- **Done when:** CI passes on `main` and the owner tasks are confirmed or noted.

### F1. Security lockdown (R1, R2, R7, R9)
- **Goal:** only the owner can read or change anything, even by calling the API directly.
- **Files:** new `supabase/migrations/20261215000000_security_lockdown.sql`; new `supabase/tests/00008_security_lockdown.test.sql`; `src/app/(protected)/cars/[id]/page.tsx` (stop showing confidential rows).
- **Steps:**
  1. `create or replace` every function listed in R1 with the `is_owner()` check at the top (same signature).
  2. Revoke `execute` from `public, anon`; grant to `authenticated` for the RPCs the UI uses; no grant for `_` helpers. Default privileges closed.
  3. Replace the `app_owner` policy (R2).
  4. Money tables (`ledger_entries`, `car_sales`, `statements`) become select-only for clients (R9). Leave `car_contributions` / `car_expenses` writable until F4 replaces those forms, then lock them too.
  5. Confidential (R7): change `record_confidential_profit` / `remove_confidential_profit` to stop writing `public.ledger_entries`; post a one-time correction for existing `confidential` ledger rows (or exclude type `confidential` in every public read). Add `company_earnings_private()` (owner-only, plpgsql) for the confidential page totals.
- **Tests (pgTAP):** as `anon`: every RPC raises; as a signed-in non-owner (`set local role authenticated; set local request.jwt.claims = '{"sub":"<other uuid>"}'`): every RPC raises, insert into `app_owner` fails, insert into `ledger_entries` fails; as owner: RPCs work. Car page query returns no confidential amounts. A catalog test lists every `security definer` function in `public` and fails if its body lacks `is_owner()` (helpers starting with `_` excepted) and if `anon` has execute on it.
- **Done when:** tests pass, `/check-rls` and `security-auditor` report clean.

### F2. UI foundation (R14, section 5)
- **Goal:** a good-looking, mobile-first shell before new screens are built.
- **Files:** `src/app/globals.css` (fix `--font-sans`), `src/app/layout.tsx`, `src/app/(protected)/layout.tsx`, `src/app/(protected)/nav-links.tsx`, `src/components/ui/*` (sheet, select z-index), new `src/components/app/` (`Money`, `MoneyInput`, `StatusChip`, `StatCard`, `PageHeader`, `BottomNav`, `FormSection`), `src/lib/format.ts` (`formatINRCompact`, `parseINR`).
- **Steps:** read `docs/design/project-profile.yaml` first; fix the font; add theme tokens from it; build the app shell (bottom nav on mobile, sidebar on desktop); build the shared components; restyle the existing list screens with them (no logic changes).
- **Tests:** Vitest for `formatINR`, `formatINRCompact`, `parseINR` (Indian grouping, paisa, negatives, `1,00,000` input). Playwright screenshot at 390×844 and 1280×800 of Home and Cars.
- **Done when:** no serif text anywhere, dropdowns don't overlap, owner approves the look from screenshots.

### F3. Investors as accounts (R3, rules 3.1)
- **Goal:** each investor has deposits, withdrawals and a derived position.
- **Files:** new migration `..._investor_accounts.sql`; new test `00009_investor_accounts.test.sql`; `src/app/(protected)/investors/*` (list + new `[id]/` detail page); `src/lib/types.ts`.
- **DB:**
  - Ledger types: add `deposit`, `withdrawal`. Keep `profit_share`, `loss_share`. Stop using `capital_in`, `capital_return`, `reinvest`, `loss_absorbed`, `payout`, `confidential` for new rows (keep them in the check constraint for old rows, or clean old test data in the migration after confirming it is test data).
  - `create_investor(name, phone, notes, initial_amount, date)` → party + `deposit` entry.
  - `record_investor_deposit(party_id, amount, date, note)`.
  - `record_investor_withdrawal(party_id, amount, date, note)`: locks the party row (`select ... for update`), requires amount ≤ free balance. Replaces the old payout function, which is dropped.
  - `investor_position(party_id)` and `investor_positions()` returning deposited, withdrawn, profit, loss, total_capital, in_cars, free_balance, net_value. Replaces `investor_balances()`.
  - `investors_with_free_balance()` for the car dropdown (free_balance > 0).
- **UI:** investor list and detail page per section 5.
- **Tests:** examples W1, W7, W8. Withdraw more than free balance fails. Two concurrent withdrawals can't both pass (row lock).
- **Done when:** deposit, withdraw and the balance card work end to end.

### F4. Add car with funding, expenses (rules 3.2)
- **Goal:** the new add-car flow, with balance checks in the database.
- **Files:** new migration `..._car_funding_v2.sql`; test `00010_car_funding.test.sql`; `src/app/(protected)/cars/cars-list.tsx` (remove % fields, new card grid), new `src/app/(protected)/cars/new/` page, `src/app/(protected)/cars/[id]/car-detail.tsx` (Funding and Expenses tabs).
- **DB:**
  - Drop `cars.profit_pct_company` and `cars.loss_pct_company`. `cars.kind` is set from the funding (company only = `company_owned`, otherwise `investor_funded`).
  - `create_car(p_car jsonb, p_funding jsonb)`: one transaction; funding is `[{party_id, amount}]`; must sum to purchase price; each investor amount ≤ their free balance (rows locked).
  - `add_car_contribution`, `update_car_contribution`, `remove_car_contribution`, `add_car_expense`, `update_car_expense`, `remove_car_expense`: only while the car is not sold; investor amounts checked against free balance.
  - Trigger on `cars`: block changing `purchase_price` or setting/clearing `Sold` status outside the sale functions. Trigger on contributions/expenses: block changes when the car is sold.
  - Lock `car_contributions` / `car_expenses` to select-only for clients.
- **Tests:** W1 (block over free balance; dropdown list), funding must sum to price, expense by investor reduces free balance, edits blocked on a sold car.
- **Done when:** a car can be added for company only, investors only, or both, from a phone.

### F5. Sale engine v2 (R4, R5, rules 3.3)
- **Goal:** manual profit/loss split with preview, safe edits.
- **Files:** new migration `..._sale_engine_v2.sql`; rewrite `supabase/tests/00005_m5_profit_engine.test.sql` (or new `00011_sale_engine_v2.test.sql` and retire the old one); `src/app/(protected)/cars/[id]/car-detail.tsx` (Sale tab); `.claude/skills/profit-engine/SKILL.md` already describes v2.
- **DB:**
  - New table `car_sale_shares (id, sale_id, party_id, amount numeric(14,2) check (amount >= 0), version int)` with RLS select-only.
  - `preview_car_sale(car_id, sale_price, shares jsonb)` → cost, result, per-party share, each investor's new total capital and free balance, `warnings[]`, `errors[]`. No writes.
  - `record_car_sale(car_id, sale_price, sold_on, buyer, shares jsonb)`: same checks as preview, raises on any error. Posts one `profit_share` (+) or `loss_share` (−) ledger row per party with a non-zero share. Sets status Sold.
  - `edit_car_sale(car_id, sale_price, sold_on, buyer, shares jsonb, ..., entry_date)`: for each party whose signed share changes, posts a reversing row (its current net), then the new row, dated the entry date (3.3); bumps `version`. Same checks.
  - Drop `_distribute_sale` and `recompute_car_sale`.
  - Checks: shares only for the company and parties with money in the car; each ≥ 0 and ≤ |result|; sum = |result| exactly; result = 0 means no shares; company-only car gets everything automatically; after posting, **no investor total capital < 0** (else raise with the investor name and the most they can take). Lock the involved party rows.
- **UI:** Sale tab per section 5, with the last field auto-filling, live preview from `preview_car_sale`, red block messages, amber warnings for negative free balance.
- **Tests:** W2 to W6, W9. Sum of shares = profit to the paisa. Edit gives the same balances as a fresh sale with the new split.
- **Done when:** `profit-engine-reviewer` signs off.

### F6. Frozen statements and investor reports (R6)
- **Goal:** approved statements never change; monthly/yearly/all-time reports.
- **Files:** new migration `..._statements_v2.sql`; test `00012_statements_v2.test.sql`; `src/app/(protected)/statements/*`; investor detail Reports tab.
- **DB:** `statement_lines (statement_id, date, type, car_id, description, amount)` and opening/closing totals on `statements`. `approve_statement` copies lines and totals. `investor_report(party_id, from, to)` returns opening total capital, deposits, withdrawals, profit, loss, closing total capital, in cars at end, free balance at end, per-car results. Adjustments from edited sales show in the period of the edit (W9).
- **UI:** Month / Year / All-time switch; print-friendly statement (browser print to PDF is fine for now).
- **Tests:** approve, then edit the sale; the approved statement is unchanged and the next period shows the adjustment.

### F7. Dashboard and company items polish (R10, R11)
- **Files:** `dashboard_summary()` (extend), new `company_items_summary()`, `src/app/(protected)/dashboard/*`, `commissions`, `expenses`, `park-sell`, `receivables-payables` list files.
- **Steps:** totals from SQL; `generate_due_office_expenses()` and "Paid?" cards on Home; dashboard tiles per section 5. Confirm no confidential numbers on Home.

### F8. End-to-end tests and cleanup (R12)
- Playwright flows: login; add investor with ₹5,00,000; add car funded company + investor; add expense; sell with a typed split; see the investor's free balance change; approve a statement; withdraw. Run at a phone viewport.
- Remove dead code (`capital_return` handling, `CapitalSummaryRow` if unused), regenerate or update `src/lib/types.ts`, update `docs/progress.md` and `README.md` status.

## 7. Worked examples

All amounts in ₹. These are the source for pgTAP tests (F3 to F6). Same numbers in `docs/worked-examples.md`.

Starting point: investor **Ravi** deposits 5,00,000. Investor **Meena** deposits 1,00,000.

**W1. Add a car, free balance check**
- Car KA-01 bought for 4,00,000. Funding: company 2,00,000, Ravi 2,00,000.
- Ravi: total capital 5,00,000, in cars 2,00,000, **free 3,00,000**.
- Next car: dealer tries Ravi 3,50,000 → **blocked**: "Ravi has only ₹3,00,000 free."
- Dropdown shows Ravi (₹3,00,000 free) and Meena (₹1,00,000 free). An investor with 0 free is not listed.

**W2. Profit, 50/50 typed by hand**
- KA-01 expenses: company paid 15,000 repairs, Ravi paid 5,000 RTO (Ravi free drops to 2,95,000).
- Cost = 4,00,000 + 20,000 = 4,20,000. Sold for 5,00,000. **Profit 80,000.**
- Dealer types Ravi 40,000; company auto-fills **40,000**.
- Ravi after: total capital 5,40,000, in cars 0, **free 5,40,000**, net value 5,40,000.
- Ledger rows: Ravi `profit_share` +40,000; company `profit_share` +40,000.

**W3. Profit, 0/100**
- Same as W2, dealer types Ravi 0; company gets 80,000. Ravi total capital stays 5,00,000, free 5,00,000.

**W4. Two investors and the company**
- Car TN-09 bought for 6,00,000: company 2,00,000, Ravi 3,00,000, Meena 1,00,000. No expenses. Sold 6,90,000. **Profit 90,000.**
- Dealer types Ravi 30,000, Meena 15,000; company auto-fills **45,000**.
- Typing Ravi 1,00,000 → error "cannot be more than the total profit ₹90,000". Typing Ravi 60,000 + Meena 40,000 → error "more than the total; company would be −10,000".

**W5. Loss split equally**
- Car cost 4,20,000 (company 2,10,000, Ravi 2,10,000). Sold 3,90,000. **Loss 30,000.**
- Dealer types Ravi 15,000; company auto-fills 15,000.
- Ravi total capital 5,00,000 → **4,85,000**.

**W6. Loss blocked (total capital would go negative)**
- Meena's whole 1,00,000 is in car MH-12 with company 3,00,000. Cost 4,00,000. Sold 2,50,000. **Loss 1,50,000.**
- Dealer types Meena 1,20,000 → Meena's total capital would be 1,00,000 − 1,20,000 = **−20,000** → **BLOCKED**: "Meena's total capital would go below zero (−₹20,000). The most Meena can take is ₹1,00,000. Give the rest to the company."
- Dealer types Meena 1,00,000; company 50,000 → saved. Meena total capital 0, free 0, not in the dropdown.

**W7. Free balance goes negative (allowed, with warning)**
- Fresh: Ravi deposits 5,00,000. Car A: company 1,00,000 + Ravi 2,00,000. Car B: Ravi 3,00,000. Ravi free 0.
- Car A sells for 50,000. Cost 3,00,000, **loss 2,50,000**. Dealer gives all of it to Ravi.
- Ravi total capital 5,00,000 − 2,50,000 = 2,50,000 (not negative, so allowed). In cars 3,00,000 (car B). **Free −50,000** → amber warning: "Ravi's free balance will be −₹50,000. Ravi can't invest or withdraw until it is back above zero."
- Later car B sells with 60,000 profit, all to Ravi: total capital 3,10,000, in cars 0, free **3,10,000**.

**W8. Withdraw**
- After W2, Ravi free 5,40,000. Request 6,00,000 → blocked. Request 1,00,000 → saved as `withdrawal` −1,00,000. Total capital 4,40,000, free 4,40,000.
- If 2,00,000 of Ravi's money were in an unsold car, only the rest could be withdrawn.

**W9. Sale edited after the statement was approved**
- W2 sold in January; Ravi's January statement (profit 40,000) is approved.
- In February the dealer edits the split to Ravi 30,000 / company 50,000.
- The sale date is inside Ravi's approved period, so the default entry date is **today** (IST).
- Ledger: reversing rows (Ravi −40,000, company −40,000), then new rows (Ravi +30,000, company +50,000), all dated the entry date.
- January statement stays exactly as approved (closing 5,40,000). The next statement (1 February to today) opens at 5,40,000, has the lines −40,000 and +30,000, and closes at 5,30,000 (the reversal is labelled "Adjustment" on screen).
- Payouts from the 5,00,000 sale: Ravi 2,35,000, company 2,65,000.

**W10. Company-only items (no investor effect)**
- Park & Sell: sold 4,30,000, owner paid 4,00,000 → company income 30,000.
- Commission 10,000 on a loan → company only.
- Confidential profit 25,000 on KA-01 → company capital +25,000, with no capital log row. It counts in the company capital total (Home, /capital); it is not shown separately there, on the KA-01 page or on Ravi's statement.

**W11. Edit does not count the old shares**
- After W6 (Meena 1,00,000 / company 50,000), edit to Meena 90,000 / company 60,000: allowed. Meena total capital 10,000. The preview on the sold car shows the same 10,000.
- Payouts from the 2,50,000 sale: Meena 10,000, company 2,40,000.
- After W2, an edit preview with Ravi 30,000 shows new total 5,30,000 (not 5,70,000) and free 5,30,000.

**W12. Edit posts only what changed**
- Each edit reverses the current net of a party whose share changes and posts the new share: back from 30,000 / 50,000 to 40,000 / 40,000 adds only Ravi −30,000 / +40,000 and company −50,000 / +40,000 (4 rows).
- A party whose share does not change gets no rows. Saving with the same shares and the same "Sold on" (only the buyer changed) adds no ledger or capital row; sale version +1. A changed "Sold on" moves the whole sale (ST11, ST12).

**W13. Entry date**
- W2 sold 20 January, no approved statement. Edit to 30,000 / 50,000: default entry date 20 January (the sale date in the form); reversal, new rows and capital entries all dated 20 January.
- Edit back to 40,000 / 40,000 with entry date 25 January chosen: all of them dated 25 January.

**W14. Approved period**
- After W9's January approval, entry date 25 or 31 January is BLOCKED: "Entry date 25 Jan 2025 is inside Ravi's approved statement (01 Jan 2025 to 31 Jan 2025). Pick another date."
- An entry date before that period (31 December 2024) is BLOCKED too: "Entry date 31 Dec 2024 is before Ravi's approved statement (01 Jan 2025 to 31 Jan 2025). Pick a later date."
- Only affected investors count (those whose share changes). Car TN-09 (W4), sold in March, Meena's March statement approved: moving 10,000 from Ravi to the company (Ravi 20,000, Meena 15,000, company 55,000) keeps the sale date as default. Payouts from 6,90,000: company 2,55,000, Ravi 3,20,000, Meena 1,15,000.

**W15. No future dates** (today = the date in India)
- Record or edit with a sale date after today: BLOCKED "Sale date cannot be in the future." Entry date after today: BLOCKED "Entry date cannot be in the future." Today itself is allowed.
- At 2025-02-28 19:00 UTC, today in India is 2025-03-01.

**CE1-CE5. Who can pay a car expense**
- Only the company, or an investor with money in that car (a contribution, even if their free balance is now ₹0). Having only paid an expense does not count. An investor-paid expense also needs free balance, and cannot be more than it. The server refuses any other investor.

### Company capital

Company capital = sum of the capital log + active confidential profits. It never goes below 0. Investor money is never logged.

- **C1** Capital 0. Deposit 10,00,000 (owner funds, "opening cash") gives 10,00,000. Log: `deposit +10,00,000`, balance after 10,00,000.
- **C2** KA-01 bought for 4,00,000 (company 2,00,000, Ravi 2,00,000) gives 8,00,000 (`car_purchase -2,00,000`). Company repairs 15,000 gives 7,85,000. Ravi's 5,000 RTO: no row.
- **C3** KA-01 sold 5,00,000, profit 80,000, Ravi 40,000 / company 40,000. `car_sale_return +2,55,000` (2,00,000 + 15,000 + 40,000) gives 10,40,000.
- **C4** Sale edited to Ravi 30,000 / company 50,000. `reversal -2,55,000` (corrects C3), then `car_sale_return +2,65,000`, giving 10,50,000. Both are dated the edit's entry date.
- **C5** Loss: MH-01 company 2,10,000 + Ravi 2,10,000, sold 3,90,000, loss 30,000, company 15,000. Net -2,10,000 then +1,95,000 (-15,000 overall). W6 car (company 3,00,000, company loss 50,000) returns +2,50,000.
- **C6** Commission 10,000 (+10,000); P&S 4,00,000 to 4,30,000 Sold (+30,000), then sale cancelled (`reversal -30,000`); receivable from Suresh 20,000 settled (+20,000); payable to Tyre shop 12,000 settled (-12,000); rent 25,000 marked paid (-25,000); rent edited to 27,000 (`reversal +25,000`, `office_expense -27,000`).
- **C7** Block: capital 50,000. Rent 60,000 marked paid: BLOCKED "Not enough company capital: available ₹50,000, this needs ₹60,000.", row stays unpaid. A new car with company 1,00,000 is blocked. A commission edited 10,000 to 5,000 when capital is 3,000 is blocked (needs 5,000).
- **C8** Capital 10,00,000. Salary withdrawal 40,000 paid to Arun gives 9,60,000. Reverse it: `reversal +40,000` with `corrects_entry_id`, giving 10,00,000. Reversing again: error "already reversed". Withdrawing 10,00,001 is blocked.
- **C9** Logged 1,00,000; confidential 25,000 recorded. `company_capital()` = 1,25,000, no new log row, latest balance_after 1,00,000. Withdraw 1,20,000: allowed, balance after 5,000. Removing the confidential 25,000 is then blocked (available ₹5,000, needs ₹25,000).
- **C10** Ravi deposit 5,00,000, Ravi withdrawal 1,00,000, Ravi-only car 3,00,000 sold with 60,000 profit all to Ravi: no capital rows; capital unchanged.

### Company capital: Cash and Bank

Company capital is two accounts, Cash and Bank (below C = cash, B = bank, T = total). Every company money movement records how much went through each; the two typed amounts sum exactly to the company amount. No split given = all Cash. Neither account, nor the total, goes below 0. After every step: C + B = company capital.

- **B1** Deposit 10,00,000 = C 4,00,000 + B 6,00,000. C 4,00,000 / B 6,00,000 / T 10,00,000; log row cash_after 4,00,000, bank_after 6,00,000.
- **B2** Deposit 1,00,000 typed C 50,000 + B 40,000: BLOCKED "Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000." C -10,000 + B 1,10,000: BLOCKED "Cash and bank cannot be negative." Nothing logged.
- **B3** KA-01 4,00,000: company 2,00,000 (C 50,000 + B 1,50,000), Ravi 2,00,000 gives C 3,50,000 / B 4,50,000. Company repairs 15,000 cash gives C 3,35,000. Ravi RTO 5,000: no row; the split is stored on the row; nothing is logged for the company.
- **B4** KA-01 sold 5,00,000, Ravi 40,000 / company 40,000. Company gets back 2,55,000 (Ravi 2,45,000); typed C 55,000 + B 2,00,000 gives C 3,90,000 / B 6,50,000 / T 10,40,000.
- **B5** Edit sale, same shares, split C 2,55,000 + B 0: reversal (-2,55,000; C -55,000, B -2,00,000) then new row (+2,55,000 cash) gives C 5,90,000 / B 4,50,000, T unchanged. Split C 2,00,000 + B 50,000: BLOCKED "Cash ₹2,00,000 + bank ₹50,000 must equal ₹2,55,000."
- **B6** MH-02 cost 2,00,000: company 1,00,000 (bank), Ravi 1,00,000 gives B 3,50,000, T 9,40,000. Sold 50,000, loss 1,50,000 all to company: company pays 50,000 (Ravi gets 1,00,000); typed C 20,000 + B 30,000, row -50,000 gives C 5,70,000 / B 3,20,000 / T 8,90,000. Ravi-only RJ-01 1,00,000 sold 1,20,000 (Ravi 20,000, gets 1,20,000): company return 0, no row; typed C 1 is BLOCKED "Cash ₹1 + bank ₹0 must equal ₹0."
- **B7** Commission 10,000 cash gives C 5,80,000. Split-only edit to B 10,000: reversal + new row gives C 5,70,000 / B 3,30,000 / T 9,00,000. Rent 25,000 paid C 5,000 + B 20,000 gives C 5,65,000 / B 3,10,000. Rent edited to 27,000 without a split: BLOCKED "Cash ₹5,000 + bank ₹20,000 must equal ₹27,000."; with C 7,000 + B 20,000 gives C 5,63,000 / B 3,10,000 / T 8,73,000.
- **B8** Transfer cash to bank 5,60,000 (note optional): one `transfer` row, amount 0, C 3,000 / B 8,70,000, balance after 8,73,000. Payable 12,000 settled all cash: BLOCKED "Not enough cash: available ₹3,000, this needs ₹12,000.", stays unsettled; C 3,000 + B 9,000 gives C 0 / B 8,61,000. Transfer 1 from cash: BLOCKED "Not enough cash: available ₹0, this needs ₹1." Reverse the transfer gives C 5,60,000 / B 3,01,000. Withdraw 9,00,000 from bank: the total message wins ("Not enough company capital: available ₹8,61,000, this needs ₹9,00,000.").
- **B9** Deposit 1,00,000 = C 30,000 + B 70,000 gives C 5,90,000 / B 3,71,000. Salary 3,50,000 from bank to Arun gives B 21,000. Reverse the deposit: BLOCKED "Not enough in bank: available ₹21,000, this needs ₹70,000." Reverse the salary, then the deposit: C 5,60,000 / B 3,01,000 / T 8,61,000.
- **B10** Confidential 25,000 marked bank gives C 5,60,000 / B 3,26,000 / T 8,86,000, no log row. Withdraw 3,20,000 from bank: bank balance after 6,000. Removing the confidential: BLOCKED "Not enough in bank: available ₹6,000, this needs ₹25,000." Confidential 10,000 cash: removable.
- **B11** Investor money: Ravi deposit, withdrawal and an investor funding element carrying cash/bank values that add up to the amount: the split is stored on the row; nothing is logged for the company. A confidential account other than cash or bank fails.
- **B12** Defaults: a deposit of 1,000 with no split is all cash; a seed row without a bank amount is all cash; an all-cash commission edited 10,000 to 5,000 follows the amount.

### Company capital: Position

Position on `/capital`: free = cash + bank, total = net value = free + in cars. Profit and loss are trading only; reversed and replaced entries net to zero. All cash unless said. CP1-CP9 run on from one another.

- **CP1** Deposit 10,00,000. Ravi deposits 5,00,000. KA-01 bought 4,00,000 (company 2,00,000, Ravi 2,00,000), company repairs 15,000, Ravi RTO 5,000: in cars 2,15,000, free 7,85,000, total = net value = 10,00,000, profit 0, loss 0.
- **CP2** Sold 5,00,000, company 40,000 / Ravi 40,000 (company gets 2,55,000, Ravi 2,45,000): in cars 0, free = total = 10,40,000, profit 40,000.
- **CP3** Sale edited to company 50,000 / Ravi 30,000 (company 2,65,000, Ravi 2,35,000): profit 50,000, total 10,50,000.
- **CP4** MH-01 bought 4,20,000 (2,10,000 each), sold 3,90,000, loss 15,000 each (1,95,000 each): loss 15,000, total 10,35,000. Edited to company 10,000 / Ravi 20,000 (company 2,00,000, Ravi 1,90,000): loss 10,000 (not 40,000), total 10,40,000. Edited to price 4,40,000, profit 10,000 each (2,20,000 each): loss 0, profit 60,000, total 10,60,000.
- **CP5** Commission 10,000 edited to 8,000: profit 68,000. Park & Sell 4,00,000 to 4,30,000: profit 98,000; cancelled: 68,000. Rent 25,000 paid, then edited to 27,000: loss 27,000. Net return 41,000, total 10,41,000. A Park & Sell car sold 3,90,000 with 4,00,000 to the owner is BLOCKED; with 3,85,000 to the owner, share 5,000: profit 73,000, loss stays 27,000, total 10,46,000; cancelled: profit 68,000, total 10,41,000.
- **CP6** Receivable 20,000 and payable 12,000 settled: profit 68,000 and loss 27,000 unchanged, total 10,49,000.
- **CP7** Deposit 1,00,000 then reversed: deposited 10,00,000. Withdrawal 40,000 then reversed: withdrawn 0. Withdrawal 49,000: withdrawn 49,000, total 10,00,000. Transfer 3,00,000 to bank: cash 7,00,000 + bank 3,00,000 = free 10,00,000.
- **CP8** Confidential 25,000 (cash): free and total 10,25,000; deposited, profit and loss unchanged.
- **CP9** Investor totals: Ravi deposited 5,00,000 (profit 40,000 after CP3-CP4). Meena deposited 1,00,000, Meena-only car 1,00,000 sold 90,000 (Meena gets 90,000). Totals: deposited 6,00,000, profit 40,000, loss 10,000, net return 30,000.

### Investor accounts: Cash and Bank

Every investor has a Cash and a Bank balance, and cash + bank = free balance (below C = cash, B = bank, F = free). Only the cash part is stored; missing cash counts as 0. No split given on a new entry = all cash.

Company capital 10,00,000 cash. IC1-IC8 run on; in each, C + B = F and the sale payouts sum to the price.
- **IC1** Ravi added with 5,00,000 = C 2,00,000 + B 3,00,000. Meena added with 1,00,000, no split: C 1,00,000 / B 0. Ravi deposit 1,00,000 typed C 50,000 + B 40,000: BLOCKED "Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000." No capital log row.
- **IC2** KA-01 4,00,000: company 2,00,000, Ravi 2,00,000 (C 50,000 + B 1,50,000). Company repairs 15,000. Ravi RTO 5,000, no split. Ravi C 1,45,000 / B 1,50,000 / F 2,95,000, in cars 2,05,000. His contribution of 1,60,000, no split: BLOCKED "Not enough cash for Ravi: available ₹1,45,000, this needs ₹1,60,000."
- **IC3** RTO moved to bank: C 1,50,000 / B 1,45,000. RTO changed to 6,000 with no split: BLOCKED "Cash ₹0 + bank ₹5,000 must equal ₹6,000." RTO back to cash. Contribution 10,000 from bank: B 1,40,000; removed: C 1,45,000 / B 1,50,000.
- **IC4** KA-01 sold 5,00,000, profit 80,000, 40,000 each: Ravi gets 2,45,000, company 2,55,000. Typed C 45,000 + B 1,00,000: BLOCKED "Cash ₹45,000 + bank ₹1,00,000 must equal ₹2,45,000." C 45,000 + B 2,00,000: C 1,90,000 / B 3,50,000 / F 5,40,000, in cars 0.
- **IC5** Edit, same shares, return all bank: C 1,45,000 / B 3,95,000, no ledger row. Only the buyer changed, no split: same. Shares Ravi 30,000 / company 50,000, no split: the all-bank return follows (2,35,000; company 2,65,000): C 1,45,000 / B 3,85,000. Return C 35,000 + B 2,00,000: C 1,80,000 / B 3,50,000 / F 5,30,000. Shares back to 40,000 each, no split: BLOCKED "Ravi's sale return changed: set cash and bank again."
- **IC6** Transfer 1,00,000 bank to cash: C 2,80,000 / B 2,50,000; F and total capital unchanged; one row, amount 0. Transfer 2,60,000 from bank: BLOCKED "Not enough in bank for Ravi: available ₹2,50,000, this needs ₹2,60,000." A draft and an approved statement over that date have no transfer line and the same closing.
- **IC7** Withdraw 3,00,000, no split: BLOCKED "Not enough cash for Ravi: available ₹2,80,000, this needs ₹3,00,000." C 2,80,000 + B 20,000: C 0 / B 2,30,000. Withdraw 2,30,001: "withdrawal exceeds free balance (free: 230000.00)" wins.
- **IC8** Edit KA-01's return (2,35,000) to all bank: BLOCKED "Not enough cash for Ravi: available ₹0, this needs ₹35,000.", nothing written. Transfer 35,000 bank to cash, edit again: C 0 / B 2,30,000.
- **IC9** Investor pays: MH-02 1,50,000 (company 1,00,000, Meena 50,000 cash) sold 60,000, loss Meena 80,000 / company 10,000. Meena's return -30,000, company 90,000. Typed C 10,000 + B 20,000: BLOCKED "Not enough in bank for Meena: available ₹0, this needs ₹20,000." No split: C 20,000 / B 0.
- **IC10** W7: Anil adds 5,00,000 bank. Car A company 1,00,000 + Anil 2,00,000 bank; car B Anil 3,00,000 bank. A sold 50,000, loss 2,50,000 all Anil: return -50,000, company 1,00,000. ALLOWED: C -50,000 / B 0 / F -50,000. B sold 3,60,000, profit 60,000 to Anil, C 50,000 + B 3,10,000: C 0 / B 3,10,000.
- **IC11** Break-even: Meena (after IC9) adds 80,000 bank, funds RJ-03 1,00,000 alone (C 20,000 + B 80,000), sold 1,00,000, return all bank: C 0 / B 1,00,000. On a mixed car, an investor left out of the shares still gets the money back.
- **IC12** Old rows (inserted raw, no `cash_amount`): Asha deposit 3,00,000, 1,00,000 in an unsold car with a null split: C 0 / B 2,00,000. That row edited to 1,20,000, no split: stored C 0 + B 1,20,000; B 1,80,000. Withdraw 10,000, no split: BLOCKED "Not enough cash for Asha: available ₹0, this needs ₹10,000." Transfer 50,000 to cash, withdraw again: C 40,000 / B 1,30,000. A sale with no `investor_returns` reads as all bank on the car page and in the balance. Money in a removed unsold car counts as neither.

### Park & Sell sale

Start: deposit 1,00,000 = C 60,000 + B 40,000 (C cash, B bank, T total). PS1-PS5 run on.
- **PS1** Sold 10,00,000, owner 9,50,000, share 50,000 (cash): C 1,10,000 / B 40,000 / T 1,50,000. Cancelled: reversal -50,000, T 1,00,000, owner's money empty.
- **PS2** Sold 9,40,000, owner 9,20,000, share 20,000 (C 5,000 + B 15,000): C 65,000 / B 55,000 / T 1,20,000, P&S income 20,000. Split C 5,000 + B 10,000: BLOCKED "Cash ₹5,000 + bank ₹10,000 must equal ₹20,000."
- **PS3** Second car, sold 9,40,000, owner 9,20,000, share 30,000: BLOCKED "Owner's money ₹9,20,000 + our share ₹30,000 must equal the sold price ₹9,40,000." With paise, 9,40,000.50 = 9,20,000.25 + 20,000.25 is allowed (then cancelled).
- **PS4** Second car sold 9,50,000, owner 9,50,000, share 0: Sold, no capital row, T 1,20,000. Typed cash 1: BLOCKED "Cash ₹1 + bank ₹0 must equal ₹0." Cancelled: no row.
- **PS5** Sold 9,40,000, owner 9,50,000, share -10,000: BLOCKED "The owner's money cannot be more than the sold price." Owner's money 0: BLOCKED. The car stays Available, T 1,20,000.
- **PS6** (form) Sold 9,40,000, share typed 20,000: owner 9,20,000. Sold changed to 9,60,000: share stays 20,000, owner 9,40,000. Owner typed 9,45,000: share 15,000. Sold changed to 9,50,000: owner stays 9,45,000, share 5,000. Sold changed to 9,40,000: share empty, error.
- **PS7** An old listing with saved prices: editing, reserving, selling and cancelling leave them as saved, and income and capital ignore them.
- **PS8** New stock cars and P&S listings store no expected or agreed price.
- **PS9** Conversion: an old Sold car (agreed 4,00,000, sold 4,30,000, listed 4,50,000) gets owner's money 4,00,000 and expected price 4,50,000; income 30,000 and capital unchanged; a second run changes nothing. An old sale at 3,90,000 stops the run and nothing changes.
- **PS10** A listing needs the owner's name, make, model and year, and no price. Sold 9,40,000, owner 9,20,000, share 20,000: income 20,000. Cancelled: Available, no sale amounts.
- **PS11** Erasing the old saved agreed and expected prices changes no income, capital, owner's money or sold price. If any car still has the old `listed_price`, the erase stops and changes nothing. A second run changes nothing.
- **PS12** A listing for a 2019 Hyundai Creta, KA01AB1234, sold 9,40,000 with 9,20,000 to the owner: income 20,000. The details are the same after the sale and after it is cancelled.
- **PS13** An old listing without car details can be edited, reserved, sold (4,30,000, owner 4,00,000, income 30,000) and cancelled without adding them.

### Holding charge

A refundable charge inside a car's price. It stays in the car's cost; when it comes back it is returned capital, never profit. It waits on Receivables and payables until the car is sold, then the company or an investor with money in the car receives it. Today is 5 Mar 2026. H1-H10 run on (C cash, B bank, F free; "sum" = company + Ravi total capital). No split = all cash. Company deposits 10,00,000, Ravi 5,00,000, Meena 1,00,000, all cash on 1 Jan.
- **H1** KA-01 bought 1 Jan for 4,50,000 incl. 5,000 from City Showroom: company 2,50,000, Ravi 2,00,000. Company C 7,50,000; Ravi C 3,00,000 / F 3,00,000; cost 4,50,000; to receive 5,000. A car without a charge has no entry.
- **H2** Charge 0, -1, 4,50,000 or 4,60,000: BLOCKED, and in Add Car no car, funding or capital row. Setting it again on KA-01 changes the one entry. An older car, sold or not, can get one; its cost does not change.
- **H3** Receive before the sale: BLOCKED "Sell the car first."
- **H4** Sold 10 Jan for 5,00,000, profit 50,000, 25,000 each. Company gets 2,75,000 cash: C 10,25,000. Ravi gets 2,25,000 (C 25,000 + B 2,00,000): C 3,25,000 / B 2,00,000 / F 5,25,000. Sum 15,50,000. Still 5,000 to receive.
- **H5** Company receives, dated 20 Jan. C 2,000 + B 2,000: BLOCKED "Cash ₹2,000 + bank ₹2,000 must equal ₹5,000." C 2,000 + B 3,000: C 10,27,000 / B 3,000 / total 10,30,000, sum 15,55,000, to receive 0. **Unchanged:** company deposited 10,00,000, withdrawn 0, profit 25,000 (2.5%), loss 0; Ravi's position; investor totals. Receive again: BLOCKED, no new row. Set, remove, and the four generic actions: BLOCKED.
- **H6** Company transfers 3,000 bank to cash; reopen: BLOCKED "Not enough in bank: available ₹0, this needs ₹3,000." Transfer it back; reopen: reversal -5,000 (C -2,000, B -3,000) dated 5 Mar; C 10,25,000 / B 0, profit still 25,000, pending. Separately, all capital withdrawn after a receipt: BLOCKED "Not enough company capital: available ₹0, this needs ₹5,000."
- **H7** Meena (no money in KA-01): BLOCKED. Ravi receives, dated 20 Jan (allowed: the earlier receipt was the company's), C 1,000 + B 4,000: C 3,26,000 / B 2,04,000 / F = total 5,30,000. One ledger row, no capital row; company 10,25,000; sum 15,55,000; returned 5,000. **Unchanged:** Ravi deposited 5,00,000, profit 25,000 (5.0%), loss 0; investor totals (deposited 6,00,000, profit 25,000); KA-01 result 25,000.
- **H8** Sale edited to 5,10,000, 30,000 each. Company return 2,80,000 cash: C 10,30,000. Ravi's 2,30,000 (C 30,000 + B 2,00,000): C 3,31,000 / B 2,04,000 / F 5,35,000. Sum 15,65,000. The refund row is untouched.
- **H9** Ravi withdraws 5,35,000 (C 3,31,000 + B 2,04,000). Reopen: BLOCKED "Ravi has only ₹0.00 free". He deposits 5,000 cash. Reopen: BLOCKED "Not enough in bank for Ravi: available ₹0, this needs ₹4,000." Transfer 4,000 to bank, reopen: C 0 / B 0, total 0 = 5,05,000 - 5,35,000 + 30,000 + returned 0. Profit still 30,000. Separately, after H7, all 5,30,000 put into another car: total capital 5,30,000 but free 0, reopen BLOCKED.
- **H10** Pending 5,000 changed to 4,000; company receives it: C 10,34,000, profit still 30,000. Reopen and remove: C 10,30,000, to receive 0.
- **H11** (from H4) Dated 6 Mar or 9 Jan: BLOCKED. Ravi's January statement approved (closing 5,25,000): his receipt dated 20 Jan is BLOCKED, the company's is allowed; Ravi's dated 1 Feb is allowed. February: opening 5,25,000, one line +5,000 "Holding charge returned" KA-01, closing 5,30,000, the same in draft and approved; report profit 0, deposited 0. A statement ending 5 Mar approved today: reopening is BLOCKED until tomorrow.
- **H12** (fresh) TN-09 bought 6,00,000 incl. 5,000 (company 2,00,000, Ravi 3,00,000, Meena 1,00,000), sold 10 Jan for 6,90,000. Ravi receives 20 Jan, reopened 5 Mar. Dated 25 Jan again: BLOCKED for Ravi (January would count 10,000), for Meena, and after remove-and-re-add. Allowed: the company dated 25 Jan, or Meena dated 5 Mar.
- **H13** Two parallel receipts: one passes, one row. A manual entry without the new fields can still be edited, settled, reopened and deleted.

### Statements

Company deposits 20,00,000 and Ravi 5,00,000 on 1 Jan. **KA-01** bought 5 Jan 4,00,000 (2,00,000 each); 10 Jan company repairs 15,000, Ravi RTO 5,000; sold 20 Jan 5,00,000, profit 80,000, 40,000 each (Ravi gets 2,45,000, company 2,55,000). **MH-02** bought 25 Jan 3,00,000 (company 1,00,000, Ravi 2,00,000); 3 Feb Ravi transport 10,000; sold 18 Feb 2,90,000, loss 20,000: Ravi 12,000, company 8,000 (Ravi gets 1,98,000, company 92,000). Ravi withdraws 50,000 on 28 Jan.

- **ST1** Ravi, January (also when read in March): KA-01 sold, invested 2,05,000, profit 40,000; MH-02 in stock, 2,00,000, no profit. Invested 4,05,000, returns 2,45,000, profit 40,000. Opening 0, added 5,00,000, withdrawn 50,000, closing 4,90,000; in cars 2,00,000, free 2,90,000.
- **ST2** Ravi, February: only MH-02, sold, 2,10,000, loss 12,000. Returns 1,98,000. Opening 4,90,000, closing 4,78,000, in cars 0, free 4,78,000.
- **ST3** Ravi, 2026: both sold; invested 4,15,000, returns 4,43,000, profit 28,000, closing 4,78,000.
- **ST4** January approved; on 10 Mar KA-01 is edited to Ravi 30,000 / company 50,000. January does not change. March: one line KA-01 "Changed after sale", -10,000; invested 0; opening 4,78,000, closing 4,68,000.
- **ST5** January approved on 1 Feb; Ravi's MH-02 contribution then changed to 2,05,000: January still shows 2,00,000. If it is removed instead: January unchanged, and a draft of January made afterwards has no MH-02 line.
- **ST6** An approved statement without a snapshot gives `report` null, the old lines and the stored totals.
- **ST7** H11 February: no car line, holding charges returned 5,000, profit 0, returns 0, opening 5,25,000, closing 5,30,000, same in draft and approved.
- **ST8** Asha deposits 2,00,000 on 3 Jan, no cars: no lines, closing and free 2,00,000.
- **ST9** Ravi's January statement is approved. A new sale, deposit or withdrawal dated 31 Jan or earlier that concerns Ravi is refused with "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date."; the same entry dated 1 Feb is accepted.
- **ST10** Ravi's December 2026 statement is refused on 31 Dec 2026 ("This statement period ends on 31 Dec 2026. Approve it after that date.") and approved on 1 Jan 2027.
- **ST11** KA-01 sold 20 Jan, nothing approved, "Sold on" changed to 5 Feb: the sale moves completely (its ledger and capital rows are reversed on their own dates and posted again on 5 Feb). January draft: KA-01 in stock, invested 2,05,000, profit 0. February: KA-01 sold, invested 2,05,000, profit 40,000, returns 2,45,000. Total capital, free balance, cash and bank today are unchanged. Owner statement: January no car sold, profit 13,000, money in 20,38,000; February company share 40,000, money in 2,55,000. With Ravi 30,000 / company 50,000 in the same edit: January 0, February 30,000, returns 2,35,000. Moved to an earlier month (MH-02, a loss, from 18 Feb to 30 Jan): January shows it sold, invested 2,10,000, loss 12,000; February has no MH-02 line.
- **ST12** January approved: changing KA-01's "Sold on" to 5 Feb is refused, and so is moving a February sale into January: "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date." Nothing is written.
- **CS1** KA-01: price 4,00,000, expenses 20,000, cost 4,20,000, sold 5,00,000, profit 80,000, Ravi 40,000, company 40,000. **CS2** MH-02 on 1 Feb: no sale figures; after 18 Feb: cost 3,10,000, loss 20,000, Ravi -12,000, company -8,000. **CS3** H4 car: price 4,50,000 incl. 5,000, profit 50,000 before and after the charge is received.
- Add for OS: 12 Jan loan commission 8,000; 15 Jan Park & Sell 4,30,000, owner 4,00,000; 31 Jan rent 25,000 paid and salary 40,000; confidential 25,000 on 20 Jan.
- **OS1** January: bought 7,00,000; sold KA-01, company 40,000, investors 40,000; car expenses 20,000; profit 40,000 + 8,000 + 30,000 - 25,000 = **53,000**. Money in 22,93,000 (20,00,000 + 2,55,000 + 8,000 + 30,000), out 3,80,000 (3,00,000 + 15,000 + 25,000 + 40,000). In stock MH-02 3,00,000.
- **OS2** February: MH-02 loss 20,000 (company -8,000, investors -12,000), result -8,000; money in 92,000, out 0; no stock.
- **OS3** 2026: 45,000 = position profit 78,000 - loss 33,000.
- **OS4** After the ST4 edit: January company 50,000, investors 30,000, profit 63,000; January money unchanged; March money in 10,000; 2026 profit 55,000 = position.
- **OS5** Deposit 1,00,000 on 5 Feb reversed 6 Feb: February deposits 0. **OS6** More confidential profit, cash or bank, linked to KA-01 or not: every car, investor and owner statement is identical.

## 8. How to work in this repo

The repo has a token-saving Claude Code setup in `.claude/` (agents, commands, skills, hooks). Full details: [`docs/token-workflow.md`](token-workflow.md).

- **One milestone per session:** `/progress` → `/plan-milestone F1` (planner writes `docs/plans/F1.md` from section 6 of this file) → `/build-step F1` repeatedly → `/review-money` before merging money code → `/handoff` → `/clear`.
- Agents: `planner` (plans), `db-builder` (migrations, functions, pgTAP), `ui-builder` (screens), `test-writer`, `test-runner` (returns failures only), `profit-engine-reviewer`, `security-auditor`, `explorer` (find code cheaply), `small-edit`.
- UI: `/ui <screen>` builds a screen to the `docs/design/` contract; `/ui-review <route>` audits one.
- Skills load on demand: `domain`, `profit-engine` (sale rules v2), `supabase-rls`, `inr-money`.
- **On Amazon Bedrock:** agent files use the aliases `opus`, `sonnet`, `haiku`. If an alias fails, set `ANTHROPIC_DEFAULT_OPUS_MODEL`, `ANTHROPIC_DEFAULT_SONNET_MODEL` and `ANTHROPIC_DEFAULT_HAIKU_MODEL` to the Bedrock model IDs or inference profiles your account has.
- Golden rules are in `CLAUDE.md`. The most important: money is `numeric(14,2)` and maths happens in SQL; every table has RLS; every money write is a SQL function that checks `is_owner()`; migrations are append-only; never read `.env*`.
- Work on a branch, open a PR per milestone, keep CI green.

## 9. Open questions

None block F0 to F2. Ask the owner before the milestone named.

| # | Question | Default if no answer | Before |
| --- | --- | --- | --- |
| Q1 | Does the hosted database hold any real data, or only test data? | Treat as test data; old money rows can be cleared. | F3 |
| Q2 | Should the company also have a cash balance with a limit, or can the company always fund any amount? | Answered: capital never below 0 (3.5). | F4 |
| Q3 | Must car funding always equal the purchase price exactly? | Yes; company takes the remainder by default. | F4 |
| Q4 | Can a sale be fully cancelled (car back to Available), not just edited? | Edit only; add cancel later if asked. | F5 |
| Q5 | Statement period: monthly on demand, or also quarterly/yearly PDFs? | Any date range; Month and Year shortcuts. | F6 |
| Q6 | Park & Sell: if a Reserved car becomes Unavailable after a token amount was taken, where does the token go? | Record as a receivable/payable by hand. | F7 |
