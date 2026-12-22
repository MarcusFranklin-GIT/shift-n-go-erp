/**
 * Commissions: worked examples C6, C7 and B7. Ported from the commission cases of
 * supabase/tests/00014 and 00015. The capital log itself is covered in
 * capital/service.test.ts; these go through the commission service.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import * as capital from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { testDb } from "../test/db";
import * as actions from "./actions";
import { create, list, remove, update, type CommissionInput } from "./service";

vi.mock("../auth/owner", () => ({ requireOwner: async () => ({ userId: "owner-user" }) }));

const { db, client } = testDb();

/** Whole rupees -> paise. */
const r = (rupees: number) => rupees * 100;

const realNow = clock.now;
let time = 0;

/** Every transaction is one second after the last. */
beforeAll(() => {
  vi.stubEnv("MONGODB_URI", inject("mongoUri"));
  vi.stubEnv("MONGODB_DB", db.databaseName);
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(() => {
  time = Date.parse("2025-09-01T06:00:00Z");
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const dep = (rupees: number, extra: Partial<capital.DepositInput> = {}) =>
  tx((t) =>
    capital.deposit(t, { amount: r(rupees), date: "2025-04-01", source: "owner_funds", ...extra })
  );
const take = (rupees: number) =>
  tx((t) =>
    capital.withdrawal(t, {
      amount: r(rupees),
      date: "2025-07-01",
      reason: "other",
      note: "test",
    })
  );

const input = (rupees: number, extra: Partial<CommissionInput> = {}): CommissionInput => ({
  kind: "loan",
  description: "HDFC file 12",
  amount: r(rupees),
  received_on: "2025-06-10",
  ...extra,
});
const add = (rupees: number, extra: Partial<CommissionInput> = {}) =>
  tx((t) => create(t, input(rupees, extra)));
const edit = (id: string, rupees: number, extra: Partial<CommissionInput> = {}) =>
  tx((t) => update(t, id, input(rupees, extra)));
const drop = (id: string) => tx((t) => remove(t, id));

const expectAccounts = async (cash: number, bank: number) =>
  expect(await capital.accounts({ db })).toEqual({ cash, bank, total: cash + bank });
const lastRows = async (n: number) => (await capital.log({ db }, { limit: n })).reverse();
const rowCount = () => db.collection("capital_entries").countDocuments();

describe("commissions", () => {
  it("C6: a commission is added to capital and listed; delete reverses it", async () => {
    await dep(985000);
    const id = await add(10000);
    await expectAccounts(995000, 0);
    expect((await lastRows(1))[0]).toMatchObject({
      category: "commission",
      amount: 10000,
      entry_date: "2025-06-10",
      source_label: "Loan commission: HDFC file 12",
      link_path: "/commissions",
    });

    await add(8000, { kind: "car_deal_buyer", description: "  ", received_on: "2025-07-02" });
    const before = await list({ db });
    expect(before.total).toBe(18000);
    expect(before.commissions.map((c) => [c.received_on, c.amount, c.description])).toEqual([
      ["2025-07-02", 8000, null],
      ["2025-06-10", 10000, "HDFC file 12"],
    ]);
    expect(before.commissions[1]).toMatchObject({
      id,
      kind: "loan",
      car_id: null,
      cash_amount: 10000,
      bank_amount: 0,
      deleted_at: null,
    });

    await drop(id);
    expect((await lastRows(1))[0]).toMatchObject({
      category: "reversal",
      amount: -10000,
      entry_date: "2025-06-10",
    });
    await expectAccounts(993000, 0);
    const after = await list({ db });
    expect(after.total).toBe(8000);
    expect(after.commissions).toHaveLength(1);
  });

  it("C6: an amount of zero is refused", async () => {
    await expect(add(0)).rejects.toThrow("Enter an amount above zero, for example 4,00,000.");
    expect(await rowCount()).toBe(0);
  });

  it("C7: lowering or deleting is blocked when capital is not enough", async () => {
    await dep(985000);
    const id = await add(10000);
    await take(992000); // leave 3,000

    await expect(edit(id, 5000)).rejects.toThrow(
      "Not enough company capital: available ₹3,000, this needs ₹5,000."
    );
    await expect(drop(id)).rejects.toThrow(
      "Not enough company capital: available ₹3,000, this needs ₹10,000."
    );
    expect((await list({ db })).commissions[0]).toMatchObject({ amount: 10000, deleted_at: null });
    await expectAccounts(3000, 0);
    expect(await rowCount()).toBe(3);
  });

  it("B7: a split-only edit reposts; an amount edit needs the split again", async () => {
    await dep(890000, { cash: r(570000), bank: r(320000) }); // B6's closing balances

    const id = await add(10000);
    await expectAccounts(580000, 320000);
    await edit(id, 10000, { cash: 0, bank: r(10000) });
    await expectAccounts(570000, 330000);
    expect(
      (await lastRows(2)).map((x) => [x.category, x.amount, x.cash_amount, x.bank_amount])
    ).toEqual([
      ["reversal", -10000, -10000, 0],
      ["commission", 10000, 0, 10000],
    ]);

    await expect(edit(id, 12000, { cash: 0, bank: r(10000) })).rejects.toThrow(
      "Cash ₹0 + bank ₹10,000 must equal ₹12,000."
    );
    // No split sent = the stored one stays.
    await expect(edit(id, 12000)).rejects.toThrow("Cash ₹0 + bank ₹10,000 must equal ₹12,000.");
    // An empty split = all cash.
    await edit(id, 12000, { cash: null, bank: null });
    await expectAccounts(582000, 320000);
  });

  it("an edit with no split moves no money", async () => {
    await dep(890000, { cash: r(570000), bank: r(320000) });
    const id = await add(10000, { cash: 0, bank: r(10000) });
    const count = await rowCount();

    await edit(id, 10000, { description: "Renamed" });
    const change = { id, kind: "loan" as const, amount: "10000", received_on: "2025-06-10" };
    expect((await actions.updateCommission(change)).error).toBeNull();

    await expectAccounts(570000, 330000);
    expect((await list({ db })).commissions[0]).toMatchObject({
      cash_amount: 0,
      bank_amount: 10000,
    });
    expect(await rowCount()).toBe(count);
  });

  it("B7: an all-cash split follows a changed amount", async () => {
    const id = await add(10000);
    await edit(id, 5000, { cash: r(10000), bank: 0 });
    expect((await list({ db })).commissions[0]).toMatchObject({
      cash_amount: 5000,
      bank_amount: 0,
    });
    await expectAccounts(5000, 0);
  });
});
