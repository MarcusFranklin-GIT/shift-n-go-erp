# Office expenses: purpose, paid to, description

## Goal
On `/expenses` the main field is the **purpose** of the expense. Who was paid and a detailed description are both optional.

**Done when:** Add and Edit ask for "Purpose" (required), "Paid to (optional)" and "Description (optional)"; the list shows the last two only when filled; expenses saved before the change still open, edit, get paid and unpaid; no capital figure or log row changes; tests, lint and typecheck pass; feature doc updated.

## What is involved
| Area | Where |
| --- | --- |
| Form, list, templates | `src/app/(protected)/expenses/{expense-form,expenses-list,template-manager}.tsx` |
| Shared field (new) | `src/components/ui/textarea.tsx`, `src/components/app/form-field.tsx`, `src/components/app/index.ts` |
| Service, actions | `src/server/office-expenses/{service,actions}.ts` |
| Validator | `src/server/db/schema.ts` 531-547 (`office_expenses` only) |
| Type | `src/lib/types.ts` 26-38 (`OfficeExpense`) |

- Locks: unchanged (`locks/company_capital`, as today). Indexes: none. Gateway hooks: unchanged.
- Reads `name`, needs no change: Home's due expenses (`dashboard/service.ts` 103 picks its fields), capital log label (`capital/hooks.ts` 167), `generateDue`.
- No money rule changes, so no new worked example.

## Design
- The stored field stays `name`, shown as "Purpose". No data migration. The message "Enter a name." becomes "Enter the purpose." in the expense and template forms and in `actions.ts` 14.
- New on `office_expenses`: `paid_to` and `description`, text or null.
- Templates: label and message only (question 1).
- The capital log does not get `paid_to`; its `counterparty` for office expenses stays null.

### Validator: the fields must be `optional`
`strict()` makes every normal field required and rejects unknown ones, on inserts and updates (level strict, action error). So:
- As normal `textOrNull` fields they would be **required**, and every update of an existing expense (edit, mark paid, mark unpaid) would fail with error 121.
- Use `{ optional: { paid_to: textOrNull, description: textOrNull }, checks: [splitCheck] }`, as `receivables_payables` does. An old row without them is then valid.
- The gateway adds no defaults. MongoDB returns nothing for a missing field, so `toExpense` must set `paid_to: row.paid_to ?? null` and the same for `description`.

### Not sent, blank, filled
One helper in the service: not sent stays `undefined`, blank becomes null, text is trimmed. `insert` and `update` drop `undefined`, so an edit that does not send a field leaves it alone, and reminders from `generateDue` simply lack both fields. The form always sends both; an emptied field clears the stored value.

### Editing the text of a paid row
Already posts nothing: `syncCapital` returns early when the amount and the bank part are unchanged. The form resends the stored split, which gives the same amounts. The existing log row therefore **keeps its old label**; only a later amount or split change writes a new row with the new purpose, and its reversal keeps the old label. Same as today; leave it.

### Deploy order: `pnpm db:setup`, then the new code
| Code | Validator | Result |
| --- | --- | --- |
| old | new | Works. Old edits leave the new fields alone. |
| new | old | Every Add and Edit fails (121), even with both fields blank. Mark paid, mark unpaid and reminders work. |

Rolling back the code alone is safe. Do not run an older `db:setup` once a row has the new fields: every update of that row would fail.

## Overlap with uncommitted work (`remove-info-prices`)
That change is half built, so some tests outside this plan already fail in the working tree. Do not fix, revert or commit any of it.
- `src/server/db/schema.test.ts`: has its edits near 294-316. Ours is only the `office_expenses` entry of `bad` (158-162).
- `src/server/test/rows.ts`: has its edits. **We do not touch it**: the "rejects any missing field" test loops over these rows, so an optional field added there would fail.
- `src/server/db/schema.ts`, `src/lib/types.ts`, `docs/data-model.md`, `docs/progress.md`: clean now, but its later steps edit them (different lines).
- Commit by hunk in any file that holds both changes; check `git diff --cached` before committing. Our other files do not overlap.

