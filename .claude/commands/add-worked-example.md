---
description: Add a profit-engine worked example to the docs and as a failing test
argument-hint: <scenario with amounts>
model: opus
---
Scenario: $ARGUMENTS
1. Work it out with the profit-engine skill rules; show capital, result, shares, payouts; confirm payouts sum to sale.
2. Append it to `docs/worked-examples.md` (next id) and one line to the profit-engine skill.
3. Use the test-writer agent to add the failing Vitest test (`service.test.ts` under `src/server`, name starts with the example id). Report in 8 lines.
