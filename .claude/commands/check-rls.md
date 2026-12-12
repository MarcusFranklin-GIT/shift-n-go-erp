---
description: Verify every table is owner-only and confidential data cannot leak
---
Use the security-auditor agent to run its full checklist against the current branch. Also run `supabase test db -- rls` if present. Report a table of each table/schema with RLS on/off and policy name, then any findings.
