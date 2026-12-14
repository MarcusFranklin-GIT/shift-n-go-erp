# V1 build plan (done, history)

> This was the plan for the first build (M0 to M7, commit `8586122`). The current plan is [`fix-plan.md`](fix-plan.md); where they disagree, the fix plan wins (for example, there are no profit%/loss% fields any more).

V1 is built in 8 milestones. Each ends with a working screen the owner can click through and passing tests.
Milestones M0 to M3 can start now. M4 to M7 wait for the client's feedback, because it may change the investor and funding tables.

```
 Start now                         Gate                After client feedback
 M0 Project setup                   |                  M4 Cars, investors, funding
 M1 Owner login + locked DB   ---> <◇> client  --->    M5 Record sale + profit engine
 M2 Company items                  feedback            M6 Confidential profit page
 M3 Park & Sell                                        M7 Dashboard + investor PDFs
```

## V1 scope

| In V1 | Not in V1 |
| --- | --- |
| Single owner login, database locked to that owner | Roles |
| Company-owned and investor-funded cars, contributions, per-car %, expenses | Public showroom |
| Record sale with profit engine | Investor portal |
| Park & Sell with statuses | Tax / GST |
| Commissions, office expenses with "Paid?" reminders, receivables/payables | Receivable/payable reminders |
| Owner-only confidential profit page | Car installments |
| Dashboard and investor PDF statements with owner approval | Automatic payouts |

## Milestones

### M0 Project setup (safe now)
Next.js + Supabase repo, local Supabase, migrations folder, lint/format, Vitest + pgTAP, GitHub Actions CI, `.claude` folder.
**Done when:** empty app deploys to a preview URL and CI is green.

### M1 Owner login and locked database (safe now)
Email login for one owner, public sign-ups off, MFA on. `app_owner` table, `is_owner()` function, RLS on every table, `audit_log` table and trigger.
**Done when:** a second test account sees zero rows in every table.

### M2 Company items (safe now)
Commissions (recorded when received), office expenses with recurring templates and a "Paid?" list, manual receivables and payables.
**Done when:** owner can add, edit and mark paid each item and see totals.

### M3 Park & Sell (safe now, low risk)
Car record with owner's price, statuses Available / Reserved / Sold / Unavailable, record sale with final price; income created only on Sold.
**Done when:** income appears only after a sale and cancelling the sale removes it.

### M4 Cars, investors and funding (wait)
Investors list, company-owned and investor-funded cars, contributions, per-car profit%/loss% (default 50/50, must total 100), car expenses with who paid.
**Done when:** a car shows total capital per party and the % split validates.

### M5 Record sale and profit engine (wait)
SQL function `record_car_sale()` that, in one transaction, returns capital, splits profit or loss, caps investor loss at their balance, posts ledger entries, and re-runs when % changes after sale.
**Done when:** every example in `worked-examples.md` passes as a test.

### M6 Confidential profit (wait)
Owner-only table in a `private` schema, optional car link, adds to company capital, own earnings page.
**Done when:** tests prove it never appears in any investor view or PDF.

### M7 Dashboard and investor statements (last)
Dashboard from the approved draft, investor balances, PDF per investor per period, draft -> owner approves -> locked, payout as a separate action, default reinvest.
**Done when:** an approved PDF matches the ledger to the rupee.
