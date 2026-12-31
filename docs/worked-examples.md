# Profit engine v2: rules and worked examples

Updated 2026-12-14. These replace the old E1-E6 examples (per-car profit%/loss%, pro-rata split, per-car loss cap), which no longer apply.
Every example here becomes a Vitest test under `src/server`. Add a new example here **before** changing any money rule. Same text as section 7 of [`fix-plan.md`](fix-plan.md).

## Rules in short
1. Car cost = purchase price + expenses. Result = sale price - car cost (positive profit, negative loss).
2. The dealer types each party's share of the profit (or loss). Only the company and parties with money in the car. Each share >= 0 and <= total; shares sum exactly to the total, to the paisa. The last party auto-fills the remainder in the UI.
3. Post one `profit_share` (+) or `loss_share` (-) ledger row per party with a non-zero share. Money in the car becomes free again because the car is Sold.
4. Block if any investor's total capital (deposits - withdrawals + profit - loss + holding charges returned) would go below zero. Warn (don't block) if free balance goes negative.
5. Edits post reversing rows, then new rows, dated an **entry date** the owner can pick (default: the sale date; today if that is not after an affected investor's latest approved statement). The entry date must be after the latest approved statement period of every investor whose share changes. Approved statements never change.
6. Sale date and entry date are never after today (IST).

## Examples (all amounts in ₹)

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
- January statement stays exactly as approved (closing 5,40,000). The next statement (1 February to today) opens at 5,40,000, has the lines −40,000 and +30,000 (the reversal is labelled "Adjustment" on screen), and closes at 5,30,000.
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
- Edit checks: a party left out of the shares takes 0 and is still checked. Arun deposits 1,00,000 into a car with company 1,00,000. Sold 2,40,000, all 40,000 to Arun. Arun withdraws 1,40,000. Edit the price to 2,00,000 (break-even) → **BLOCKED**: Arun's total capital would be −40,000, even though Arun has no new share.
- A loss edit: Meena deposits 1,00,000 into a car with company 3,00,000. Sold 2,80,000 (loss 1,20,000): Meena 60,000, company 60,000 → total capital 40,000. Edit to Meena 80,000 / company 40,000 → **allowed**: total capital 20,000, free 20,000, no warning.


**W16. Approve only an ended period**
- A statement can be approved only from the day after its period ends (IST). Approving one whose period ends today or later is BLOCKED: "This statement period ends on 31 Dec 2026. Approve it after that date." It stays a draft (ST10).

**W17. A party is listed once**
- Each party, the company included, has at most one share in a sale and at most one funding row on a new car. Each row is checked on its own, so a repeat would pass checks its total fails.
- W6 car (MH-12, Meena 1,00,000 + company 3,00,000, sold 2,50,000, loss 1,50,000): shares Meena 75,000 + Meena 75,000 → **BLOCKED** (her total capital would be −50,000): "Meena is listed more than once in the shares". Company 75,000 twice → the same message with the company's name. The preview shows the error and the save refuses; nothing is written.
- New car for 1,50,000 funded Meena 75,000 + Meena 75,000 with 1,00,000 free → **BLOCKED**: "Meena is listed more than once in the funding". Company 75,000 twice → the same message with the company's name. No car is created.
- Tested in Vitest.

**W18. Two-way sale split (company typed)**
- Car: W4 car, company 2,00,000, Ravi 3,00,000, Meena 1,00,000; profit 90,000; displayed order Meena, Ravi, company.
- **a** (owner's example) Nothing typed, company 45,000: rest 45,000 -> Meena 22,500, Ravi 22,500, whatever each invested.
- **b** Ravi 30,000, Meena 15,000, then company 60,000: rest 30,000 at 2:1 -> Ravi 20,000, Meena 10,000.
- **c** Ravi 30,000, Meena blank, company 50,000 -> Ravi stays 30,000, Meena 10,000. Company 70,000 instead: 30,000 exceeds the rest 20,000 -> Ravi 20,000, Meena 0.
- **d** Ravi 0, Meena 0 typed, company 45,000 -> 22,500 each.
- **e** Paise: nothing typed, company 44,999.99: rest 45,000.01 -> Meena 22,500.01, Ravi 22,500.00 (leftover paisa to the first displayed).
- **f** After (a), price falls to 6,80,000 (profit 80,000): company stays 45,000; rest 35,000 -> 17,500 each.
- **g** Company 1,00,000 -> error "Company share cannot be more than the total ₹90,000.00"; nothing recalculated.
- **h** After (a), Ravi typed 30,000: Meena stays 22,500, company becomes 37,500.
- **i** W6 loss 1,50,000 (company + Meena): company 50,000 -> Meena 1,00,000, allowed. Company 30,000 -> Meena 1,20,000, BLOCKED by the server with the W6 message.
- **j** Three investors (Arun, Meena, Ravi) and the company, profit 90,000: Ravi 30,000 typed, company 40,000 -> Ravi stays 30,000, Arun 10,000, Meena 10,000.
- **k** After (a), Ravi typed 30,000 (Meena stays 22,500, company 37,500), then company 50,000: Meena's 22,500 was only a suggestion, so she is blank -> Ravi 30,000, Meena 10,000.
- **l** Company 90,000 (both investors 0), Ravi typed 10,000, then company 60,000: Meena's 0 was only a suggestion -> Ravi 10,000, Meena 20,000.

## Car expenses: who can pay

Setup for CE1 to CE3: Ravi deposits 3,00,000, Meena 1,02,000, Asha 50,000. Company capital 10,00,000. KA-08 bought for 6,00,000: company 2,00,000, Ravi 3,00,000, Meena 1,00,000. "Paid by" lists the company, Ravi (₹0 free) and Meena (₹2,000 free), not Asha.

**CE1. Investor with 0 free**
- Ravi (0 free) pays 5,000: BLOCKED "Ravi has only ₹0.00 free". Nothing saved.

**CE2. Investor with some free**
- Meena (2,000 free) pays 5,000: BLOCKED. She pays 2,000: saved; in cars 1,02,000, free 0.

**CE3. Investor not in the car**
- Asha (50,000 free, not in the car) pays 1,000: BLOCKED "Asha has no money in this car...". On a company-only car she is also BLOCKED, and the car stays `company_owned`.

**CE4. Contribution removed after an expense**
- Asha adds 10,000 to KA-08, pays 1,000, then her contribution is removed. The 1,000 row stays: it can be changed to 1,500 or 500, or removed. A new expense by Asha is BLOCKED. (Then remove the row.)

**CE5. Company pays, sale split**
- Continues CE2, where Meena paid 2,000. Company pays repairs 18,000. Cost 6,20,000, sold 7,10,000, profit 90,000, typed company 45,000, Ravi 22,500, Meena 22,500. Gets back: company 2,63,000 (2,00,000 + 18,000 + 45,000), Ravi 3,22,500 (3,00,000 + 22,500), Meena 1,24,500 (1,00,000 + 2,000 + 22,500). Sum 7,10,000. Company capital 10,45,000.

## Company capital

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

## Company capital: Cash and Bank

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

## Company capital: Position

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

## Investor accounts: Cash and Bank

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

## Park & Sell sale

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

## Holding charge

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

## Checks every test makes
- Shares sum exactly to the profit or loss.
- No investor's total capital below zero.
- Editing a sale gives the same balances as a fresh sale with the new split.
- Confidential profit never appears in any investor, car or dashboard output.

## Statements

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
