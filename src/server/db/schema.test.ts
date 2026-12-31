import { Long, type Document } from "mongodb";
import { describe, expect, it } from "vitest";

import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import { applySchema, COLLECTIONS } from "./schema";

const { db } = testDb();

const DOC_VALIDATION_FAILURE = 121;

/** Insert into an emptied collection, so unique indexes and fixed ids don't get in the way. */
async function insert(name: string, row: Document) {
  await db.collection(name).deleteMany({});
  return db.collection(name).insertOne(row);
}

const validated = Object.keys(COLLECTIONS).filter((name) => COLLECTIONS[name].validator);

const ID = "00000000-0000-4000-8000-000000000001";
/** What approval freezes on a statement; `lines` are its cars. */
const carLine = (): Document => ({
  car_id: ID,
  name: "Maruti Swift",
  reg_no: "KA-01",
  state: "sold",
  sold_on: "2026-01-20",
  invested: paise(100),
  profit: paise(-100),
});

const snapshot = (...cars: Document[]): Document => ({
  deposited: paise(100),
  withdrawn: paise(0),
  profit: paise(-100),
  holding_returned: paise(0),
  in_cars: paise(0),
  cars,
});

const without = (row: Document, field: string): Document =>
  Object.fromEntries(Object.entries(row).filter(([key]) => key !== field));


