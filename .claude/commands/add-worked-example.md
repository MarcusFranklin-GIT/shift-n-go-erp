---
description: Add a new profit-engine worked example to the docs and as a failing test
argument-hint: <describe the scenario with amounts>
---
Scenario: $ARGUMENTS

1. Work it out by hand using the rules in the profit-engine skill. Show each party's capital, result, share and payout. Confirm payouts sum to the sale price.
2. Append it to `docs/worked-examples.md` with the next id (E7, E8...).
3. Use the test-writer agent to add a pgTAP test for it.
4. Run `supabase test db` and report whether the engine already passes it.
