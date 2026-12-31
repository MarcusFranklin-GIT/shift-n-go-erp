/**
 * Office expenses: worked examples C6, C7, B7 (rent), the monthly reminders and the actions.
 * Ported from supabase/tests/00013 (generator), 00014 and 00015 (office_expenses).
 *
 * pgTAP checks dropped, and what replaces them:
 * - generate_due_office_expenses exists / blocked for non-owner: typecheck, auth/action.test.ts.
 * - tables, RLS, policies, audit triggers: db/schema.test.ts, db/write.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it, vi } from "vitest";

import * as capital from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import * as actions from "./actions";
import * as expenses from "./service";

vi.mock("../auth/owner", () => ({ requireOwner: async () => ({ userId: "owner-user" }) }));

const { db, client } = testDb();

/** Whole rupees -> paise. */
const r = (rupees: number) => rupees * 100;

const realNow = clock.now;
let time = 0;

beforeAll(() => {
  vi.stubEnv("MONGODB_URI", inject("mongoUri"));
  vi.stubEnv("MONGODB_DB", db.databaseName);
  // Every transaction is one second after the last.
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(() => {
  time = Date.parse("2025-06-13T06:00:00Z");
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);
const generate = () => expenses.generateDue({ db, userId: "owner" }, client);

const fund = (rupees: number, extra: { cash?: number; bank?: number } = {}) =>
  tx((t) =>
    capital.deposit(t, {
      amount: r(rupees),
      date: "2025-01-02",
      source: "owner_funds",
      ...extra,
    })
  );
const rent = (rupees: number, due_on = "2025-06-05") =>
  tx((t) => expenses.create(t, { name: "Office rent", amount: r(rupees), due_on }));
const pay = (id: string, cash: number | null = null, bank: number | null = null) =>
  tx((t) => expenses.markPaid(t, { id, cash, bank }));
const edit = (id: string, rupees: number, cash?: number | null, bank?: number | null) =>
  tx((t) =>
    expenses.edit(t, {
      id,
      name: "Office rent",
      amount: r(rupees),
      due_on: "2025-06-05",
      cash,
      bank,
    })
  );
const accounts = () => capital.accounts({ db });
const rows = async () => (await expenses.list({ db })).expenses;
const logged = async (limit: number) =>
  (await capital.log({ db }, { limit }))
    .reverse()
    .map((row) => [row.category, row.amount] as const);

describe("expense money", () => {
  it("C6: paid rent lowers capital, an amount edit reverses and reposts", async () => {
    await fund(10_00_000);
    const id = await rent(25_000);
    expect((await accounts()).total).toBe(10_00_000);

    await pay(id);
    expect((await accounts()).total).toBe(9_75_000);
    expect((await rows())[0]).toMatchObject({
      paid: true,
      paid_on: "2025-06-13",
      cash_amount: 25_000,
      bank_amount: 0,
    });

    await edit(id, 27_000);
    expect((await accounts()).total).toBe(9_73_000);
    expect(await logged(3)).toEqual([
      ["office_expense", -25_000],
      ["reversal", 25_000],
      ["office_expense", -27_000],
    ]);
  });

  it("C6: mark unpaid reverses, and both marks do nothing the second time", async () => {
    await fund(1_00_000);
    const id = await rent(25_000);
    await pay(id);
    await pay(id);
    await tx((t) => expenses.markUnpaid(t, id));
    await tx((t) => expenses.markUnpaid(t, id));
    expect((await accounts()).total).toBe(1_00_000);
    expect((await rows())[0]).toMatchObject({ paid: false, paid_on: null, cash_amount: null });
    expect(await logged(10)).toHaveLength(3);
  });

  it("C7: rent above capital is blocked and stays unpaid", async () => {
    await fund(50_000);
    const id = await rent(60_000);
    await expect(pay(id)).rejects.toThrow(
      "Not enough company capital: available ₹50,000, this needs ₹60,000."
    );
    expect((await rows())[0].paid).toBe(false);
    expect((await accounts()).total).toBe(50_000);
  });

  it("B7: a paid row's amount edit needs a new split", async () => {
    await fund(9_00_000, { cash: r(5_80_000), bank: r(3_20_000) });
    const id = await rent(25_000, "2025-05-05");
    await pay(id, r(5_000), r(20_000));
    expect(await accounts()).toMatchObject({ cash: 5_75_000, bank: 3_00_000 });

    const mismatch = "Cash ₹5,000 + bank ₹20,000 must equal ₹27,000.";
    await expect(edit(id, 27_000, r(5_000), r(20_000))).rejects.toThrow(mismatch);
    // No split sent = the stored one stays.
    await expect(edit(id, 27_000)).rejects.toThrow(mismatch);
    await edit(id, 27_000, r(7_000), r(20_000));
    expect(await accounts()).toEqual({ cash: 5_73_000, bank: 3_00_000, total: 8_73_000 });
  });

  it("renaming a paid row moves no money", async () => {
    await fund(9_00_000, { cash: r(5_80_000), bank: r(3_20_000) });
    const id = await rent(25_000);
    await pay(id, r(5_000), r(20_000));
    const before = await logged(10);

    await tx((t) =>
      expenses.edit(t, { id, name: "Shed rent", amount: r(25_000), due_on: "2025-06-05" })
    );
    const change = { id, name: "Yard rent", amount: "25000", due_on: "2025-06-05" };
    expect((await actions.updateExpense(change)).error).toBeNull();

    expect(await accounts()).toMatchObject({ cash: 5_75_000, bank: 3_00_000 });
    expect((await rows())[0]).toMatchObject({
      name: "Yard rent",
      cash_amount: 5_000,
      bank_amount: 20_000,
    });
    expect(await logged(10)).toEqual(before);
  });

  it("an unpaid row ignores a split, and totals follow paid", async () => {
    await fund(1_00_000);
    const a = await rent(25_000);
    await rent(10_000);
    await edit(a, 30_000, r(1), r(1));
    await pay(a);
    const list = await expenses.list({ db });
    expect([list.paid, list.unpaid]).toEqual([30_000, 10_000]);
  });
});

describe("paid to and description", () => {
  const base = { name: "Shed repair", amount: "500", due_on: "2025-06-05" };
  const filled = { paid_to: "Ravi", description: "Roof sheets" };
  const none = { paid_to: null, description: null };
  const make = async (extra: { paid_to?: string; description?: string } = {}) => {
    const made = await actions.createExpense({ ...base, ...extra });
    expect(made.error).toBeNull();
    return made.data!;
  };
  const save = async (id: string, extra: { paid_to?: string | null; description?: string | null }) =>
    expect((await actions.updateExpense({ ...base, id, ...extra })).error).toBeNull();

  it("are trimmed, and blank is stored as null", async () => {
    await make({ paid_to: " Ravi ", description: "  " });
    expect((await rows())[0]).toMatchObject({ paid_to: "Ravi", description: null });
  });

  it("read back as null when not sent", async () => {
    await make();
    expect((await rows())[0]).toMatchObject(none);
  });

  it("are kept by an edit that sends neither, and cleared by null or blank", async () => {
    const id = await make(filled);
    await save(id, {});
    expect((await rows())[0]).toMatchObject(filled);
    await save(id, { paid_to: null, description: "  " });
    expect((await rows())[0]).toMatchObject(none);
  });

  it("changing the text of a paid row moves no money and keeps the log", async () => {
    await fund(9_00_000, { cash: r(5_80_000), bank: r(3_20_000) });
    const id = await make(filled);
    await pay(id, r(100), r(400));
    const accountsBefore = await accounts();
    const logBefore = await capital.log({ db }, { limit: 10 });

    const text = { paid_to: "Meena", description: "Labour" };
    const change = { ...base, id, name: "Yard repair", ...text };
    expect((await actions.updateExpense(change)).error).toBeNull();

    expect((await rows())[0]).toMatchObject({
      name: "Yard repair",
      ...text,
      cash_amount: 100,
      bank_amount: 400,
    });
    expect(await accounts()).toEqual(accountsBefore);
    expect(await capital.log({ db }, { limit: 10 })).toEqual(logBefore);
  });

  it("an old row without them reads as null and can be edited and paid", async () => {
    await fund(1_00_000);
    const row = goodRows.office_expenses();
    const id = row._id as string;
    await db.collection<{ _id: string }>("office_expenses").insertOne({ ...row, _id: id });
    expect((await rows())[0]).toMatchObject(none);

    await edit(id, 500);
    await pay(id);
    await tx((t) => expenses.markUnpaid(t, id));
    expect((await rows())[0]).toMatchObject({ amount: 500, paid: false, ...none });
  });

  it("are null on a reminder from a template", async () => {
    await tx((t) => expenses.createTemplate(t, { name: "Rent", amount: r(1_000), day_of_month: 5 }));
    expect(await generate()).toBe(1);
    expect((await rows())[0]).toMatchObject(none);
  });
});

describe("monthly reminders", () => {
  const template = (name: string, day_of_month: number) =>
    tx((t) => expenses.createTemplate(t, { name, amount: r(1_000), day_of_month }));
  const dues = async () => (await rows()).map((row) => row.due_on).sort();

  it("creates one unpaid row per active template per month", async () => {
    const id = await template("Test Rent", 5);
    const off = await template("Old", 1);
    await tx((t) => expenses.setTemplateActive(t, off, false));
    const gone = await template("Gone", 1);
    await tx((t) => expenses.removeTemplate(t, gone));

    expect(await generate()).toBe(1);
    expect(await generate()).toBe(0);
    expect(await rows()).toMatchObject([
      { template_id: id, name: "Test Rent", amount: 1_000, due_on: "2025-06-05", paid: false },
    ]);
    expect((await expenses.list({ db })).templates.map((t) => t.name)).toEqual([
      "Old",
      "Test Rent",
    ]);
  });

  it("uses the last day of a short month", async () => {
    await template("Salaries", 31);
    for (const now of ["2025-02-10", "2028-02-10", "2025-04-10", "2025-12-10"]) {
      time = Date.parse(`${now}T06:00:00Z`);
      await generate();
    }
    expect(await dues()).toEqual(["2025-02-28", "2025-04-30", "2025-12-31", "2028-02-29"]);
  });

  it("takes the month from India time", async () => {
    await template("Rent", 1);
    // 31 January 20:00 UTC is 1 February in India.
    time = Date.parse("2026-01-31T20:00:00Z");
    await generate();
    expect(await dues()).toEqual(["2026-02-01"]);
  });

  it("two loads at once create each reminder once", async () => {
    await template("Rent", 1);
    await template("Salaries", 28);
    const made = await Promise.all([generate(), generate(), generate()]);
    expect(made.reduce((sum, n) => sum + n, 0)).toBe(2);
    expect(await rows()).toHaveLength(2);
  });

  it("takes no lock when nothing is missing", async () => {
    await template("Rent", 1);
    await generate();
    const lockV = async () =>
      (await db.collection<{ _id: string; lock_v: number }>("locks").findOne({
        _id: "company_capital",
      }))!.lock_v;
    const before = await lockV();
    await generate();
    expect(await lockV()).toBe(before);
  });
});

describe("expense actions", () => {
  it("take typed rupee text and keep the screen wording", async () => {
    await fund(1_00_000, { cash: r(50_000), bank: r(50_000) });
    const made = await actions.createExpense({
      name: " Rent ",
      amount: "25,000",
      due_on: "2025-06-05",
      template_id: null,
    });
    expect(made.error).toBeNull();
    const id = made.data!;

    expect((await actions.markExpensePaid({ id, cash: "5,000", bank: "20000" })).error).toBeNull();
    const change = { id, name: "Rent", amount: "27000", due_on: "2025-06-05" };
    expect(
      (await actions.updateExpense({ ...change, cash: "5000", bank: "20000" })).error?.message
    ).toBe("Cash ₹5,000 + bank ₹20,000 must equal ₹27,000.");
    expect((await actions.updateExpense({ ...change, cash: null, bank: null })).error).toBeNull();
    expect((await actions.markExpenseUnpaid({ id })).error).toBeNull();
    expect((await rows())[0]).toMatchObject({ name: "Rent", amount: 27_000, paid: false });

    expect((await actions.createExpense({ ...change, name: " " })).error?.message).toBe(
      "Enter the purpose."
    );
    expect((await actions.createExpense({ ...change, amount: "0" })).error?.message).toBe(
      "Enter an amount above zero, for example 4,00,000."
    );
    expect(
      (await actions.createTemplate({ name: "Rent", amount: "1", day_of_month: 32 })).error?.message
    ).toBe("Enter a day from 1 to 31.");

    const template = await actions.createTemplate({ name: "Rent", amount: "1", day_of_month: 31 });
    const tid = template.data!;
    await actions.updateTemplate({ id: tid, name: "Shed", amount: "2", day_of_month: 3 });
    await actions.setTemplateActive({ id: tid, active: false });
    expect((await expenses.list({ db })).templates).toMatchObject([
      { name: "Shed", amount: 2, day_of_month: 3, active: false },
    ]);
    await actions.deleteTemplate({ id: tid });
    expect((await expenses.list({ db })).templates).toEqual([]);
  });
});
