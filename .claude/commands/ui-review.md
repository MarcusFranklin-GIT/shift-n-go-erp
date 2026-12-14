---
description: Audit an existing screen or route against the design contract and list fixes (read-only)
argument-hint: <route or component path, e.g. /dashboard or src/app/(app)/cars/page.tsx>
---
Audit: $ARGUMENTS

Read-only. Do NOT edit any file.

1. Read `docs/design/project-profile.yaml` and `docs/design/README.md`. From
   `docs/design/ui-contract.md` read only §23 (QA checklist) and §25 (anti-pattern watchlist): grep
   for `^## 23` and `^## 25` and read those ranges. Pull other sections only when a finding needs them.
2. Glob for the route's page, layout and the components it uses; read only those files.
3. Check against §23, §25 and the README's app-specific rules. Look especially for:
   - hard-coded colours, sizes or timings instead of tokens; spacing off the 4px scale
   - missing empty, loading, error or disabled states
   - money not in INR Indian grouping, not right-aligned, or summed in the browser
   - confidential profit visible outside owner-only views, or not masked by default
   - money actions without a confirm dialog that names the amounts
   - touch targets under 44px, missing labels or focus styles, colour-only meaning
   - title case or ALL CAPS text, vague button labels ("Submit", "OK")
   - phone layout problems at 360px (horizontal scroll, cramped tables)
4. Skip sections marked not applicable in the README.

Reply with a numbered fix list, most severe first, at most 25 lines. Each line: severity
(blocker / should / nice), `file:line`, the problem, the fix, and the rule it breaks (e.g. "§23
States"). End with one line: overall verdict and whether to run `/ui` on this screen.
