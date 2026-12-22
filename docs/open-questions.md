# Open questions

Updated 2026-12-22. Answered business questions are folded into [`requirements.md`](requirements.md) and [`fix-plan.md`](fix-plan.md) (section 9 has the live list and defaults).

Answered for the MongoDB port (2026-12-22):
- Atlas free tier while building, a paid tier with backups before real accounts; Mumbai.
- Only test data: start empty, copy nothing.
- Owner-only protection in server code is accepted.

Open:
- Should a deposit or withdrawal dated inside an approved statement period be blocked?
- Is an authenticator code (MFA) needed before real data?
