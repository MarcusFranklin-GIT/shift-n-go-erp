/**
 * Park & Sell: worked examples W10 and C6 (their Park & Sell parts). Ported from
 * supabase/tests/00003.
 *
 * pgTAP checks dropped, and what replaces them:
 * - RLS enabled and owner policy: auth/action.test.ts (every action is an ownerAction).
 * - audit trigger: the audit test below.
 * - record_ps_sale / cancel_ps_sale exist: the tests below call record and cancel.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { accounts, deposit, log, withdrawal } from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { testDb } from "../test/db";
import {
  cancelSale,
  create,
  income,
  list,
  recordSale,
  setStatus,
  update,
  type PsCarInput,
} from "./service";

const { db, client } = testDb();

/** Whole rupees -> paise. */
const r = (rupees: number) => rupees * 100;

const realNow = clock.now;
let time = 0;

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(() => {
  time = Date.parse("2025-06-01T06:00:00Z");
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const car = (extra: Partial<PsCarInput> = {}) =>
  tx((t) =>
    create(t, {
      owner_name: "Suresh",
      owner_price: r(400000),
      listed_price: r(450000),
      ...extra,
    })
  );

const sell = (id: string, rupees: number, parts: { cash?: number; bank?: number } = {}) =>
  tx((t) => recordSale(t, { id, final_price: r(rupees), ...parts }));

const cancel = (id: string) => tx((t) => cancelSale(t, id));

const dep = (rupees: number) =>
  tx((t) => deposit(t, { amount: r(rupees), date: "2025-01-02", source: "owner_funds" }));

const total = async () => (await accounts({ db })).total;
const logRows = () => log({ db });
const only = async () => (await list({ db }))[0];

describe("listing", () => {
  it("adds an Available car with no money moved, newest first", async () => {
    await car({ owner_phone: " 98450 " });
    await car({ owner_name: " Anil ", owner_phone: "  " });
    const rows = await list({ db });
    expect(rows.map((c) => c.owner_name)).toEqual(["Anil", "Suresh"]);
    expect(rows[1]).toMatchObject({
      owner_phone: "98450",
      owner_price: 400000,
      listed_price: 450000,
      status: "Available",
      final_price: null,
      sold_on: null,
      deleted_at: null,
    });
    expect(rows[0].owner_phone).toBeNull();
    expect(await logRows()).toEqual([]);
  });

  it("rejects a blank name and non-positive prices", async () => {
    await expect(car({ owner_name: "  " })).rejects.toThrow("Enter the owner's name.");
    await expect(car({ owner_price: 0 })).rejects.toThrow("amount");
    await expect(car({ listed_price: -1 })).rejects.toThrow("amount");
    expect(await list({ db })).toEqual([]);
  });

  it("edits a car", async () => {
    const id = await car();
    await tx((t) =>
      update(t, id, { owner_name: "Ravi", owner_price: r(300000), listed_price: r(350000) })
    );
    expect(await only()).toMatchObject({
      owner_name: "Ravi",
      owner_phone: null,
      owner_price: 300000,
      listed_price: 350000,
    });
  });

  it("moves between Available, Reserved and Unavailable; a stale status does nothing", async () => {
    const id = await car();
    await tx((t) => setStatus(t, { id, from: "Available", status: "Reserved" }));
    expect((await only()).status).toBe("Reserved");
    await tx((t) => setStatus(t, { id, from: "Available", status: "Unavailable" }));
    expect((await only()).status).toBe("Reserved");
  });

  it("writes an audit row for every change", async () => {
    const id = await car();
    await sell(id, 430000);
    const audit = await db.collection("audit_log").find({ table_name: "ps_cars" }).toArray();
    expect(audit.map((a) => a.action).sort()).toEqual(["INSERT", "UPDATE"]);
  });
});

describe("sale", () => {
  it("W10 the income 30,000 counts only when Sold", async () => {
    const id = await car();
    expect(await income({ db })).toBe(0);
    expect(await total()).toBe(0);

    await sell(id, 430000);
    expect(await only()).toMatchObject({
      status: "Sold",
      final_price: 430000,
      sold_on: "2025-06-01",
    });
    expect(await income({ db })).toBe(30000);
    expect(await total()).toBe(30000);
  });

  it("C6 P&S sold +30,000, then sale cancelled reversal -30,000", async () => {
    const id = await car();
    await sell(id, 430000);
    await cancel(id);

    expect(await only()).toMatchObject({ status: "Available", final_price: null, sold_on: null });
    expect(await income({ db })).toBe(0);
    expect(await total()).toBe(0);
    const [reversal, sale] = await logRows();
    expect(sale).toMatchObject({
      category: "park_sell",
      amount: 30000,
      source_label: "Park & Sell: Suresh's car",
      link_path: "/park-sell",
      counterparty: "Suresh",
      entry_date: "2025-06-01",
    });
    expect(reversal).toMatchObject({
      category: "reversal",
      amount: -30000,
      corrects_entry_id: sale.id,
    });
  });

  it("sells a Reserved car; dates the sale and its reversal in India time", async () => {
    const id = await car();
    await tx((t) => setStatus(t, { id, from: "Available", status: "Reserved" }));
    time = Date.parse("2025-02-28T19:00:00Z");
    await sell(id, 430000);
    expect((await only()).sold_on).toBe("2025-03-01");
    time = Date.parse("2025-03-31T19:00:00Z");
    await cancel(id);
    expect((await logRows())[0].entry_date).toBe("2025-04-01");
  });

  it("splits the income between cash and bank", async () => {
    const id = await car();
    await sell(id, 430000, { cash: r(10000), bank: r(20000) });
    expect(await accounts({ db })).toEqual({ cash: 10000, bank: 20000, total: 30000 });
    await cancel(id);
    expect(await accounts({ db })).toEqual({ cash: 0, bank: 0, total: 0 });
  });

  it("rejects a split that does not add up to the income", async () => {
    const id = await car();
    await expect(sell(id, 430000, { cash: r(10000), bank: r(10000) })).rejects.toThrow(
      "Cash ₹10,000 + bank ₹10,000 must equal ₹30,000."
    );
    expect((await only()).status).toBe("Available");
  });

  it("a price below the owner's price lowers capital, and is blocked without it", async () => {
    const id = await car();
    await expect(sell(id, 390000)).rejects.toThrow(
      "Not enough company capital: available ₹0, this needs ₹10,000."
    );
    expect((await only()).status).toBe("Available");

    await dep(50000);
    await sell(id, 390000);
    expect(await total()).toBe(40000);
    expect(await income({ db })).toBe(-10000);
  });

  it("blocks cancelling when the income is already spent", async () => {
    const id = await car();
    await sell(id, 430000);
    await tx((t) =>
      withdrawal(t, { amount: r(30000), date: "2025-06-01", reason: "other", note: "spent" })
    );
    await expect(cancel(id)).rejects.toThrow(
      "Not enough company capital: available ₹0, this needs ₹30,000."
    );
    expect((await only()).status).toBe("Sold");
  });

  it("rejects a bad price, an unsellable car and cancelling an unsold one", async () => {
    const id = await car();
    await expect(sell(id, 0)).rejects.toThrow("final_price must be positive");
    await expect(cancel(id)).rejects.toThrow("car not found or not currently sold");
    await tx((t) => setStatus(t, { id, from: "Available", status: "Unavailable" }));
    await expect(sell(id, 430000)).rejects.toThrow("car not found or not in a sellable status");
    await expect(sell("nope", 430000)).rejects.toThrow(
      "car not found or not in a sellable status"
    );
  });

  it("two sales of one car at once: only one is recorded", async () => {
    const id = await car();
    const results = await Promise.allSettled([sell(id, 430000), sell(id, 440000)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await logRows()).toHaveLength(1);
  });
});
