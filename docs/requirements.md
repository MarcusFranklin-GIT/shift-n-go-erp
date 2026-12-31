# Requirements (agreed)

Updated 2026-12-14. Full detail, findings and milestones: [`fix-plan.md`](fix-plan.md) (it wins if anything here disagrees).

## Vehicle types
- **Company-owned**: all money from the company.
- **Investor-funded**: money from investors, or from investors and the company. Any number of investors, any amounts.
- **Park & Sell**: someone else's car the business sells. Not stock and not an investment.

## Investors (accounts)
- Each investor is a separate record with an account: initial investment, add investment, withdraw.
- Shown per investor: deposited, withdrawn, total profit, total loss, amount in cars, free balance, net value, cars they are in. Reports monthly, yearly, all-time.
- **Total capital** = deposits - withdrawals + profit - loss. **Amount in cars** = their money in unsold cars (contributions + expenses they paid). **Free balance** = total capital - amount in cars. **Net value** = free balance + amount in cars. All derived, never stored.
- Free balance may go negative for a while (warning; no investing or withdrawing until it recovers). **Total capital may never go negative: block it with a warning.**
- Withdraw only up to the free balance. Payout only when the investor asks and the owner records it; otherwise money stays and can be reinvested.

## Adding a car
- Details, purchase price, purchase date, and who paid: company, investors, or both, with an amount each. Funding adds up to the purchase price (company takes the remainder by default).
- **No profit% / loss% on the form.**
- Investor dropdown shows only investors with free balance; an investor can't go into a car for more than their free balance.
- Car expenses count as money in the car for whoever paid them.
- Profit, investor shares and company profit appear only after the sale.

## Sale
- Car cost = purchase price + expenses. Profit = sale price - car cost (negative = loss).
- The dealer types each party's profit share by hand (company and each investor in the car); the last party auto-fills the remainder. Amounts can't exceed the total and must sum exactly to it. Loss works the same way.
- The split is decided per car by the dealer (often 50/50) and does not depend on how much each party put in.
- A preview shows the split and each investor's new balances before confirming.
- After the sale the investor's money in the car is free again, plus profit or minus loss.
- A sale can be edited later; corrections are reversing entries, with the same checks.

## Park & Sell
- Statuses: Available, Reserved, Sold, Unavailable (sold elsewhere or returned).
- Income = sold price − money given to the owner; never a loss, recorded only when Sold. A listing (a car available with another dealer or owner) names the car (make, model, year, optional registration number) and has no price; amounts are typed only on sale.

## Company items
- **Commissions** (car deal, both sides, and loans): company only, recorded when received, no investor split.
- **Office expenses**: company only. Recurring items create a monthly "Paid?" reminder; nothing is paid automatically.
- **Receivables / payables**: entered manually, kept separate from account balances. No car installments.

## Confidential profit
- Owner-only earnings, usually tied to a car, added to company capital.
- Own owner-only page. Enforced in the database. Never on investor views, statements, the general dashboard or the car page.

## Statements
- Investors receive PDF statements only; the owner approves each one. An approved statement is frozen; later changes show as adjustments on the next one.

## Users
- V1: one owner/admin login, sign-ups off. Roles come later.

## Later (not V1)
Public showroom page (photos, Available/Booked/Sold, hides cost and investors), investor portal, roles, tax/GST, reminders for receivables/payables.
