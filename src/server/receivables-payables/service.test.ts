/**
 * Receivables and payables: worked examples C6, B8. Ported from the receivable and payable
 * checks of supabase/tests/00013, 00014 and 00015.
 *
 * pgTAP checks dropped, and what replaces them:
 * - table, RLS, policy and audit trigger exist (00002): db/schema.test.ts and db/write.test.ts.
 * - non-owner sees and writes nothing (00001, 00008): auth/action.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as capital from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { testDb } from "../test/db";
import { create, edit, list, openTotals, remove, reopen, settle, type EntryInput } from "./service";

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
  time = Date.parse("2025-06-11T06:00:00Z");
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const dep = (rupees: number, extra: Partial<capital.DepositInput> = {}) =>
  tx((t) =>
    capital.deposit(t, { amount: r(rupees), date: "2025-01-02", source: "owner_funds", ...extra })
  );

const entry = (
  direction: "receivable" | "payable",
  counterparty: string,
  rupees: number,
  extra: Partial<EntryInput> = {}
): EntryInput => ({ direction, counterparty, amount: r(rupees), ...extra });

const add = (input: EntryInput) => tx((t) => create(t, input));
const change = (id: string, input: Parameters<typeof edit>[2]) => tx((t) => edit(t, id, input));
const pay = (id: string, parts: capital.Split = {}) => tx((t) => settle(t, id, parts));

const capitalNow = () => capital.accounts({ db });
const latest = async () => (await capital.log({ db }, { limit: 1 }))[0];
const rowCount = () => db.collection("capital_entries").countDocuments();
const only = async () => (await list({ db }))[0];

describe("receivables and payables", () => {
  it("C6: settling a receivable adds to capital, a payable subtracts", async () => {
    await dep(995000);
    const owed = await add(entry("receivable", " Suresh ", 20000));
    const owe = await add(entry("payable", "Tyre shop", 12000, { description: "4 tyres" }));
    expect(await rowCount()).toBe(1); // open entries log nothing
    expect(await openTotals({ db })).toEqual({ receivables_open: 20000, payables_open: 12000 });

    await pay(owed);
    expect(await latest()).toMatchObject({
      category: "receivable",
      amount: 20000,
      entry_date: "2025-06-11",
      source_label: "Received from Suresh",
      link_path: "/receivables-payables",
      counterparty: "Suresh",
    });
    await pay(owe);
    expect(await latest()).toMatchObject({
      category: "payable",
      amount: -12000,
      source_label: "Paid to Tyre shop: 4 tyres",
    });
    expect((await capitalNow()).total).toBe(1003000);
    expect(await openTotals({ db })).toEqual({ receivables_open: 0, payables_open: 0 });
  });

  it("C6: settling twice logs once; reopen and delete reverse a settled entry", async () => {
    await dep(100000);
    const id = await add(entry("receivable", "Suresh", 20000));
    await pay(id);
    await pay(id, { cash: 0, bank: r(20000) });
    expect(await rowCount()).toBe(2);
    expect(await only()).toMatchObject({
      settled: true,
      settled_on: "2025-06-11",
      cash_amount: 20000,
      bank_amount: 0,
    });

    await tx((t) => reopen(t, id));
    expect(await latest()).toMatchObject({ category: "reversal", amount: -20000 });
    expect(await only()).toMatchObject({
      settled: false,
      settled_on: null,
      cash_amount: null,
      bank_amount: null,
    });

    await pay(id);
    await tx((t) => remove(t, id));
    expect((await capitalNow()).total).toBe(100000);
    expect(await list({ db })).toEqual([]);
    expect(await openTotals({ db })).toEqual({ receivables_open: 0, payables_open: 0 });
  });

  it("B8: a payable short of cash is blocked and stays open until split", async () => {
    await dep(873000, { cash: r(3000), bank: r(870000) });
    const id = await add(entry("payable", "Tyre shop", 12000));

    await expect(pay(id)).rejects.toThrow(
      "Not enough cash: available ₹3,000, this needs ₹12,000."
    );
    expect(await only()).toMatchObject({ settled: false, cash_amount: null });
    await expect(pay(id, { cash: r(3000), bank: r(8000) })).rejects.toThrow(
      "Cash ₹3,000 + bank ₹8,000 must equal ₹12,000."
    );
    await expect(pay(id, { cash: r(-1), bank: r(12001) })).rejects.toThrow(
      "Cash and bank cannot be negative."
    );

    await pay(id, { cash: r(3000), bank: r(9000) });
    expect(await capitalNow()).toEqual({ cash: 0, bank: 861000, total: 861000 });
  });

  it("B8: editing a settled entry takes the split again", async () => {
    await dep(100000, { cash: r(50000), bank: r(50000) });
    const id = await add(entry("payable", "Tyre shop", 12000));
    await pay(id, { cash: r(2000), bank: r(10000) });

    const bigger = entry("payable", "Tyre shop", 15000);
    await expect(change(id, { ...bigger, cash: r(2000), bank: r(10000) })).rejects.toThrow(
      "Cash ₹2,000 + bank ₹10,000 must equal ₹15,000."
    );
    await change(id, { ...bigger, cash: r(5000), bank: r(10000) });
    expect(await capitalNow()).toEqual({ cash: 45000, bank: 40000, total: 85000 });

    // Both parts empty = all cash.
    await change(id, { ...bigger, cash: null, bank: null });
    expect(await capitalNow()).toEqual({ cash: 35000, bank: 50000, total: 85000 });
  });

  it("C6: an open entry ignores a sent split; editing it logs nothing", async () => {
    const id = await add(entry("receivable", "Suresh", 20000, { due_on: "2025-07-01" }));
    await change(id, { ...entry("payable", "Ravi", 500), cash: r(500), bank: 0 });
    expect(await only()).toMatchObject({
      direction: "payable",
      counterparty: "Ravi",
      amount: 500,
      due_on: null,
      cash_amount: null,
      bank_amount: null,
    });
    expect(await rowCount()).toBe(0);
  });

  it("C6: a change that would take capital below 0 is blocked", async () => {
    const id = await add(entry("receivable", "Suresh", 20000));
    await pay(id);
    await tx((t) =>
      capital.withdrawal(t, { amount: r(15000), date: "2025-06-11", reason: "other", note: "x" })
    );
    const message = "Not enough company capital: available ₹5,000, this needs ₹20,000.";
    await expect(tx((t) => reopen(t, id))).rejects.toThrow(message);
    await expect(tx((t) => remove(t, id))).rejects.toThrow(message);
    expect(await only()).toMatchObject({ settled: true, deleted_at: null });
  });

  it("C6: bad input is refused", async () => {
    await expect(add(entry("receivable", "  ", 1))).rejects.toThrow("Enter a name.");
    await expect(add(entry("receivable", "Suresh", 0))).rejects.toThrow("amount must be positive");
    await expect(add(entry("payable", "Ravi", 1, { due_on: "2025-02-30" }))).rejects.toThrow(
      'date/time field value out of range: "2025-02-30"'
    );
    expect(await list({ db })).toEqual([]);
  });

  it("H13: a manual entry without the new fields is edited, settled, reopened and deleted", async () => {
    const id = await add(entry("receivable", "Suresh", 5000));
    await change(id, entry("receivable", "Suresh", 4000));
    await pay(id);
    expect((await capitalNow()).total).toBe(4000);
    await tx((t) => reopen(t, id));
    expect(await only()).toMatchObject({ settled: false, amount: 4000, car_id: null });
    await tx((t) => remove(t, id));
    expect(await list({ db })).toEqual([]);
    expect((await capitalNow()).total).toBe(0);
  });

  describe("a car's holding charge is refused here", () => {
    const CAR = "00000000-0000-4000-8000-000000000001";
    const MESSAGE = "This is a car's holding charge. Change it on the car's page.";

    /** A linked entry written past the service. */
    async function linked(settled: boolean) {
      const id = await add(entry("receivable", "City Showroom", 5000));
      if (settled) await pay(id);
      await db
        .collection<{ _id: string }>("receivables_payables")
        .updateOne({ _id: id }, { $set: { car_id: CAR } });
      return id;
    }

    const stored = () => db.collection("receivables_payables").find().toArray();

    const actions: [string, (id: string) => Promise<unknown>][] = [
      ["edit", (id) => change(id, entry("receivable", "Suresh", 4000))],
      ["settle", (id) => pay(id)],
      ["reopen", (id) => tx((t) => reopen(t, id))],
      ["remove", (id) => tx((t) => remove(t, id))],
    ];

    describe.each([
      ["pending", false],
      ["received", true],
    ])("%s", (_label, settled) => {
      it.each(actions)("%s", async (_name, act) => {
        const id = await linked(settled);
        const before = { entries: await stored(), log: await rowCount() };
        await expect(act(id)).rejects.toThrow(MESSAGE);
        expect({ entries: await stored(), log: await rowCount() }).toEqual(before);
      });
    });

    it("list names the car of a linked entry", async () => {
      await linked(false);
      expect(await only()).toMatchObject({ car_id: CAR, amount: 5000 });
    });
  });

  it("C6: open entries first, by due date with undated last", async () => {
    const settled = await add(entry("receivable", "A", 1, { due_on: "2025-01-01" }));
    await pay(settled);
    await add(entry("receivable", "B", 1));
    await add(entry("receivable", "C", 1, { due_on: "2025-08-01" }));
    await add(entry("receivable", "D", 1, { due_on: "2025-07-01" }));
    expect((await list({ db })).map((e) => e.counterparty)).toEqual(["D", "C", "B", "A"]);
  });
});
