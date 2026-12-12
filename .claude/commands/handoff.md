---
description: Save where we are to docs/progress.md so the next session can start with /clear
model: haiku
allowed-tools: Read, Edit, Write, Bash(git status), Bash(git diff --stat)
---
Append to `docs/progress.md` (max 8 lines): date, milestone, steps done this session, files touched (from `git diff --stat`), failing tests if any, the exact next step.
Then tell me: "Saved. Run /clear and start the next session with /progress."
