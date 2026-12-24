/**
 * Home totals. Ported from supabase/tests/00013 (summary keys, reminders, unpaid total,
 * no confidential data).
 *
 * pgTAP checks dropped, and what replaces them:
 * - functions exist / non-owner blocked: typecheck, ownerRead, auth/action.test.ts.
 * - reminders created once: office-expenses/service.test.ts (and once more here).
 */
import { beforeEach, describe, expect, it } from "vitest";
import type { Document } from "mongodb";

import * as expenses from "../office-expenses/service";
import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import * as dashboard from "./service";

const { db, client } = testDb();

/** Whole rupees -> stored paise. */
const r = (rupees: number) => paise(rupees * 100);

/** 1 July in India, still 30 June in UTC. */
const NOW = new Date("2025-06-30T20:00:00Z");

const add = async (collection: string, fields: Document = {}) => {
  const row = { ...goodRows[collection](), ...fields };
  await db.collection<Document & { _id: string }>(collection).insertOne(row as never);
  return row._id as string;
};
const home = () => dashboard.summary({ db }, NOW);

describe("Home totals", () => {
  it("00013: an empty business is all zeros", async () => {
    expect(await home()).toEqual({
      cars_available: 0,
      cars_reserved: 0,
      cars_sold: 0,
      money_in_stock: 0,
      sold_this_month: 0,
      ps_available: 0,
      ps_sold: 0,
      ps_income: 0,
      commissions_total: 0,
      expenses_unpaid: 0,
      expenses_paid: 0,
      receivables: 0,
      payables: 0,
      due_expenses: [],
    });
  });

  it("00013: a generated reminder is unpaid, due and in the unpaid total", async () => {
    await add("office_expense_templates", { name: "Test Rent", amount: r(25_000), day_of_month: 1 });
    const generate = () => expenses.generateDue({ db, userId: "owner" }, client);
    expect(await generate()).toBe(1);
    expect(await generate()).toBe(0);

    const summary = await dashboard.summary({ db });
    expect(summary.expenses_unpaid).toBe(25_000);
    expect(summary.due_expenses).toMatchObject([{ name: "Test Rent", amount: 25_000 }]);
  });

  describe("with data", () => {
    let due: string[];

    beforeEach(async () => {
      const available = await add("cars", { status: "Available" });
      const reserved = await add("cars", { status: "Reserved" });
      const sold = await add("cars", { status: "Sold" });
      const removed = await add("cars", { deleted_at: NOW });
      for (const car_id of [available, reserved, sold, removed]) {
        await add("car_contributions", { car_id, amount: r(1_00_000) });
        await add("car_expenses", { car_id, amount: r(5_000) });
      }
      await add("car_contributions", { car_id: available, amount: r(7), deleted_at: NOW });

      // This month in India is July.
      await add("car_sales", { sold_on: "2025-07-01" });
      await add("car_sales", { sold_on: "2025-06-30" });
      await add("car_sales", { sold_on: "2025-07-01", deleted_at: NOW });

      await add("ps_cars");
      await add("ps_cars", {
        status: "Sold",
        // The agreed price differs from what the owner got: income uses owner_paid.
        owner_price: r(2_10_000),
        owner_paid: r(2_00_000),
        final_price: r(2_30_000),
        sold_on: "2025-06-01",
      });

      await add("commissions", { amount: r(4_000) });
      await add("commissions", { amount: r(999), deleted_at: NOW });

      due = [
        await add("office_expenses", { amount: r(100), due_on: "2025-05-01" }),
        // Seven days after 1 July is the last day shown.
        await add("office_expenses", { amount: r(200), due_on: "2025-07-08" }),
      ];
      await add("office_expenses", { amount: r(400), due_on: "2025-07-09" });
      await add("office_expenses", { amount: r(800), paid: true, paid_on: "2025-06-01" });
      await add("office_expenses", { amount: r(1_600), deleted_at: NOW });

      await add("receivables_payables", { amount: r(3_000) });
      await add("receivables_payables", { amount: r(1), settled: true, settled_on: "2025-06-01" });
      await add("receivables_payables", { direction: "payable", amount: r(2_000) });
    });

    it("00013: every figure", async () => {
      const { due_expenses, ...totals } = await home();
      expect(totals).toEqual({
        cars_available: 1,
        cars_reserved: 1,
        cars_sold: 1,
        money_in_stock: 2_10_000,
        sold_this_month: 1,
        ps_available: 1,
        ps_sold: 1,
        ps_income: 30_000,
        commissions_total: 4_000,
        expenses_unpaid: 700,
        expenses_paid: 800,
        receivables: 3_000,
        payables: 2_000,
      });
      expect(due_expenses).toEqual([
        { id: due[0], name: "Rent", amount: 100, due_on: "2025-05-01" },
        { id: due[1], name: "Rent", amount: 200, due_on: "2025-07-08" },
      ]);
    });

    it("00013: confidential profit is in the capital total and Cash/Bank only", async () => {
      await add("parties", { name: "Asha" });
      const before = await dashboard.home({ db }, NOW);

      const marker = 7_77_777;
      await add("confidential_profits", { amount: r(marker), account: "bank" });
      const after = await dashboard.home({ db }, NOW);

      expect(after.capital).toEqual({
        cash: before.capital!.cash,
        bank: before.capital!.bank + marker,
        total: before.capital!.total + marker,
      });
      expect(after.summary).toEqual(before.summary);
      expect(after.investors).toEqual(before.investors);
      expect(after.investors).toHaveLength(1);
      expect(JSON.stringify([after.summary, after.investors])).not.toContain(String(marker));
    });
  });
});
