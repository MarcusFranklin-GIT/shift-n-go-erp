---
name: profit-engine
description: Rules and worked examples for splitting a car sale between company and investors. Use whenever code or SQL touches sales, contributions, car expenses, ledger entries, profit%/loss% or investor balances.
---
# Profit engine (`record_car_sale(car_id, sale_price, sold_on)`, one transaction)
1. capital[party] = contributions + expenses that party paid
2. result = sale_price - sum(capital)
3. Profit: company = result x profit_pct_company/100; investors share rest pro-rata to capital.
4. Loss: company = |result| x loss_pct_company/100; investors pro-rata; cap each at their balance; excess -> company (`loss_absorbed`).
5. payout = capital +/- share; round to paisa; remainder to company; assert sum(payout) = sale_price.
6. Re-run (after % edit): delete this sale's ledger rows, insert new ones, same transaction.
7. Money stays in investor balance (reinvest) until `record_payout`.

Examples (₹) — full table in `docs/worked-examples.md`:
- E1 C 2,20,000 / A 3,10,000, sale 6,00,000, 50/50 -> C 2,55,000, A 3,45,000
- E2 C 1,40,000 / A 2,00,000 / B 1,00,000, sale 5,40,000, 60/40 -> 2,00,000 / 2,26,666.67 / 1,13,333.33
- E3 C 2,00,000 / A 2,00,000, sale 3,60,000 -> 1,80,000 each
- E4 C 3,00,000 / A 1,00,000 (whole balance), sale 1,00,000 -> A 0, C 1,00,000
- E5 company-owned 5,00,000, sale 5,80,000 -> C 5,80,000
- E6 E1 at 60/40 -> profit C 42,000, A 28,000
- P1 P&S owner price 4,00,000, final 4,30,000 -> income 30,000 on Sold only

Never: floats; investor split of commissions/office expenses; `private.*` in investor outputs.
