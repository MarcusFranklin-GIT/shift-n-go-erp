/**
 * Step 22: every table that had an audit trigger still writes an audit row. Ports the
 * trigger checks of supabase/tests/00002 and 00004 (write.test.ts only checks cars).
 * app_owner is covered by auth/login.test.ts.
 */
import { describe, expect, it } from "vitest";

import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import { runTx } from "./tx";
import { insert } from "./write";

const { db, client } = testDb();

describe("audit rows", () => {
  it.each([
    "parties",
    "cars",
    "car_contributions",
    "car_expenses",
    "car_sales",
    "ledger_entries",
    "statements",
    "capital_entries",
    "ps_cars",
    "commissions",
    "office_expense_templates",
    "office_expenses",
    "receivables_payables",
    "confidential_profits",
  ])("00002/00004: an insert into %s is audited", async (name) => {
    const values = goodRows[name]();
    for (const key of ["_id", "created_at", "updated_at", "deleted_at", "line_no"]) {
      delete values[key];
    }
    const row = await runTx({ client, db, userId: "user-1" }, (tx) => insert(tx, name, values));

    expect(
      await db.collection("audit_log").findOne({ table_name: name, row_id: row._id })
    ).toMatchObject({ action: "INSERT", changed_by: "user-1" });
  });
});
