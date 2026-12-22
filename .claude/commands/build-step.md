---
description: Build the next unchecked step of a milestone plan with the cheap builder agents
argument-hint: <F0..F8> [step number]
---
0. No plan file, unanswered owner questions or no approval yet: stop and run `/plan-milestone` first.
1. Grep `docs/plans/$1.md` for the first unchecked step (or step $2). Read only that step.
2. Hand it to the agent the step names (db-builder, ui-builder, test-writer or small-edit), passing the step text verbatim.
3. Use the test-runner agent to verify (`pnpm test --run`, `pnpm lint --quiet`, `pnpm typecheck`).
4. Check the feature files in `docs/features/` for this step were updated; if not, use small-edit to do it. Then tick the step in the plan (`- [x]`) and append one line to `docs/progress.md`.
5. Reply in 5 lines. Stop after ONE step. If it was the plan's last step and tests pass, commit this change's files only (branch first if on `main`; no push).