## Steps
- [x] **0. test-runner: baseline.** Run `pnpm test`, `pnpm typecheck`, `pnpm lint` and note what already fails.
- [x] **1. test-writer: failing tests.**
  - `src/server/office-expenses/service.test.ts`: change "Enter a name." (249) to "Enter the purpose.", and add:
    - create with `" Ravi "` and `"  "` stores "Ravi" and null; create without them reads back null for both;
    - an edit that sends neither keeps both; sending null or blank clears them;
    - a paid row with a cash and bank split: changing purpose, paid to and description through `updateExpense` leaves accounts, split and the whole log, labels included, unchanged;
    - an old row, inserted directly without the fields (`goodRows.office_expenses()`), reads as null and can be edited, marked paid and marked unpaid;
    - a reminder from a template reads back null for both.
  - `src/server/db/schema.test.ts`, `bad.office_expenses`: `["paid to as a number", { paid_to: 5 }]`, `["description as a number", { description: 5 }]`. These already pass (unknown field today); they guard the type later.
  - New `src/test/office-expense-form.test.tsx`: render `ExpensesList` with the actions and `next/navigation` mocked (pattern: `car-money-split-error.test.tsx`):
    - no "Name" field; an empty Purpose shows "Enter the purpose." and does not save;
    - saving with only Purpose and Amount sends null for both optional fields;
    - both are sent when typed, and Edit is prefilled; Description is a `textarea`;
    - the list shows them when filled and no "Paid to" text when empty (phone cards and table both render in jsdom: use `getAllBy`).
  - Check: the new tests fail for the expected reason, apart from the two `bad` cases.
- [x] **2. db-builder: server.** `schema.ts` (optional fields as above), `types.ts` (`paid_to: string | null`, `description: string | null`), `service.ts` (`ExpenseInput` gets both as optional, helper in `create` and `edit`, `?? null` in `toExpense`), `actions.ts` (`z.string().nullish()` for both on create and update, new message).
  - Check: `office-expenses/service.test.ts` and the `office_expenses` cases of `schema.test.ts` pass; no new failures against step 0.
- [x] **3. ui-builder: multi-line field.** No multi-line field exists; receivables and commissions use a one-line `TextField`. Add `ui/textarea.tsx` (native `<textarea>` with the look and states of `ui/input.tsx`, without the fixed height) and `TextAreaField` in `form-field.tsx`: same props as `TextField`, through `FormField`, 3 rows, 16px text. Export it from `index.ts`.
  - Check: lint and typecheck add no new errors.
- [x] **4. ui-builder: screen.** Read `docs/features/office-expenses.md` first.
  - `expense-form.tsx`: "Purpose" in place of "Name"; after "Due on" add "Paid to (optional)" (`TextField`) and "Description (optional)" (`TextAreaField`). Send trimmed text or null. Picking a template still fills only purpose and amount.
  - `expenses-list.tsx`: header "Purpose". In that same cell, below the purpose, "Paid to ..." and the description as small muted lines, only when filled. A separate column would print an empty "Paid to:" on every phone card. Keep line breaks in the description, and let the column wrap: table cells are `whitespace-nowrap` by default.
  - `template-manager.tsx`: label "Purpose" and the new message.
  - Check: `office-expense-form.test.tsx` passes; lint and typecheck add no new errors.
- [x] **5. test-runner, then main session: verify.** Full `pnpm test`, compared with step 0. Run `pnpm db:setup` on the local database, then in a browser at 360px and 1440px: add with only a purpose; add with a long multi-line description; edit an old expense; edit the text of a paid one and check `/capital` has no new row.
- [x] **6. small-edit: docs.** `docs/features/office-expenses.md` (Today; Data, including optional fields and the `db:setup` order; Rules: text edits post nothing and do not relabel the log; one change-log line), `docs/data-model.md` 52, one line in `docs/progress.md`.
- [x] **7. main session: commit** this change's hunks only (see Overlap).

## Risks
- `pnpm db:setup` forgotten on a database: no expense can be added or edited there until it is run.
- Existing expenses where a person's name was typed will show that name as the purpose until edited.

## Open questions (answered by the owner 2026-12-31: relabel only)
1. **Should monthly templates also store "Paid to" and "Description", copied into each month's expense?** Useful if the rent always goes to the same person. Recommended: no, only relabel for now; both can be typed on the monthly expense, and adding them to templates later is a small change.
