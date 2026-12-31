# Feature docs

One file per screen. They describe **what the code does today**, the rules it must keep, and known gaps.
Business rules come from [`../fix-plan.md`](../fix-plan.md); if a feature file disagrees with the code, the code is the truth for "today" and the file must be fixed.

## Workflow for every change
1. **Plan:** the `planner` agent reads this index, then the feature files for the screens the change touches. The plan names them.
2. **Build:** builder agents read the named feature file before editing.
3. **Update:** the same change updates the feature file: behaviour, data, rules, known issues (delete fixed ones) and one line in "Change log". A change is not done until this is done.
4. New screen: add a file here and a row below. Removed screen: delete both.

## Index
| Feature file | Route | What it is |
| --- | --- | --- |
| [login-and-shell.md](login-and-shell.md) | `/login`, `/more`, layout | Sign in, owner gate, navigation |
| [home.md](home.md) | `/dashboard` | Totals, due expenses, investor balances |
| [cars-list.md](cars-list.md) | `/cars` | All stock cars |
| [add-car.md](add-car.md) | `/cars/new` | New car with funding |
| [car-detail.md](car-detail.md) | `/cars/[id]` | Capital, contributions, expenses |
| [car-sale.md](car-sale.md) | `/cars/[id]` (sale section) | Sell, split profit/loss, edit sale |
| [car-statement.md](car-statement.md) | `/cars/[id]/statement` | View and print one car's statement |
| [investors.md](investors.md) | `/investors` | Investor list and add investor |
| [investor-detail.md](investor-detail.md) | `/investors/[id]` | Account, deposit, withdraw, history |
| [investor-statement.md](investor-statement.md) | `/investors/[id]/statements/[statementId]` | Monthly or yearly investor statement, approve, print |
| [park-and-sell.md](park-and-sell.md) | `/park-sell` | Other people's cars sold for a fee |
| [commissions.md](commissions.md) | `/commissions` | Commission income |
| [office-expenses.md](office-expenses.md) | `/expenses` | Office costs and monthly templates |
| [receivables-payables.md](receivables-payables.md) | `/receivables-payables` | Money owed in and out |
| [confidential.md](confidential.md) | `/confidential` | Owner-only earnings |
| [capital.md](capital.md) | `/capital` | Company capital, deposits, withdrawals, log |
| [owner-statement.md](owner-statement.md) | `/capital/statement` | Monthly or yearly company statement, view and print (no balances) |

## Rules every screen shares
- Money is stored as int64 paise; totals are worked out in `src/server`, never in the screens. Format with `src/lib/format.ts` / `<Money>`.
- Screens are a server `page.tsx` that loads through `ownerRead`, plus a client component that writes through Server Actions (`src/server/<component>/actions.ts`, each an `ownerAction`).
- The server is the only owner check (see [`../security.md`](../security.md)). Rules live in `src/server/<component>/service.ts`; the schema in `src/server/db/schema.ts`.
- Confidential profit appears only on `/confidential`. The one exception: it counts in the company capital total and its Cash and Bank balances on Home and `/capital`, never as a separate figure.
- Company and investor money forms take a Cash + Bank split (empty = all cash; the two must sum to the amount).
- UI contract: [`../design/`](../design/README.md).

## Cross-screen known issues
- Checked 2026-12-24 on a production build with a throwaway MongoDB and sample data, at 360px and 1440px in a Chromium-based browser: every page opened with no console errors, overflow or clipped text; wording and figures identical to before; phone touch targets at least 44px; every create/edit/confirm drawer and dialog reachable with the sample data opened, fitted the screen, took keyboard focus and closed with Esc.
- Saved end-to-end at phone size (WebKit): add investor, investor deposit, investor withdrawal, company capital deposit, add car with investor funding, car expense, car sale, create investor statement, approve statement. (The old `/statements` page is removed; `/statements` now redirects to `/investors`.)
- Saved at 1440px: commissions add and delete; park and sell add car and Reserve; office expenses add; receivables/payables add; capital withdraw with its confirm; confidential add (amounts hidden, shown, hidden again after reload); login wrong-password message and Sign out from the sidebar.
- Opened but not saved: commission edit; park and sell sell, edit and cancel sale; office expenses edit, Mark paid and templates; capital transfer and reverse; investor transfer; car contribution add, edit and remove; sale edit; confidential remove; receivable settle, edit and delete. Receivables/payables: all row dialogs opened.
