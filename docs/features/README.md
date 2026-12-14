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
| [investors.md](investors.md) | `/investors` | Investor list and add investor |
| [investor-detail.md](investor-detail.md) | `/investors/[id]` | Account, deposit, withdraw, history |
| [statements.md](statements.md) | `/statements` | Create, approve, payout |
| [statement-detail.md](statement-detail.md) | `/statements/[id]` | View and print one statement |
| [park-and-sell.md](park-and-sell.md) | `/park-sell` | Other people's cars sold for a fee |
| [commissions.md](commissions.md) | `/commissions` | Commission income |
| [office-expenses.md](office-expenses.md) | `/expenses` | Office costs and monthly templates |
| [receivables-payables.md](receivables-payables.md) | `/receivables-payables` | Money owed in and out |
| [confidential.md](confidential.md) | `/confidential` | Owner-only earnings |
| [capital.md](capital.md) | `/capital` | Company capital, deposits, withdrawals, log |

## Rules every screen shares
- Money is `numeric(14,2)`; totals come from SQL, never from JavaScript. Format with `src/lib/format.ts` / `<Money>`.
- Screens are a server `page.tsx` (loads data) plus a client component that calls Supabase from the browser. There are no Server Actions.
- Every table has RLS; every RPC checks `is_owner()`. Latest SQL definition = the newest migration that creates the function.
- Confidential profit appears only on `/confidential`. The one exception: it counts in the company capital total and its Cash and Bank balances on Home and `/capital`, never as a separate figure.
- Company money forms take a Cash + Bank split (empty = all cash; the two must sum to the amount).
- UI contract: [`../design/`](../design/README.md).

## Cross-screen known issues
- **Commas in amounts corrupt money** in forms still read with `parseFloat` (`4,00,000` is saved as `4`): investor add, deposit and withdraw, statement payout. Other money forms use `parseINR`.
- Form labels are not linked to inputs (`<Label>` without `htmlFor`) outside the login form.
- Default dates use `toISOString()` (UTC), so before 05:30 IST they show yesterday.
- `e2e/full-flow.spec.ts` uses labels and button names the UI does not have (for example "Registration number" vs "Registration no."), and CI does not run it.
