# Test strategy

Money rules are tested first and hardest, because a wrong split is the most expensive bug.

| Layer | Tool | Covers |
| --- | --- | --- |
| Server (`src/server/**/*.test.ts`) | Vitest on an in-memory MongoDB replica set with auth | Services and money rules, validators and indexes, app role, write gateway, login, refusal of signed-out and non-owner, confidential marker, parity with `test/parity.json` |
| Lint rules | Vitest (`lint-rules.test.ts`) | Database and confidential imports stay where allowed |
| Unit (`src/**/*.test.{ts,tsx}` outside `server`) | Vitest, jsdom | Helpers and components |
| Screens | Playwright (`e2e/full-flow.spec.ts`, phone viewport) | Login, investor, capital deposit, car, expense, sale, statement approval, withdrawal |

CI runs all of these on pushes and pull requests to `main`.

Not covered: most screens in a browser, desktop layout, printing.

Rule: new money rule -> worked example in [`worked-examples.md`](worked-examples.md) -> failing test -> code.

## Isolation

- One replica set per run; each test file takes its own database (`src/server/test/`).
- Server tests never touch the local Docker database. `pnpm db:seed` and the end-to-end test do.
