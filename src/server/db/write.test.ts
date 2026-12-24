import { randomUUID } from "node:crypto";
import { Long, type Document } from "mongodb";
import { describe, expect, it } from "vitest";

import { UserError } from "../errors";
import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import { lock } from "./locks";
import { clock, runTx, type Tx } from "./tx";
import { insert, isCalendarDate, update } from "./write";

const { db, client } = testDb();
const run = <T>(work: (tx: Tx) => Promise<T>) => runTx({ client, db, userId: "user-1" }, work);

/** A valid row without what the gateway fills in. */
function values(name: string, over: Document = {}): Document {
  const row = goodRows[name]();
  for (const key of ["_id", "created_at", "updated_at", "deleted_at", "line_no"]) delete row[key];
  return { ...row, ...over };
}

const create = (name: string, over: Document = {}) =>
  run((tx) => insert(tx, name, values(name, over)));
const change = (name: string, id: string, patch: Document, options?: { bySale: boolean }) =>
  run((tx) => update(tx, name, id, patch, options));

const count = (name: string) => db.collection(name).countDocuments();
const audits = () =>
  db.collection("audit_log").find({}, { promoteLongs: false }).sort({ changed_at: 1 }).toArray();

describe("insert and update", () => {
  it("fill the id, the times and the ledger line order", async () => {
    const now = new Date("2026-03-01T00:00:00Z");
    const real = clock.now;
    clock.now = () => now;
    try {
      const rows = await run(async (tx) => [
        await insert(tx, "ledger_entries", values("ledger_entries")),
        await insert(tx, "ledger_entries", values("ledger_entries")),
      ]);
      expect(rows.map((r) => r.line_no)).toEqual([0, 1]);
      expect(rows[0]).toMatchObject({ created_at: now, updated_at: now, deleted_at: null });
      expect(rows[0]._id).not.toBe(rows[1]._id);
      expect(rows[0].amount).toBe(100);
    } finally {
      clock.now = real;
    }
  });

  it("write audit rows that match before and after", async () => {
    const car = await create("cars");
    const before = await db.collection("cars").findOne({}, { promoteLongs: false });
    await change("cars", car._id, { expected_price: paise(45_000_000) });
    const after = await db.collection("cars").findOne({}, { promoteLongs: false });

    const [first, second] = await audits();
    expect(first).toMatchObject({
      table_name: "cars",
      row_id: car._id,
      action: "INSERT",
      old_data: null,
      changed_by: "user-1",
    });
    expect(first.new_data).toEqual(before);
    expect(second).toMatchObject({ action: "UPDATE", row_id: car._id });
    expect(second.old_data).toEqual(before);
    expect(second.new_data).toEqual(after);
    expect(second.new_data.expected_price).toEqual(Long.fromNumber(45_000_000));
  });

  it("do not audit the tables that had no audit trigger", async () => {
    await create("car_sale_shares");
    await create("statement_lines");
    expect(await count("audit_log")).toBe(0);
  });

  it("return null for a row that is not there", async () => {
    expect(await change("cars", randomUUID(), { make: "x" })).toBeNull();
    expect(await count("audit_log")).toBe(0);
  });

  it("refuse to change the id", async () => {
    const row = await create("commissions");
    await expect(change("commissions", row._id, { _id: randomUUID() })).rejects.toThrow(
      "id cannot be changed"
    );
    await expect(change("commissions", row._id, { id: randomUUID() })).rejects.toThrow(
      "id cannot be changed"
    );
  });

  it.each(["ledger_entries", "capital_entries", "car_sale_shares", "statement_lines"])(
    "offer insert only on %s",
    async (name) => {
      await expect(change(name, randomUUID(), { note: "x" })).rejects.toThrow("insert only");
    }
  );

  it("do not take audit, lock or login collections", async () => {
    for (const name of ["audit_log", "locks", "session", "nothing"]) {
      await expect(run((tx) => insert(tx, name, {}))).rejects.toThrow("gateway");
    }
  });
});

describe("rollback", () => {
  it("saves nothing when the transaction throws", async () => {
    await expect(
      run(async (tx) => {
        await insert(tx, "cars", values("cars"));
        await insert(tx, "ledger_entries", values("ledger_entries"));
        throw new UserError("stop");
      })
    ).rejects.toThrow("stop");
    expect([await count("cars"), await count("ledger_entries"), await count("audit_log")]).toEqual([
      0, 0, 0,
    ]);
  });

  it("undoes earlier rows when a later one fails validation", async () => {
    await expect(
      run(async (tx) => {
        await insert(tx, "cars", values("cars"));
        await insert(tx, "cars", values("cars", { purchase_price: 100 }));
      })
    ).rejects.toMatchObject({ code: 121 });
    expect([await count("cars"), await count("audit_log")]).toEqual([0, 0]);
  });
});

