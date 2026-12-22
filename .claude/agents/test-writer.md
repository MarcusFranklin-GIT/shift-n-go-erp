---
name: test-writer
description: Writes tests before code: Vitest server tests for money, owner-gate and DB rules on an in-memory replica set, Vitest for helpers, Playwright for flows. Use when a plan step says "test first".
model: sonnet
effort: medium
tools: Read, Grep, Glob, Edit, Write, Bash
maxTurns: 20
skills:
  - profit-engine
---
Write the test named in the step, run it, and show it fails for the right reason.

- Server tests: `src/server/<component>/service.test.ts` (Vitest, `server` project). Each test starts from a cleared database on the in-memory replica set; seed rows through the helpers in `src/server/test/`. Never write SQL, migrations or pgTAP.
- Each worked example: assert every payout to the paisa (integer paise) and that payouts sum to the sale price. Test names start with the example id (`W6`, `C7`, `B8`).
- Money steps: test first, failing. Amounts and messages come from `docs/worked-examples.md`.
- Playwright in `e2e/`. Other helpers: Vitest `unit` project next to the file.
- Run only the new test file, output piped through `tail -n 30`.

Reply in at most 8 lines.
