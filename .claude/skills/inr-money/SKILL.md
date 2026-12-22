---
name: inr-money
description: Formatting and arithmetic rules for rupee amounts in Shift N GO. Use when displaying, parsing or adding up money in TypeScript.
---
# Rupees

- DB: whole paise as int64 (`Long`). Write only through `toDbPaise()`; never store a JS float.
- Integer maths only in `src/server` (`src/server/money.ts`). Never add floats.
- Services return rupee numbers in the shapes of `src/lib/types.ts`; rupees appear only at the UI edge. Parse typed input to paise with the paise parser (`src/lib/paise.ts`), never `parseFloat`.
- Display: `new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' })` -> ₹3,45,000.00. Use `formatINR` / `<Money>` from `src/lib/format.ts` and `src/components/app`; parse input with `parseINR`.
- Input: allow "3,45,000" or "345000"; strip commas; max 2 decimals; reject negatives except where the field allows it.
- Timezone Asia/Kolkata for all dates shown.
