/**
 * Conversion of the old price fields: worked example PS9 (docs/plans/ps-owner-payout.md).
 *
 * Contract:
 *   convertPrices(db, { apply: boolean }): Promise<{
 *     cars: number;      // `cars` documents that still had `listed_price` when the run began
 *     ps_cars: number;   // the same for `ps_cars`
 *     blocked: string[]; // ids of old Sold `ps_cars` with owner_price > final_price
 *   }>
 * The counts are the same with and without `apply`. It writes only when `apply` is true and
 * `blocked` is empty; a blocked run resolves (does not throw) with nothing changed, neither
 * documents nor validators.
 */
import { randomUUID } from "node:crypto";
import type { Document } from "mongodb";
import { describe, expect, it } from "vitest";

import { cancelSale, income } from "../park-sell/service";
import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import { convertPrices } from "./convert-prices";
import { applySchema } from "./schema";
import { runTx } from "./tx";

const { db, client } = testDb();

/** Whole rupees -> stored paise. */
const r = (rupees: number) => paise(rupees * 100);

const rows = (name: string) => db.collection<Document & { _id: string }>(name);
const all = (name: string) => rows(name).find().sort({ _id: 1 }).toArray();
const validators = async () =>
  (await db.listCollections({ name: { $in: ["cars", "ps_cars"] } }).toArray())
    .map((c) => [c.name, (c as { options?: Document }).options?.validator])
    .sort();

const snapshot = async () => ({
  cars: await all("cars"),
  ps_cars: await all("ps_cars"),
  capital_entries: await all("capital_entries"),
  audit_log: await all("audit_log"),
});

function oldCar(listed: number | null, extra: Document = {}) {
  const row: Document = { ...goodRows.cars(), listed_price: listed === null ? null : r(listed) };
  delete row.expected_price;
  return { ...row, ...extra } as Document & { _id: string };
}

function oldPsCar(extra: Document = {}) {
  const row: Document = {
    ...goodRows.ps_cars(),
    owner_price: r(400000),
    listed_price: r(450000),
  };
  delete row.expected_price;
  delete row.owner_paid;
  return { ...row, ...extra } as Document & { _id: string };
}

const sold = (price: number) => ({
  status: "Sold",
  final_price: r(price),
  sold_on: "2026-01-15",
  cash_amount: r(Math.abs(price - 400000)),
  bank_amount: r(0),
});

/** Old documents, as the previous version left them: the new validators are not there yet. */
async function seedOld() {
  for (const name of ["cars", "ps_cars"]) await db.command({ collMod: name, validator: {} });
  const id = randomUUID();
  await rows("cars").insertMany([
    oldCar(450000),
    oldCar(null),
    oldCar(300000, { deleted_at: new Date("2026-01-16T00:00:00Z") }),
  ]);
  await rows("ps_cars").insertMany([
    oldPsCar({ _id: id, ...sold(430000) }),
    oldPsCar(),
    oldPsCar({ deleted_at: new Date("2026-01-16T00:00:00Z") }),
  ]);
  await rows("capital_entries").insertOne({
    ...goodRows.capital_entries(),
    _id: randomUUID(),
    amount: r(30000),
    bank_amount: r(0),
    cash_amount: r(30000),
    category: "park_sell",
    reason: null,
    source_table: "ps_cars",
    source_id: id,
  });
  await rows("locks").updateOne({ _id: "company_capital" }, { $set: { seq: 1 } });
  return id;
}

/** The old document with the price renamed; owner_paid for ps_cars only. */
function converted(name: string, old: Document) {
  const { listed_price, ...rest } = old;
  const next: Document = { ...rest, expected_price: listed_price };
  if (name === "ps_cars") next.owner_paid = old.status === "Sold" ? old.owner_price : null;
  return next;
}

describe("PS9 convertPrices", () => {
  it("without apply only reports", async () => {
    await seedOld();
    const before = await snapshot();
    const rules = await validators();

    expect(await convertPrices(db, { apply: false })).toMatchObject({
      cars: 3,
      ps_cars: 3,
      blocked: [],
    });

    expect(await snapshot()).toEqual(before);
    expect(await validators()).toEqual(rules);
  });

  it("apply converts, soft-deleted rows too; income and capital entries are unchanged", async () => {
    const id = await seedOld();
    const before = await snapshot();

    expect(await convertPrices(db, { apply: true })).toMatchObject({
      cars: 3,
      ps_cars: 3,
      blocked: [],
    });

    const after = await snapshot();
    expect(after.cars).toEqual(before.cars.map((row) => converted("cars", row)));
    expect(after.ps_cars).toEqual(before.ps_cars.map((row) => converted("ps_cars", row)));
    expect(after.capital_entries).toEqual(before.capital_entries);
    expect(after.audit_log).toEqual(before.audit_log);
    expect(await rows("ps_cars").findOne({ _id: id })).toMatchObject({
      owner_paid: 400000 * 100,
      expected_price: 450000 * 100,
    });
    expect(await income({ db })).toBe(30000);

    // The new validators are in place and accept the converted sale.
    await runTx({ client, db, userId: "owner" }, (t) => cancelSale(t, id));
    expect(await income({ db })).toBe(0);
    await expect(rows("ps_cars").insertOne(oldPsCar())).rejects.toMatchObject({ code: 121 });
  });

  it("apply finishes a half-finished conversion: cars done, ps_cars not", async () => {
    const id = await seedOld();
    // As a run that stopped after `cars` leaves it: new validators, ps_cars still old.
    await applySchema(db);
    await rows("cars").updateMany({}, [
      { $set: { expected_price: "$listed_price" } },
      { $unset: "listed_price" },
    ]);
    const before = await snapshot();

    expect(await convertPrices(db, { apply: true })).toMatchObject({
      cars: 0,
      ps_cars: 3,
      blocked: [],
    });

    const after = await snapshot();
    expect(after.cars).toEqual(before.cars);
    expect(after.ps_cars).toEqual(before.ps_cars.map((row) => converted("ps_cars", row)));
    expect(after.capital_entries).toEqual(before.capital_entries);
    const sale = await rows("ps_cars").findOne({ _id: id });
    expect(sale).toMatchObject({ final_price: 430000 * 100, owner_paid: 400000 * 100 });
    expect(await income({ db })).toBe(30000);
    expect(
      sale!.owner_paid + after.capital_entries[0].amount,
      "payouts sum to the sale price"
    ).toBe(sale!.final_price);
  });

  it("a second run changes nothing", async () => {
    await seedOld();
    await convertPrices(db, { apply: true });
    const before = await snapshot();

    expect(await convertPrices(db, { apply: true })).toMatchObject({
      cars: 0,
      ps_cars: 0,
      blocked: [],
    });

    expect(await snapshot()).toEqual(before);
  });

  it("an old sale below the agreed price stops the run before any change", async () => {
    await seedOld();
    const loss = oldPsCar(sold(390000));
    await rows("ps_cars").insertOne(loss);
    const before = await snapshot();
    const rules = await validators();

    expect(await convertPrices(db, { apply: true })).toMatchObject({
      cars: 3,
      ps_cars: 4,
      blocked: [loss._id],
    });

    expect(await snapshot()).toEqual(before);
    expect(await validators()).toEqual(rules);
  });
});
