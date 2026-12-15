# UI/UX audit (2026-12-15)

Scope: every route under `src/app`, read from code. **No screen was viewed in a browser**, so layout,
spacing, focus order, dark mode and contrast are not verified.
Per-screen detail lives in [`features/`](features/README.md); component rules are in `CLAUDE.md`.

## Findings and what was done

### Across the app
| Finding | Severity | Status |
| --- | --- | --- |
| `4,00,000` typed in a money field was saved as `4` | High | Fixed: one amount parser, invalid text is rejected |
| Save and load errors ignored; dialogs closed as if they had worked | High | Fixed: `useAction`, `Alert`, shared error page |
| Delete, settle, paid, payout, approve, withdraw had no confirm | High | Fixed: `ConfirmDialog` naming the amount |
| Default dates used UTC (yesterday before 05:30 IST) | Medium | Fixed in the UI (`lib/date.ts`); some SQL still uses UTC |
| Labels not linked to inputs | Medium | Fixed: shared field components |
| Every screen built its own cards, dialogs, tables and headers | Medium | Fixed: `components/app` and one tone set |
| Create and edit forms in centred modals or separate pages | Medium | Fixed: drawers (side panel on laptop, bottom sheet on phone) |
| Wide tables on phones | Medium | Fixed: `DataTable` stacks into cards |
| No loading or error state | Medium | Fixed |
| Navigation defined in several places; "Money" tab opened Commissions | Low | Fixed: `lib/nav.ts` |

### By screen
| Screen | Fixed |
| --- | --- |
| Car sale | Confirm stayed disabled on normal splits; edit did not prefill shares; company now listed last and auto-filled |
| Sale edit (SQL) | Reversal dates, double-counted shares, only the current version is reversed |
| Car detail | Contributions and expenses can be edited and removed |
| Add car | Could be submitted twice |
| Statements | Drafts started at 0; payout showed total capital instead of free balance; old `record_payout` dropped |
| Login and shell | Redirect loop for a non-owner; open redirect in `/auth/callback` |
| Confidential | Amounts masked until revealed |
| Home, Commissions, Park & Sell, Expenses, Receivables | Errors, confirms, delete and edit actions, investor total from `investor_positions` |
| Capital | Moved to shared components; withdraw and reverse confirm; date range and page checks |

## Still open

Needs database work or a decision:
- Capital reversals, "sold this month", expense reminders and `record_ps_sale` use the UTC date.
- A sale edit's company capital entry is dated by `sold_on`, not the edit day (as `plans/capital.md` specifies).
- `ps_cars` can be set to Sold by a direct update; mark paid and settle are direct table writes (golden rule 4).
- No one-row-per-month rule for templated office expenses.
- Contribution edits can leave funding different from the purchase price.
- `remove_car_expense` does not recompute `cars.kind`.

Missing features (not built):
- Car status Reserved/Unavailable, car filters, days in stock, photos, tabs, documents, car editing.
- Investor edit/remove, their cars, reports tab and statement list.
- Draft statement delete, statement PDF, "company profit this month", MFA, e2e in CI.

## Not verified
- Anything visual (see above).
- `e2e/full-flow.spec.ts` was rewritten for the new UI but has not been run.
- `20261223000000_flow_bug_fixes.sql` passed pgTAP in rolled-back transactions; it is not applied to any database.