/** [label, fields to overwrite] for each collection; on top of the generic cases below. */
const bad: Record<string, [string, Document][]> = {
  app_owner: [
    ["a second owner id", { _id: "owner2" }],
    ["no user", { user_id: null }],
  ],
  audit_log: [
    ["unknown action", { action: "TRUNCATE" }],
    ["text as data", { new_data: "x" }],
  ],
  parties: [["unknown kind", { kind: "dealer" }]],
  cars: [
    ["zero price", { purchase_price: paise(0) }],
    ["price as int", { purchase_price: 100 }],
    ["price as double", { purchase_price: 1.5 }],
    ["price above numeric(14,2)", { purchase_price: paise(100_000_000_000_000) }],
    ["zero expected price", { expected_price: paise(0) }],
    ["unknown status", { status: "Scrapped" }],
    ["unknown kind", { kind: "leased" }],
    ["fractional year", { year: 2020.5 }],
    ["bad date", { purchased_on: "15/01/2026" }],
    ["id that is not a UUID", { _id: "car-1" }],
  ],
  car_contributions: [
    ["zero amount", { amount: paise(0) }],
    ["cash without bank", { cash_amount: paise(100) }],
    ["bank without cash", { bank_amount: paise(100) }],
    ["negative cash", { cash_amount: paise(-1), bank_amount: paise(101) }],
  ],
  car_expenses: [
    ["zero amount", { amount: paise(0) }],
    ["cash without bank", { bank_amount: null }],
    ["negative bank", { bank_amount: paise(-1) }],
  ],
  car_sales: [
    ["zero price", { sale_price: paise(0) }],
    ["return cash without bank", { return_cash: paise(1) }],
    ["negative return", { return_cash: paise(-1), return_bank: paise(0) }],
    ["no version", { version: null }],
    ["return without bank", { investor_returns: [{ party_id: ID, cash: paise(1) }] }],
    [
      "return with an extra key",
      { investor_returns: [{ party_id: ID, cash: paise(1), bank: paise(0), note: "x" }] },
    ],
    [
      "return with opposite signs",
      { investor_returns: [{ party_id: ID, cash: paise(1), bank: paise(-1) }] },
    ],
  ],
  car_sale_shares: [["negative share", { amount: paise(-1) }]],
  ledger_entries: [
    ["unknown type", { type: "gift" }],
    ["float amount", { amount: 0.1 }],
    ["no party", { party_id: null }],
    ["transfer with an amount", { type: "transfer", cash_amount: paise(100) }],
    ["transfer with no cash", { type: "transfer", amount: paise(0) }],
    ["transfer of zero cash", { type: "transfer", amount: paise(0), cash_amount: paise(0) }],
    ["deposit cash above the amount", { cash_amount: paise(101) }],
    ["deposit cash below 0", { cash_amount: paise(-1) }],
    [
      "withdrawal cash above 0",
      { type: "withdrawal", amount: paise(-100), cash_amount: paise(1) },
    ],
    [
      "withdrawal cash below the amount",
      { type: "withdrawal", amount: paise(-100), cash_amount: paise(-101) },
    ],
    ["cash on a profit share", { type: "profit_share", cash_amount: paise(1) }],
    ["holding return cash above the amount", { type: "holding_charge_return", cash_amount: paise(101) }],
    ["holding return cash below 0", { type: "holding_charge_return", cash_amount: paise(-1) }],
    [
      "holding reversal cash above 0",
      { type: "holding_charge_return", amount: paise(-100), cash_amount: paise(1) },
    ],
  ],
  statements: [
    ["period backwards", { period_to: "2025-12-31" }],
    ["unknown status", { status: "sent" }],
    ["snapshot that is not an object", { snapshot: "frozen" }],
    ["snapshot without a figure", { snapshot: without(snapshot(), "in_cars") }],
    ["snapshot with an extra figure", { snapshot: { ...snapshot(), closing: paise(1) } }],
    ["snapshot with a float amount", { snapshot: { ...snapshot(), profit: 0.1 } }],
    ["snapshot without its cars", { snapshot: without(snapshot(), "cars") }],
    ["snapshot car without a figure", { snapshot: snapshot(without(carLine(), "profit")) }],
    ["snapshot car with an extra key", { snapshot: snapshot({ ...carLine(), note: "x" }) }],
    ["snapshot car with a float amount", { snapshot: snapshot({ ...carLine(), invested: 0.1 }) }],
    ["snapshot car with an unknown state", { snapshot: snapshot({ ...carLine(), state: "gone" }) }],
  ],
  statement_lines: [["float amount", { amount: 0.1 }]],
  capital_entries: [
    [
      "zero amount and zero bank",
      {
        amount: paise(0),
        bank_amount: paise(0),
        cash_amount: paise(0),
        direction: "transfer",
        category: "transfer",
        reason: null,
      },
    ],
    [
      "zero amount outside a transfer",
      { amount: paise(0), bank_amount: paise(5), cash_amount: paise(-5), direction: "transfer" },
    ],
    ["bank above amount", { bank_amount: paise(1001), cash_amount: paise(-1) }],
    ["negative bank on money in", { bank_amount: paise(-1), cash_amount: paise(1001) }],
    ["cash not amount - bank", { cash_amount: paise(1) }],
    ["wrong direction", { direction: "out" }],
    ["unknown category", { category: "gift", reason: null }],
    ["deposit without reason", { reason: null }],
    ["deposit with a withdrawal reason", { reason: "salary" }],
    ["reason on another category", { category: "commission" }],
    ["unknown source", { source_table: "parties" }],
  ],
  ps_cars: [
    ["zero owner price", { owner_price: paise(0) }],
    ["zero expected price", { expected_price: paise(0) }],
    ["unknown status", { status: "Gone" }],
    ["Sold without price", { status: "Sold", sold_on: "2026-01-20", owner_paid: paise(1) }],
    ["Sold without date", { status: "Sold", final_price: paise(1), owner_paid: paise(1) }],
    ["Sold without owner's money", { status: "Sold", final_price: paise(1), sold_on: "2026-01-20" }],
    [
      "zero owner's money",
      { status: "Sold", final_price: paise(1), sold_on: "2026-01-20", owner_paid: paise(0) },
    ],
    [
      "owner's money above the sold price",
      { status: "Sold", final_price: paise(1), sold_on: "2026-01-20", owner_paid: paise(2) },
    ],
    ["owner's money while not Sold", { owner_paid: paise(1) }],
    ["price while not Sold", { final_price: paise(1) }],
    ["date while not Sold", { sold_on: "2026-01-20" }],
    ["cash without bank", { cash_amount: paise(1) }],
    ["fractional year", { year: 2020.5 }],
    ["number as make", { make: 5 }],
  ],
  commissions: [
    ["unknown kind", { kind: "tip" }],
    ["negative amount", { amount: paise(-1) }],
    ["cash without bank", { cash_amount: paise(1) }],
  ],
  office_expense_templates: [
    ["day 0", { day_of_month: 0 }],
    ["day 32", { day_of_month: 32 }],
    ["zero amount", { amount: paise(0) }],
  ],
  office_expenses: [
    ["zero amount", { amount: paise(0) }],
    ["paid as text", { paid: "no" }],
    ["cash without bank", { cash_amount: paise(1) }],
    ["paid to as a number", { paid_to: 5 }],
    ["description as a number", { description: 5 }],
  ],
  receivables_payables: [
    ["unknown direction", { direction: "loan" }],
    ["zero amount", { amount: paise(0) }],
    ["cash without bank", { cash_amount: paise(1) }],
    ["car id that is not a UUID", { car_id: "car-1" }],
    ["a null car id", { car_id: null }],
    ["a holding charge we would pay", { car_id: ID, direction: "payable" }],
    ["a receiver without a car", { received_by_party_id: ID, settled: true, settled_on: "2026-01-20" }],
    ["a receiver on a pending entry", { car_id: ID, received_by_party_id: ID }],
    ["a receiver that is not a UUID", { car_id: ID, received_by_party_id: "ravi" }],
  ],
  confidential_profits: [
    ["zero amount", { amount: paise(0) }],
    ["unknown account", { account: "upi" }],
  ],
  locks: [
    ["another lock id", { _id: "other" }],
    ["negative seq", { seq: -1 }],
  ],
};

