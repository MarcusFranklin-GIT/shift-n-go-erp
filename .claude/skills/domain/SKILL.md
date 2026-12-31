---
name: domain
description: Shift N GO business vocabulary and rules (parties, contributions, Park & Sell, commissions, confidential profit, statements). Use when a task needs to understand what a business term means.
---
# Domain words
- **Party**: the company (one row) or an investor.
- **Investor account**: deposits, withdrawals, profit, loss. Total capital, amount in cars, free balance, net value are derived (see `profit-engine`).
- **Contribution**: money a party put into a car; limited to the investor's free balance.
- **Car expense**: cost on a car; counts as money in the car for whoever paid it.
- **Sale shares**: profit or loss amounts the dealer types per party at sale; sum exactly to the total. No profit%/loss%.
- **Ledger**: every change to a party's capital (deposit, withdrawal, profit_share, loss_share); append-only.
- **Park & Sell (P&S)**: someone else's car we sell. Income = sold price - owner's money (owner_paid), only on Sold; never a loss. Our share = sold price - owner's money. Statuses Available / Reserved / Sold / Unavailable.
- **Commission**: car-deal (buyer or seller side) or loan; company only; recorded when received.
- **Office expense**: company only; recurring ones create a "Paid?" reminder, never auto-paid.
- **Receivable / payable**: manual, separate from balances, no installments.
- **Confidential profit**: owner-only earnings in `private` schema, optional car link, adds to company capital, never in investor data, the car page or the dashboard.
- **Statements (three)**: investor (monthly or yearly, on the investor page; approve freezes a snapshot), car (whole life, on the car page), owner/company (monthly or yearly, on `/capital`, no balances). Sales, deposits and withdrawals dated inside an approved investor period are refused. Withdrawal (payout) only on investor request; default reinvest.

Full rules: `docs/fix-plan.md` section 3. Not in V1: roles, showroom, investor portal, tax, reminders for receivables.
