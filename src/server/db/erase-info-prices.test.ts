/**
 * Erasing the old information-only prices (docs/plans/remove-info-prices.md,
 * "Erasing the old prices"; the listings are the old rows of worked example PS11).
 *
 * Contract:
 *   eraseInfoPrices(db, { apply: boolean }): Promise<{
 *     cars: number;      // `cars` documents that held `expected_price` when the run began
 *     ps_cars: number;   // `ps_cars` documents that held `expected_price` or `owner_price`
 *     blocked: string[]; // ids, in either collection, of documents that still have `listed_price`
 *   }>
 * A field stored as null is held too. The counts are the same with and without `apply`.
 * It writes only when `apply` is true and `blocked` is empty; a blocked run resolves (does not
 * throw) with nothing changed, neither documents nor validators.
 */
import type { Document } from "mongodb";
import { describe, expect, it } from "vitest";

import { accounts } from "../capital/service";
import { create, income, recordSale, type PsCarInput } from "../park-sell/service";
import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import { eraseInfoPrices } from "./erase-info-prices";
import { runTx, type Tx } from "./tx";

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

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const gone = new Date("2026-01-16T00:00:00Z");
type Row = Document & { _id: string };
const carRow = (extra: Document = {}) => ({ ...goodRows.cars(), ...extra }) as Row;
const psRow = (extra: Document = {}) => ({ ...goodRows.ps_cars(), ...extra }) as Row;

/** Three `cars` and three `ps_cars` with old fields, one of each without; one real P&S sale. */
async function seed() {
  await rows("cars").insertMany([
    carRow({ expected_price: r(450000), lock_v: 2 }),
    carRow({ expected_price: null }),
    carRow({ expected_price: r(300000), deleted_at: gone }),
    carRow(),
  ]);
  const input: PsCarInput = { owner_name: "Suresh", make: "Maruti", model: "Swift", year: 2018 };
  const id = await tx((t) => create(t, input));
  await tx((t) =>
    recordSale(t, {
      id,
      final_price: 430000 * 100,
      owner_paid: 400000 * 100,
      our_share: 30000 * 100,
    })
  );
  await rows("ps_cars").updateOne(
    { _id: id },
    { $set: { owner_price: r(400000), expected_price: r(450000) } }
  );
  await rows("ps_cars").insertMany([
    psRow({ owner_price: r(950000) }),
    psRow({ expected_price: r(350000), deleted_at: gone }),
    psRow(),
  ]);
  return id;
}

const erased = (row: Document) => {
  const next = { ...row };
  delete next.expected_price;
  delete next.owner_price;
  return next;
};

/** Income and capital in rupees, and both payouts of the sale to the paisa. */
async function expectMoney(id: string) {
  expect(await income({ db })).toBe(30000);
  expect((await accounts({ db })).total).toBe(30000);
  const sale = (await rows("ps_cars").findOne({ _id: id }))!;
  const logged = await rows("capital_entries").find({ source_id: id }).toArray();
  const ours = logged.reduce((sum, entry) => sum + entry.amount, 0);
  expect(sale.owner_paid, "owner's money").toBe(400000 * 100);
  expect(ours, "our share").toBe(30000 * 100);
  expect(sale.owner_paid + ours, "payouts sum to the sale price").toBe(430000 * 100);
  expect(sale.final_price).toBe(430000 * 100);
}

describe("PS11 eraseInfoPrices", () => {
  it("without apply only counts", async () => {
    await seed();
    const before = await snapshot();
    const rules = await validators();

    expect(await eraseInfoPrices(db, { apply: false })).toEqual({
      cars: 3,
      ps_cars: 3,
      blocked: [],
    });

    expect(await snapshot()).toEqual(before);
    expect(await validators()).toEqual(rules);
  });

  it("apply removes only these fields, soft-deleted rows too; income and capital are the same", async () => {
    const id = await seed();
    const before = await snapshot();
    await expectMoney(id);

    expect(await eraseInfoPrices(db, { apply: true })).toEqual({
      cars: 3,
      ps_cars: 3,
      blocked: [],
    });

    const after = await snapshot();
    expect(after.cars).toStrictEqual(before.cars.map(erased));
    expect(after.ps_cars).toStrictEqual(before.ps_cars.map(erased));
    expect(after.capital_entries).toEqual(before.capital_entries);
    expect(after.audit_log).toEqual(before.audit_log);
    await expectMoney(id);
  });

  it.each(["cars", "ps_cars"])(
    "a %s document with listed_price stops the run before any change",
    async (name) => {
      await seed();
      await db.command({ collMod: name, validator: {} });
      // Soft-deleted rows count too.
      const old: Row = { ...(name === "cars" ? carRow() : psRow()), deleted_at: gone };
      old.listed_price = r(450000);
      await rows(name).insertOne(old);
      const before = await snapshot();
      const rules = await validators();

      expect(await eraseInfoPrices(db, { apply: true })).toEqual({
        cars: 3,
        ps_cars: 3,
        blocked: [old._id],
      });

      expect(await snapshot()).toEqual(before);
      expect(await validators()).toEqual(rules);
    }
  );

  it("a second run changes nothing", async () => {
    await seed();
    await eraseInfoPrices(db, { apply: true });
    const before = await snapshot();

    expect(await eraseInfoPrices(db, { apply: true })).toEqual({
      cars: 0,
      ps_cars: 0,
      blocked: [],
    });

    expect(await snapshot()).toEqual(before);
  });
});