describe("validators", () => {
  it("cover all 18 tables plus locks", () => {
    expect(validated).toHaveLength(19);
    expect(Object.keys(goodRows).sort()).toEqual([...validated].sort());
    expect(Object.keys(bad).sort()).toEqual([...validated].sort());
  });

  describe.each(validated)("%s", (name) => {
    const rejects = async (row: Document) => {
      await expect(insert(name, row)).rejects.toMatchObject({ code: DOC_VALIDATION_FAILURE });
    };

    it("accepts a good row", async () => {
      await expect(insert(name, goodRows[name]())).resolves.toBeTruthy();
    });

    it("rejects an unknown field", async () => {
      await rejects({ ...goodRows[name](), extra: 1 });
    });

    it("rejects any missing field", async () => {
      for (const field of Object.keys(goodRows[name]()).filter((f) => f !== "_id")) {
        const row = goodRows[name]();
        delete row[field];
        await rejects(row);
      }
    });

    it.each(bad[name])("rejects %s", async (_label, change) => {
      await rejects({ ...goodRows[name](), ...change });
    });
  });

  it("accept the other allowed shapes", async () => {
    await insert("capital_entries", {
      ...goodRows.capital_entries(),
      amount: paise(0),
      bank_amount: paise(500),
      cash_amount: paise(-500),
      direction: "transfer",
      category: "transfer",
      reason: null,
    });
    await insert("capital_entries", {
      ...goodRows.capital_entries(),
      amount: paise(-1000),
      bank_amount: paise(-1000),
      cash_amount: Long.ZERO,
      direction: "out",
      category: "withdrawal",
      reason: "salary",
    });
    await insert("ps_cars", {
      ...goodRows.ps_cars(),
      status: "Sold",
      final_price: paise(300),
      owner_paid: paise(300),
      sold_on: "2026-01-20",
      cash_amount: paise(300),
      bank_amount: paise(0),
    });
    for (const change of [
      { type: "transfer", amount: Long.ZERO, cash_amount: paise(500) },
      { type: "transfer", amount: Long.ZERO, cash_amount: paise(-500) },
      { cash_amount: Long.ZERO },
      { cash_amount: paise(100) },
      { type: "withdrawal", amount: paise(-100), cash_amount: paise(-40) },
      { type: "profit_share", cash_amount: Long.ZERO },
    ]) {
      await insert("ledger_entries", { ...goodRows.ledger_entries(), ...change });
    }
    for (const investor_returns of [
      [],
      [{ party_id: ID, cash: paise(100), bank: paise(200) }],
      [
        { party_id: ID, cash: paise(-100), bank: paise(-200) },
        { party_id: ID, cash: paise(-100), bank: Long.ZERO },
        { party_id: ID, cash: Long.ZERO, bank: paise(200) },
      ],
    ]) {
      await insert("car_sales", { ...goodRows.car_sales(), investor_returns });
    }
  });

  it("accept a holding charge: pending, received, and the new ledger type with cash", async () => {
    const settled = { car_id: ID, settled: true, settled_on: "2026-01-20" };
    const cash = { cash_amount: paise(40), bank_amount: paise(60) };
    for (const change of [
      { car_id: ID },
      { car_id: ID, received_by_party_id: null },
      { ...settled, ...cash, received_by_party_id: null },
      { ...settled, ...cash, received_by_party_id: ID },
      { received_by_party_id: null }, // a manual entry
    ]) {
      await insert("receivables_payables", { ...goodRows.receivables_payables(), ...change });
    }
    for (const change of [
      { cash_amount: paise(100) },
      { cash_amount: paise(40) },
      { amount: paise(-100), cash_amount: paise(-40) },
    ]) {
      await insert("ledger_entries", {
        ...goodRows.ledger_entries(),
        type: "holding_charge_return",
        car_id: ID,
        ...change,
      });
    }
  });

  it("ST5: accept a statement with a frozen snapshot, with and without cars", async () => {
    const unsold = { ...carLine(), state: "in_stock", reg_no: null, sold_on: null, profit: null };
    const adjusted = { ...carLine(), state: "adjusted", invested: null };
    for (const frozen of [snapshot(), snapshot(carLine(), unsold, adjusted)]) {
      await insert("statements", { ...goodRows.statements(), snapshot: frozen });
    }
  });

  it("PS8: allow cars and P&S cars with and without the old price fields", async () => {
    const old: Record<string, Document[]> = {
      cars: [{}, { expected_price: null }, { expected_price: paise(200) }],
      ps_cars: [
        {},
        { owner_price: null, expected_price: null },
        { owner_price: paise(100), expected_price: paise(200) },
      ],
    };
    for (const [name, changes] of Object.entries(old)) {
      for (const change of changes) await insert(name, { ...goodRows[name](), ...change });
    }
  });

  it("allow P&S cars with, without and with null car details", async () => {
    for (const change of [
      {},
      { make: "Maruti", model: "Swift", year: 2018, reg_no: "KA01AB1234" },
      { make: null, model: null, year: null, reg_no: null },
    ]) {
      await insert("ps_cars", { ...goodRows.ps_cars(), ...change });
    }
  });

  it("PS7: an old car with an expected price still takes a lock counter update", async () => {
    const row: Document = { ...goodRows.cars(), expected_price: paise(200) };
    await insert("cars", row);
    await db.collection("cars").updateOne({ _id: row._id }, { $inc: { lock_v: 1 } });
    expect(await db.collection("cars").findOne({ _id: row._id })).toMatchObject({
      expected_price: 200,
      lock_v: 1,
    });
  });

  it("allow a lock counter on cars and parties", async () => {
    for (const name of ["cars", "parties"]) {
      const row = goodRows[name]();
      await insert(name, row);
      await db.collection(name).updateOne({ _id: row._id }, { $inc: { lock_v: 1 } });
    }
  });

  it("also check updates", async () => {
    const row = goodRows.cars();
    await insert("cars", row);
    await expect(
      db.collection("cars").updateOne({ _id: row._id }, { $set: { purchase_price: 5 } })
    ).rejects.toMatchObject({ code: DOC_VALIDATION_FAILURE });
  });
});

