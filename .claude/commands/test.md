---
description: Run tests/lint/typecheck through the Haiku test-runner and get only failures back
argument-hint: [db|unit|lint|types|e2e|all]
---
Use the test-runner agent to run: ${ARGUMENTS:-all}. Report its summary as is.
