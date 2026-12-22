---
name: owner-access
description: How Shift N GO locks data to the single owner on MongoDB, with the server as the only gate (ownerRead, ownerAction, requireOwner) and a restricted database role. Use when adding a page, Server Action, collection or service function.
---
# Owner-only server pattern

The database has no row rules. The server is the gate. Every route that reads or writes data goes through one of two wrappers in `src/server/auth/`:

```ts
// reads, used by Server Components and pages
export const loadCars = ownerRead(async (owner) => carsService.list(owner.id));

// writes, used by Server Actions (src/server/<component>/actions.ts)
export const recordSale = ownerAction(schema, async (owner, input) => salesService.record(input));
```

- `requireOwner()` runs inside both wrappers. A page must call `ownerRead` itself; a layout check does not protect a page.
- The database handle is only available inside the wrappers (`src/server/db/client.ts` is `server-only`).
- Server Actions are public endpoints: every input is parsed with zod before use (blocks `{ "$gt": "" }` style injection).
- `ownerAction` returns `{ data, error: { message } | null }`. Business errors use `UserError`; anything else is logged and shown as a generic message.
- Lint rule: `mongodb` and `@/server/db/*` may be imported only under `src/server`. Only `src/server/confidential/` and the capital total may import `confidential_profits`.
- Collections: one strict validator and indexes each, in `src/server/db/schema.ts`. The app database user has only `find` + `insert` on append-only collections (`ledger_entries`, `capital_entries`, `audit_log`, `statement_lines`, `car_sale_shares`) and no `remove` on business collections. Setup uses a separate admin user.
- Test: `src/server/auth/*.test.ts` covers signed-out and non-owner refusal, and that every export of every `actions.ts` is an `ownerAction`.
- Storage: none in use. Statements print from the browser.
