---
description: Run tests/lint/typecheck through the Haiku test-runner and get only failures back
argument-hint: [server|unit|lint|types|e2e|all]
---
Use the test-runner agent to run: ${ARGUMENTS:-all} (server = `pnpm test --run src/server`, unit = `pnpm test --run --project unit`, all = `pnpm test`, plus lint, typecheck and e2e on request). Tests are Vitest on an in-memory replica set; no database reset. Report its summary as is.
