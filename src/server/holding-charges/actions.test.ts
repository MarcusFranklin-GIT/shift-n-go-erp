/** Holding charge actions: typed rupee text in, and `createCar` with a charge (H2). */
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import * as capital from "../capital/service";
import { createCar } from "../cars/actions";
import { clock, runTx, type Tx } from "../db/tx";
import * as sales from "../sales/service";
import { testDb } from "../test/db";
import {
  receiveHoldingCharge,
  removeHoldingCharge,
  reopenHoldingCharge,
  setHoldingCharge,
} from "./actions";

vi.mock("../auth/owner", () => ({ requireOwner: async () => ({ userId: "owner-user" }) }));

const { db, client } = testDb();

const realNow = clock.now;
let time = 0;
let company = "";

beforeAll(() => {
  vi.stubEnv("MONGODB_URI", inject("mongoUri"));
  vi.stubEnv("MONGODB_DB", db.databaseName);
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

beforeEach(async () => {
  time = Date.parse("2026-03-05T06:00:00Z");
  company = String((await db.collection("parties").findOne({ kind: "company" }))!._id);
  await tx((t) =>
    capital.deposit(t, { amount: 100000000, date: "2026-01-01", source: "owner_funds" })
  );
});

const newCar = (holding_charge?: { amount: string; from?: string | null }) =>
  createCar({
    car: {
      reg_no: "KA-01",
      make: "Maruti",
      model: "Swift",
      purchase_price: "4,50,000",
      expected_price: "",
      purchased_on: "2026-01-01",
    },
    funding: [{ party_id: company, amount: "4,50,000" }],
    ...(holding_charge && { holding_charge }),
  });

const all = (collection: string) => db.collection(collection).find().toArray();

const written = async () => ({
  cars: (await all("cars")).length,
  funding: (await all("car_contributions")).length,
  entries: (await all("receivables_payables")).length,
  capital: (await all("capital_entries")).length,
  audit: (await all("audit_log")).length,
});

describe("createCar with a holding charge", () => {
  it("saves the car and its pending charge together", async () => {
    const result = await newCar({ amount: "5,000", from: "City Showroom" });
    expect(result.error).toBeNull();
    expect(await all("receivables_payables")).toMatchObject([
      { car_id: result.data, amount: 500000, counterparty: "City Showroom", settled: false },
    ]);
  });

  it("without one, no entry is made", async () => {
    expect((await newCar()).error).toBeNull();
    expect(await all("receivables_payables")).toEqual([]);
  });

  it.each(["0", "-1", "4,50,000", "4,60,000", "abc"])(
    "H2: a charge of %s leaves no car, funding or capital row",
    async (amount) => {
      const before = await written();
      const result = await newCar({ amount });
      expect(result.data).toBeNull();
      expect(result.error?.message).toBeTruthy();
      expect(result.error?.message).not.toBe("Something went wrong. Please try again.");
      expect(await written()).toEqual(before);
    }
  );
});

describe("holding charge actions", () => {
  it("set, remove, receive and reopen take typed text and keep the service wording", async () => {
    const car_id = (await newCar()).data!;

    expect((await setHoldingCharge({ car_id, amount: "4,000", from: "" })).error).toBeNull();
    expect((await removeHoldingCharge({ car_id })).error).toBeNull();
    expect((await setHoldingCharge({ car_id, amount: "5,000" })).error).toBeNull();

    const entry = (await db
      .collection("receivables_payables")
      .findOne({ car_id, deleted_at: null }))!;
    expect(entry).toMatchObject({ amount: 500000, counterparty: "Seller" });
    const id = String(entry._id);
    const receipt = { id, received_on: "2026-01-20", investor_id: null };

    expect((await receiveHoldingCharge(receipt)).error?.message).toBe("Sell the car first.");
    await tx((t) =>
      sales.record(t, { car_id, sale_price: 50000000, sold_on: "2026-01-10" })
    );

    expect((await receiveHoldingCharge({ ...receipt, received_on: "" })).error).not.toBeNull();
    expect(
      (await receiveHoldingCharge({ ...receipt, cash: "2,000", bank: "2,000" })).error?.message
    ).toBe("Cash ₹2,000 + bank ₹2,000 must equal ₹5,000.");
    expect(
      (await receiveHoldingCharge({ ...receipt, cash: "2,000", bank: "3,000" })).error
    ).toBeNull();
    expect(await capital.accounts({ db })).toEqual({ cash: 1052000, bank: 3000, total: 1055000 });
    expect((await removeHoldingCharge({ car_id })).error?.message).toBe(
      "This holding charge is already received. Reopen it first."
    );

    expect((await reopenHoldingCharge({ id })).error).toBeNull();
    expect(await capital.accounts({ db })).toEqual({ cash: 1050000, bank: 0, total: 1050000 });
  });
});
