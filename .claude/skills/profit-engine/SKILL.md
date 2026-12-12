---
name: profit-engine
description: Rules and worked examples for splitting a car sale between the company and investors. Use whenever code or SQL touches sales, contributions, car expenses, ledger entries, profit%/loss% or investor balances.
---
# Profit engine

## Steps (one transaction, function `record_car_sale(car_id, sale_price, sold_on)`)
1. capital[party] = sum(contributions) + sum(expenses paid by party)
2. total = sum(capital); result = sale_price - total
3. If result >= 0: company_share = result * profit_pct_company / 100; investors share the rest pro-rata to capital.
4. If result < 0: company_loss = |result| * loss_pct_company / 100; investor loss pro-rata; cap each investor at their balance; excess -> company (`loss_absorbed`).
5. payout[party] = capital[party] + share (or - loss). Round to paisa; remainder to company. Assert sum(payout) = sale_price.
6. Delete prior ledger entries for this sale (if re-run) and insert new ones: capital_return, profit_share / loss_share, loss_absorbed.
7. Money stays in investor balance (reinvest) until `record_payout`.

## Worked examples (₹)
- E1: C 2,20,000 (incl 20k exp), A 3,10,000 (incl 10k exp); sale 6,00,000; 50/50 -> profit 70,000; C 2,55,000, A 3,45,000.
- E2: C 1,40,000, A 2,00,000, B 1,00,000; sale 5,40,000; 60/40 -> C 2,00,000, A 2,26,666.67, B 1,13,333.33.
- E3: C 2,00,000, A 2,00,000; sale 3,60,000; 50/50 -> each 1,80,000.
- E4: C 3,00,000, A 1,00,000 (whole balance); sale 1,00,000 -> A 0, C 1,00,000; company absorbs 50,000 extra.
- E5: company-owned 5,00,000; sale 5,80,000 -> C 5,80,000.
- E6: E1 re-run at 60/40 -> C profit 42,000, A 28,000.
- P1: Park & Sell owner price 4,00,000, final 4,30,000 -> income 30,000 on Sold only.

## Never
- Floats for money. Splitting commissions/office expenses with investors. Touching `private.*` from this engine's investor outputs.
