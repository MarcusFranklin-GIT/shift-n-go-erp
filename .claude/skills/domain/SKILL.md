---
name: domain
description: Shift N GO business vocabulary and rules (parties, contributions, Park & Sell, commissions, confidential profit, statements). Use when a task needs to understand what a business term means.
---
# Domain words
- **Party**: the company (one row) or an investor.
- **Contribution**: capital a party put into a car.
- **Car expense**: cost on a car; counts as capital of whoever paid it.
- **Profit% / Loss%**: company share per car, default 50/50, editable even after sale (engine re-runs).
- **Ledger**: every money movement per party; balances are computed from it.
- **Park & Sell (P&S)**: someone else's car we sell. Income = final price - owner's price, only on Sold. Statuses Available / Reserved / Sold / Unavailable.
- **Commission**: car-deal (buyer or seller side) or loan; company only; recorded when received.
- **Office expense**: company only; recurring ones create a "Paid?" reminder, never auto-paid.
- **Receivable / payable**: manual, separate from balances, no installments.
- **Confidential profit**: owner-only earnings in `private` schema, optional car link, adds to company capital, never in investor data.
- **Statement**: investor PDF; draft -> owner approves -> locked. Payout is a separate action; default reinvest.

Full rules: `docs/requirements.md`. Not in V1: roles, showroom, investor portal, tax, reminders for receivables.
