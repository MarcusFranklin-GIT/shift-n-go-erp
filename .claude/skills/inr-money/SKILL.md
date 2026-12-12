---
name: inr-money
description: Formatting and arithmetic rules for rupee amounts in Shift N GO. Use when displaying, parsing or adding up money in TypeScript.
---
# Rupees

- DB: `numeric(14,2)`. Supabase returns these as strings: keep them as strings or convert to integer paise (`Math.round(Number(x) * 100)`) before adding.
- Never add floats. Sum in SQL where possible.
- Display: `new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })` -> ₹3,45,000.00. Wrap in `lib/money.ts` as `formatINR`.
- Input: allow "3,45,000" or "345000"; strip commas; max 2 decimals; reject negatives except where the field allows it.
- Percentages: integers or 2 decimals; company% + investor% must be exactly 100.
- Timezone Asia/Kolkata for all dates shown.
