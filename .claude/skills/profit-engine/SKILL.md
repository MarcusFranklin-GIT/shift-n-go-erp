---
name: profit-engine
description: Rules and worked examples for splitting a car sale between company and investors, and for investor balances. Use whenever code in src/server touches sales, contributions, car expenses, ledger entries, sale shares or investor balances.
---
# Profit engine v2 (full spec: `docs/fix-plan.md` sections 3 and 7)

Investor numbers (derived, never stored):
- total capital = sum(ledger: deposit + profit_share - loss_share - withdrawal + holding_charge_return)
  Holding charge returns are capital, never profit (not in deposited, profit or loss).
- in cars = contributions + expenses paid, on cars not Sold
- free balance = total capital - in cars (may go negative: warn); net value = total capital
- Total capital must never go negative: BLOCK with a message naming the investor and the most they can take.
- New contribution / investor-paid expense / withdrawal must be <= free balance (take the party lock first).
- Every money write takes its locks (car, then parties sorted, then `locks/company_capital`) inside one transaction, through the write gateway. Ledgers are insert-only.

Sale (`salesService.record(carId, salePrice, soldOn, buyer, shares)`, one transaction):
1. cost = purchase_price + expenses; result = sale_price - cost.
2. shares = dealer-typed amounts for company + parties with money in the car; each >= 0, <= |result|, sum = |result| exactly. Company-only car: all to company.
3. Post `profit_share` (+) or `loss_share` (-) per non-zero share; status Sold.
4. `salesService.edit`: reversing rows dated today + new rows, version + 1, same checks. Never update/delete ledger rows.
5. `salesService.preview` returns the same numbers plus warnings/errors without writing.

Examples (₹): Ravi deposits 5,00,000.
- W2 cost 4,20,000, sale 5,00,000, profit 80,000; Ravi 40,000 typed, company 40,000; Ravi total 5,40,000, free 5,40,000
- W4 profit 90,000; Ravi 30,000, Meena 15,000, company 45,000
- W5 loss 30,000; Ravi 15,000, company 15,000; Ravi total 4,85,000
- W6 Meena total 1,00,000, loss 1,50,000; Meena 1,20,000 -> BLOCK (-20,000); Meena 1,00,000 + company 50,000 OK
- W7 Ravi total 2,50,000 after loss, 3,00,000 still in car B -> free -50,000: warn, allowed
- P&S owner's money 4,00,000, sold 4,30,000 -> income 30,000 on Sold only (agreed price does not count)

Never: floats; profit%/loss% columns (removed); pro-rata splits; investor split of commissions/office expenses; `private.*` in investor, car or dashboard outputs.
