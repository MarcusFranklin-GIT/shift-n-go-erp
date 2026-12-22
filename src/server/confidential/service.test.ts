/**
 * Confidential profit: worked examples W10, C9, B10 and B11 (their confidential parts).
 * Ported from supabase/tests/00006.
 *
 * pgTAP checks dropped, and what replaces them:
 * - private schema, RLS and owner policy: auth/action.test.ts (every action is an ownerAction).
 * - audit trigger: the audit test below.
 * - record/remove_confidential_profit exist: the tests below call record and remove.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { accounts, deposit, log, withdrawal } from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import { list, record, remove, totals, type ProfitInput } from "./service";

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

const add = (rupees: number, extra: Partial<ProfitInput> = {}) =>
  tx((t) => record(t, { amount: r(rupees), date: "2025-01-02", ...extra }));

const drop = (id: string) => tx((t) => remove(t, id));

const dep = (rupees: number, parts: { cash?: number; bank?: number } = {}) =>
  tx((t) =>
    deposit(t, { amount: r(rupees), date: "2025-01-02", source: "owner_funds", ...parts })
  );

const take = (rupees: number, parts: { cash?: number; bank?: number } = {}) =>
  tx((t) =>
    withdrawal(t, {
      amount: r(rupees),
      date: "2025-01-03",
      reason: "other",
      note: "out",
      ...parts,
    })
  );

describe("confidential profit", () => {
  it("W10 25,000 on a car adds to company capital with no log row", async () => {
    const carId = randomUUID();
    await db
      .collection<Record<string, unknown> & { _id: string }>("cars")
      .insertOne({ ...goodRows.cars(), _id: carId, reg_no: "KA-01" });

    const id = await add(25000, { car_id: carId, note: "  side deal " });

    expect(await accounts({ db })).toEqual({ cash: 25000, bank: 0, total: 25000 });
    expect(await log({ db })).toEqual([]);
    expect(await list({ db })).toMatchObject([
      {
        id,
        car_id: carId,
        amount: 25000,
        date: "2025-01-02",
        note: "side deal",
        account: "cash",
        deleted_at: null,
      },
    ]);
    expect(await totals({ db })).toEqual({ total: 25000, count: 1 });
  });

  it("C9 counts in capital; removal is blocked once the money is spent", async () => {
    await dep(100000);
    const id = await add(25000);
    expect((await accounts({ db })).total).toBe(125000);
    expect(await log({ db })).toHaveLength(1);
    expect((await log({ db }))[0].balance_after).toBe(100000);

    await take(120000);
    expect((await log({ db }))[0].balance_after).toBe(5000);

    await expect(drop(id)).rejects.toThrow(
      "Not enough company capital: available ₹5,000, this needs ₹25,000."
    );
    expect(await totals({ db })).toEqual({ total: 25000, count: 1 });
  });

  it("B10 counts in its own account; removal is blocked per account", async () => {
    await dep(861000, { cash: r(560000), bank: r(301000) });
    const banked = await add(25000, { account: "bank" });
    expect(await accounts({ db })).toEqual({ cash: 560000, bank: 326000, total: 886000 });
    expect(await log({ db })).toHaveLength(1);

    await take(320000, { bank: r(320000) });
    expect((await accounts({ db })).bank).toBe(6000);
    await expect(drop(banked)).rejects.toThrow(
      "Not enough in bank: available ₹6,000, this needs ₹25,000."
    );

    const cash = await add(10000);
    await drop(cash);
    expect(await accounts({ db })).toEqual({ cash: 560000, bank: 6000, total: 566000 });
    expect((await list({ db })).map((p) => p.id)).toEqual([banked]);
  });

  it("B11 rejects an account other than cash or bank", async () => {
    await expect(add(100, { account: "upi" as "cash" })).rejects.toThrow(
      "account must be cash or bank"
    );
    expect(await list({ db })).toEqual([]);
  });

  it("rejects a bad amount, date or car", async () => {
    await expect(add(0)).rejects.toThrow("amount must be positive");
    await expect(add(-1)).rejects.toThrow("amount must be positive");
    await expect(add(100, { date: "" })).rejects.toThrow("date is required");
    await expect(add(100, { car_id: "nope" })).rejects.toThrow("car not found");
    expect(await list({ db })).toEqual([]);
  });

  it("lists newest date first and removes only a live entry, keeping an audit row", async () => {
    const old = await add(100, { date: "2024-01-01" });
    const recent = await add(200, { date: "2025-01-01" });
    expect((await list({ db })).map((p) => p.id)).toEqual([recent, old]);

    await drop(old);
    await expect(drop(old)).rejects.toThrow("confidential profit not found");
    await expect(drop("nope")).rejects.toThrow("confidential profit not found");
    expect(await totals({ db })).toEqual({ total: 200, count: 1 });

    const audit = await db
      .collection("audit_log")
      .find({ table_name: "confidential_profits", row_id: old })
      .toArray();
    expect(audit.map((a) => a.action).sort()).toEqual(["INSERT", "UPDATE"]);
  });
});
