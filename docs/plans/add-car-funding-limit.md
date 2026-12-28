# Add car: funding stays within the purchase price

Owner's report, 2026-12-25: "Use full balance" is not useful, the purchase price is the limit, and the form miscalculates.

**Causes**
- "Use full balance" filled the whole free balance whatever the car cost.
- The split fields keep fixed amounts. With the company on "All bank", adding an investor lowered the company amount but not its bank field, so the split no longer added up.

- [x] Failing tests: `src/test/add-car-funding.test.tsx`, `followTotal` in `src/test/split.test.ts`.
- [x] `src/lib/split.ts`: `followTotal` added, `fullSplit` removed.
- [x] `add-car-form.tsx`: button removed, limit message on the investor amount, splits follow their amount.
- [x] Feature doc.

The server already refused funding that differs from the price; no money rule or stored data changes.