describe("unique indexes", () => {
  const duplicate = { code: 11000 };
  const gone = new Date();

  it("allow one active company", async () => {
    const company = () => ({ ...goodRows.parties(), kind: "company" });
    const parties = db.collection("parties");
    await expect(parties.insertOne(company())).rejects.toMatchObject(duplicate);
    await parties.insertOne({ ...company(), deleted_at: gone });
  });

  it("allow one active sale per car", async () => {
    const first = goodRows.car_sales();
    const again = () => ({ ...goodRows.car_sales(), car_id: first.car_id });
    const sales = db.collection("car_sales");
    await sales.insertOne(first);
    await expect(sales.insertOne(again())).rejects.toMatchObject(duplicate);
    await sales.insertOne({ ...again(), deleted_at: gone });
  });

  it("allow one live holding charge per car", async () => {
    const first = { ...goodRows.receivables_payables(), car_id: ID };
    const again = () => ({ ...goodRows.receivables_payables(), car_id: ID });
    const entries = db.collection("receivables_payables");
    await entries.insertOne(first);
    await expect(entries.insertOne(again())).rejects.toMatchObject(duplicate);
    await entries.insertOne({ ...again(), deleted_at: gone });
    // Manual entries have no car and are not limited.
    await entries.insertOne(goodRows.receivables_payables());
    await entries.insertOne(goodRows.receivables_payables());
  });

  it("keep capital seq unique", async () => {
    const entries = db.collection("capital_entries");
    await entries.insertOne(goodRows.capital_entries());
    await expect(entries.insertOne(goodRows.capital_entries())).rejects.toMatchObject(duplicate);
  });
});

describe("setup", () => {
  const snapshot = async () => ({
    collections: (await db.listCollections().toArray())
      .map((c) => [c.name, "options" in c ? c.options : null])
      .sort(),
    indexes: await Promise.all(
      Object.keys(COLLECTIONS)
        .sort()
        .map((name) => db.collection(name).indexes())
    ),
    company: await db.collection("parties").find().toArray(),
    locks: await db.collection("locks").find().toArray(),
  });

  it("runs again without changing anything", async () => {
    await db
      .collection<{ _id: string }>("locks")
      .updateOne({ _id: "company_capital" }, { $set: { seq: 7 } });
    const before = await snapshot();
    await applySchema(db);
    await applySchema(db);
    expect(await snapshot()).toEqual(before);
    expect(before.company).toHaveLength(1);
    expect(before.locks).toMatchObject([{ seq: 7 }]);
  });

  it("puts a changed validator back", async () => {
    await db.command({ collMod: "parties", validator: {} });
    await applySchema(db);
    await expect(insert("parties", { _id: "x" })).rejects.toMatchObject({
      code: DOC_VALIDATION_FAILURE,
    });
  });
});
