---
description: Pre-merge review of money and security changes (Opus money review + Sonnet security checklist)
---
Run the profit-engine-reviewer agent and the security-auditor agent in parallel on the current branch (money code under `src/server`, Vitest server tests, owner gate). Merge their findings into one list by severity, max 20 lines.
