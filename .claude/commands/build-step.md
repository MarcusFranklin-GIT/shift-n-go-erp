---
description: Build the next unchecked step of a milestone plan with the cheap builder agents
argument-hint: <M0..M7> [step number]
---
1. Grep `docs/plans/$1.md` for the first unchecked step (or step $2). Read only that step.
2. Hand it to the agent the step names (db-builder, ui-builder, test-writer or small-edit), passing the step text verbatim.
3. Use the test-runner agent to verify.
4. On pass, tick the step in the plan (`- [x]`) and append one line to `docs/progress.md`.
5. Reply in 5 lines. Stop after ONE step.
