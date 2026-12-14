---
description: Plan one milestone, feature or bug with the Opus planner (run once per milestone, in a fresh session)
argument-hint: <F0..F8, feature or bug>
---
Use the planner agent for: $ARGUMENTS
When it returns, show its 5-line summary and the plan path. Ask the owner every question it listed (and any doubt of yours) with `AskUserQuestion`, write the answers into the plan, then ask for approval. Do not build before that. Otherwise don't read the plan into this session.