describe.each([
  ["car_contributions", "cannot modify contributions on a sold car"],
  ["car_expenses", "cannot modify expenses on a sold car"],
])("sold-car lock on %s", (name, message) => {
  it("blocks add, change and removal, and nothing else", async () => {
    const car = await create("cars");
    const row = await create(name, { car_id: car._id });
    await change("cars", car._id, { status: "Sold" }, { bySale: true });

    await expect(create(name, { car_id: car._id })).rejects.toThrow(message);
    await expect(change(name, row._id, { amount: paise(200) })).rejects.toThrow(message);
    await expect(run((tx) => update(tx, name, row._id, { deleted_at: tx.now }))).rejects.toThrow(
      message
    );
    expect(await count(name)).toBe(1);

    await change("cars", car._id, { status: "Available" }, { bySale: true });
    expect(await change(name, row._id, { amount: paise(200) })).toMatchObject({ amount: 200 });
  });
});

describe("car field guard", () => {
  it("keeps the purchase price and Sold status for the sale functions", async () => {
    const car = await create("cars");
    await expect(change("cars", car._id, { purchase_price: paise(1) })).rejects.toThrow(
      "purchase_price cannot be changed after creation"
    );
    await expect(change("cars", car._id, { status: "Sold" })).rejects.toThrow(
      "sold status can only be changed by sale functions"
    );
    await change("cars", car._id, { purchase_price: paise(40_000_000), status: "Reserved" });

    await change("cars", car._id, { status: "Sold" }, { bySale: true });
    await expect(change("cars", car._id, { status: "Available" })).rejects.toThrow(
      "sold status can only be changed by sale functions"
    );
    expect(await change("cars", car._id, { make: "Tata" })).toMatchObject({ status: "Sold" });
  });
});

describe("calendar dates", () => {
  it.each(["2026-02-28", "2024-02-29", "2026-12-31"])("accepts %s", (value) => {
    expect(isCalendarDate(value)).toBe(true);
  });

  it.each(["2026-02-30", "2026-02-29", "2026-04-31", "2026-13-01", "0000-01-01", "15/01/2026"])(
    "rejects %s",
    (value) => {
      expect(isCalendarDate(value)).toBe(false);
    }
  );

  it("are checked on insert and update", async () => {
    const message = 'date/time field value out of range: "2026-02-30"';
    await expect(create("cars", { purchased_on: "2026-02-30" })).rejects.toThrow(message);
    const row = await create("office_expenses");
    await expect(change("office_expenses", row._id, { paid_on: "2026-02-30" })).rejects.toThrow(
      message
    );
    expect(await change("office_expenses", row._id, { paid_on: null })).not.toBeNull();
  });
});

describe("locks", () => {
  /** A withdrawal that checks the balance first, as a service would. */
  const withdraw = (party: string) =>
    run(async (tx) => {
      await lock(tx, { parties: [party] });
      const rows = await tx.db
        .collection("ledger_entries")
        .find({ party_id: party }, { session: tx.session })
        .toArray();
      const balance = rows.reduce((sum, r) => sum + r.amount, 0);
      // Hold the transaction open so the two really overlap.
      await new Promise((resolve) => setTimeout(resolve, 20));
      if (balance < 100) throw new UserError("not enough");
      await insert(
        tx,
        "ledger_entries",
        values("ledger_entries", { party_id: party, type: "withdrawal", amount: paise(-100) })
      );
    });

  it("never let two writers both pass", async () => {
    for (let i = 0; i < 10; i++) {
      const party = await create("parties", { name: `p${i}` });
      await create("ledger_entries", { party_id: party._id });

      const results = await Promise.allSettled([withdraw(party._id), withdraw(party._id)]);
      expect(results.map((r) => r.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(await db.collection("ledger_entries").countDocuments({ party_id: party._id })).toBe(2);
    }
  });

  it("take car, parties and capital without auditing", async () => {
    const car = await create("cars");
    const party = await create("parties");
    const before = await count("audit_log");
    await run((tx) => lock(tx, { car: car._id, parties: [party._id, party._id], capital: true }));

    expect((await db.collection("cars").findOne({}))?.lock_v).toBe(1);
    expect((await db.collection("parties").findOne({ name: "Asha" }))?.lock_v).toBe(1);
    expect((await db.collection("locks").findOne({}))?.lock_v).toBe(1);
    expect(await count("audit_log")).toBe(before);
  });
});
