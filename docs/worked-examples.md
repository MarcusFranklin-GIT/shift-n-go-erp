# Profit engine: rules and worked examples

Every example here becomes a pgTAP test. Add a new example here **before** changing any money rule.

## Steps (one transaction, every time a sale is recorded or its % is edited)
1. Each party's capital = their contributions + car expenses they paid.
2. Total capital = sum of all capital.
3. Result = final sale price - total capital. Positive = profit, negative = loss.
4. Profit: company gets profit x company profit%; investors share the rest in proportion to capital *(assumption, see open questions)*.
5. Loss: company takes loss x company loss%; investors share the rest in proportion to capital. Each investor's loss is capped at their balance; the excess is added to the company's loss. Investor balance never goes below zero.
6. Payout per party = capital + profit share (or - loss share). Payouts must sum exactly to the sale price; any paisa left from rounding goes to the company.
7. Post ledger entries. Money stays in the investor's balance (reinvest) until the owner records a payout.

## Examples (all amounts in ₹)

| # | Case | Capital | Sale | Split (company/investors) | Result |
| --- | --- | --- | --- | --- | --- |
| E1 | Investor-funded, profit | Company 2,00,000 + 20,000 expenses = 2,20,000; A 3,00,000 + 10,000 expenses = 3,10,000; total 5,30,000 | 6,00,000 | 50/50 | Profit 70,000. Company 2,20,000 + 35,000 = **2,55,000**. A 3,10,000 + 35,000 = **3,45,000**. |
| E2 | Two investors, profit | Company 1,00,000 + 40,000 expenses = 1,40,000; A 2,00,000; B 1,00,000; total 4,40,000 | 5,40,000 | 60/40 | Profit 1,00,000. Company 60,000. Investors 40,000 by capital: A 26,666.67, B 13,333.33. Payouts **2,00,000 / 2,26,666.67 / 1,13,333.33**. |
| E3 | Loss inside balance | Company 2,00,000; A 2,00,000; total 4,00,000 | 3,60,000 | 50/50 | Loss 40,000, 20,000 each. Each gets back **1,80,000**. |
| E4 | Loss beyond investor balance | Company 3,00,000; A 1,00,000 (A's whole balance); total 4,00,000 | 1,00,000 | 50/50 | Loss 3,00,000. A's half (1,50,000) capped at 1,00,000; company absorbs 50,000 extra. A gets **0** (balance 0). Company loss 2,00,000, gets back **1,00,000**. |
| E5 | Company-owned | Company 5,00,000 | 5,80,000 | 100/0 | Profit 80,000, all to company. Company gets **5,80,000**. |
| E6 | % edited after sale | Same as E1 | 6,00,000 | 50/50 changed to 60/40 | Old entries reversed. Company profit **42,000**, A **28,000**. Audit log keeps both. |
| P1 | Park & Sell | Owner's price 4,00,000 | 4,30,000 | n/a | Income **30,000** to company, only when status becomes Sold. |

If a % is edited after that period's investor statement is approved, the approved PDF stays unchanged; the difference shows as an adjustment line on the next statement.

## Checks every test makes
- Sum of payouts = sale price, to the paisa.
- No investor balance below zero.
- Re-running after a % edit gives the same result as a fresh run with the new %.
