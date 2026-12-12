# Requirements (agreed)

## Vehicle types
- **Company-owned**: all capital from the company.
- **Investor-funded**: capital from the company plus any number of investors, any amounts.
- **Park & Sell**: someone else's car the business sells. Not stock and not an investment.

## Funding and split
- Funding is a list of contributions (company + N investors).
- Each car has a profit% and loss% for the company (default 50/50). Editable, even after the sale. Company% + investors% must total 100.
- Expenses paid by a party count as that party's capital.

## Sale
- Final price is entered at sale; the listed price is only a guide.
- Profit = sale price - (capital + expenses).
- Capital is returned to each payer first, then profit (or loss) is split.
- Loss beyond an investor's balance is absorbed by the company. An investor balance never goes negative.

## Park & Sell
- Statuses: Available, Reserved, Sold, Unavailable (sold elsewhere or returned).
- Income = final price - owner's price, recorded only when Sold.

## Company items
- **Commissions** (car deal, both sides, and loans): company only, recorded when received, no investor split.
- **Office expenses**: company only. Recurring items create a reminder asking "Paid?"; nothing is paid automatically.
- **Receivables / payables**: entered manually, kept separate from account balances. No car installments.

## Confidential profit
- Owner-only earnings, usually tied to a car, added to company capital.
- Has its own owner-only page. Enforced in the database. Never appears in investor views or statements.

## Investors
- Receive PDF statements only; the owner approves each statement before it is final.
- Payout is a separate company action. Default is to reinvest.

## Users
- V1: one owner/admin login. Roles come later.

## Later (not V1)
Public showroom page (photos, Available/Booked/Sold, hides cost and investors), investor portal, roles, tax/GST, reminders for receivables/payables.
