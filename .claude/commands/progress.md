---
description: Show milestone progress from docs/progress.md and plan checkboxes (cheap)
model: haiku
allowed-tools: Read, Grep, Glob
---
Read `docs/progress.md`. Grep `docs/plans/*.md` for `- [ ]` and `- [x]` counts per file.
Reply as a table: milestone | steps done/total | next step. Max 12 lines.
