/**
 * Company capital position and investor totals: worked examples CP1-CP9
 * (docs/worked-examples.md, "Company capital: Position"), one running story through the
 * real services. Ported from supabase/tests/00018_company_position.test.sql.
 *
 * pgTAP checks dropped, and what replaces them:
 * - non-owner and anon raises on both functions: auth/refused.test.ts, which checks that
 *   pages read through `ownerRead`.
 * - has_function: typecheck.
 */
import { randomUUID } from "node:crypto";

import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as cars from "../cars/service";
import * as commissions from "../commissions/service";
import * as confidential from "../confidential/service";
import { clock, runTx, type Tx } from "../db/tx";
import * as investors from "../investors/service";
import * as expenses from "../office-expenses/service";
import * as parkSell from "../park-sell/service";
import * as receivables from "../receivables-payables/service";
import * as sales from "../sales/service";
import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import { r } from "../test/story";
import { position } from "./position";
import { deposit, reverse, transfer, withdrawal } from "./service";

const { db, client } = testDb();

const realNow = clock.now;
let time = 0;
let co = "";

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  time = Date.parse("2026-01-15T06:00:00Z");
  co = String((await db.collection("parties").findOne({ kind: "company" }))!._id);
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

/** Rupees. Total and net value are free + in cars; cash is free - bank. */
interface Expected {
  deposited: number;
  withdrawn: number;
  profit: number;
  loss: number;
  in_cars: number;
  free: number;
  bank?: number;
}

/** The whole position, then the two identities that must always hold. */
async function expectPosition(label: string, e: Expected) {
  const { free, bank = 0, in_cars, deposited, withdrawn, profit, loss } = e;
  const now = await position({ db });
  expect(now, label).toEqual({
    deposited,
    withdrawn,
    profit,
    loss,
    total_capital: free + in_cars,
    in_cars,
    free_balance: free,
    net_value: free + in_cars,
    cash: free - bank,
    bank,
  });
  expect(now.cash + now.bank, label).toBe(now.free_balance);
  expect(now.free_balance + now.in_cars, label).toBe(now.total_capital);
  expect(now.total_capital, label).toBe(now.net_value);
}

/**
 * The payouts of one sale in rupees: the company's from the capital log, the investor's as
 * stake plus shares. Both are asserted, and that they sum to the sale price.
 */
async function expectPayouts(
  label: string,
  car_id: string,
  investor: string,
  price: number,
  companyPay: number,
  investorPay: number
) {
  const rows = (collection: string, match: Record<string, string | null>) =>
    db
      .collection(collection)
      .find({ car_id, ...match })
      .toArray();
  const [returned] = await db
    .collection("capital_entries")
    .find({ category: "car_sale_return", link_path: `/cars/${car_id}` })
    .sort({ seq: -1 })
    .limit(1)
    .toArray();
  const company = returned?.amount ?? 0;
  const paid = [
    ...(await rows("car_contributions", { party_id: investor, deleted_at: null })),
    ...(await rows("car_expenses", { paid_by_party_id: investor, deleted_at: null })),
    ...(await rows("ledger_entries", { party_id: investor })),
  ].reduce((sum, row) => sum + row.amount, 0);

  expect(company, `${label}: company payout`).toBe(r(companyPay));
  expect(paid, `${label}: investor payout`).toBe(r(investorPay));
  expect(company + paid, `${label}: payouts sum to the sale price`).toBe(r(price));
}

/** A Park & Sell sale: the owner's money plus our logged share is the sold price. */
async function expectPsPayouts(
  label: string,
  id: string,
  price: number,
  ownerPay: number,
  ourShare: number
) {
  const row = (await db.collection<{ _id: string }>("ps_cars").findOne({ _id: id })) as unknown as {
    final_price: number;
    owner_paid: number;
  };
  const logged = await db.collection("capital_entries").find({ source_id: id }).toArray();
  const company = logged.reduce((sum, entry) => sum + entry.amount, 0);

  expect(row.owner_paid, `${label}: owner's money`).toBe(r(ownerPay));
  expect(company, `${label}: our share`).toBe(r(ourShare));
  expect(row.final_price, `${label}: sold price`).toBe(r(price));
  expect(row.owner_paid + company, `${label}: payouts sum to the sale price`).toBe(r(price));
}

const by = (party_id: string, rupees: number) => ({ party_id, amount: r(rupees) });

const investor = (name: string, rupees: number, date: string) =>
  tx((t) => investors.create(t, { name, initial: r(rupees), date }));

const buy = (
  reg_no: string,
  price: number,
  purchased_on: string,
  funding: ReturnType<typeof by>[]
) => tx((t) => cars.create(t, { reg_no, purchase_price: r(price), purchased_on }, funding));

/** A sale or a sale edit with the same input. */
const sale = (
  work: typeof sales.record | typeof sales.edit,
  car_id: string,
  price: number,
  sold_on: string,
  shares: ReturnType<typeof by>[]
) =>
  tx<unknown>((t) =>
    work(t, { car_id, sale_price: r(price), sold_on, buyer: "Kumar", shares })
  );

describe("company capital position", () => {
  it("is all zeros at the start, with exactly these 10 fields", async () => {
    const start = await position({ db });
    expect(Object.keys(start).sort()).toEqual([
      "bank",
      "cash",
      "deposited",
      "free_balance",
      "in_cars",
      "loss",
      "net_value",
      "profit",
      "total_capital",
      "withdrawn",
    ]);
    await expectPosition("start", {
      deposited: 0,
      withdrawn: 0,
      profit: 0,
      loss: 0,
      in_cars: 0,
      free: 0,
    });
  });

  it("investor totals are zeros with no investors", async () => {
    expect(await investors.totals({ db })).toEqual({
      deposited: 0,
      profit: 0,
      loss: 0,
      net_return: 0,
    });
  });

  it("money in a removed car is not counted, to the paisa", async () => {
    // No screen removes a car, so the rows are written directly.
    const put = async (deleted_at: Date | null, amount: number) => {
      const car_id = randomUUID();
      await db.collection("cars").insertOne({ ...goodRows.cars(), _id: car_id as never, deleted_at });
      await db.collection("car_contributions").insertOne({
        ...goodRows.car_contributions(),
        car_id,
        party_id: co,
        amount: paise(amount),
        cash_amount: paise(amount),
        bank_amount: paise(0),
      });
    };
    await put(null, 12345);
    await put(clock.now(), 99999);
    expect((await position({ db })).in_cars).toBe(123.45);
  });

  it("investor totals clamp each investor's profit and loss at zero", async () => {
    const share = async (name: string, type: string, amount: number) => {
      const party_id = await investor(name, 1000, "2025-01-01");
      await db
        .collection("ledger_entries")
        .insertOne({ ...goodRows.ledger_entries(), party_id, type, amount: paise(amount) });
    };
    await share("Ravi", "profit_share", 10050);
    await share("Meena", "profit_share", -4000);
    await share("Asha", "loss_share", 2500);
    expect(await investors.totals({ db })).toEqual({
      deposited: 3000,
      profit: 100.5,
      loss: 0,
      net_return: 100.5,
    });
  });

  it("CP1-CP9", async () => {
    const at: Expected = {
      deposited: 0,
      withdrawn: 0,
      profit: 0,
      loss: 0,
      in_cars: 0,
      free: 0,
    };
    /** Each step names only the figures it moves. */
    const step = (label: string, change: Partial<Expected>) =>
      expectPosition(label, Object.assign(at, change));

    // CP1
    await tx((t) =>
      deposit(t, { amount: r(1000000), date: "2025-01-02", source: "owner_funds" })
    );
    await step("CP1: after deposit", { deposited: 1000000, free: 1000000 });
    const ravi = await investor("Ravi", 500000, "2025-01-01");
    const ka01 = await buy("KA-01", 400000, "2025-01-15", [
      by(co, 200000),
      by(ravi, 200000),
    ]);
    await step("CP1: after purchase", { in_cars: 200000, free: 800000 });
    const spend = (paid_by_party_id: string, category: string, rupees: number, date: string) =>
      tx((t) =>
        cars.addExpense(t, {
          car_id: ka01,
          paid_by_party_id,
          category,
          amount: r(rupees),
          date,
        })
      );
    await spend(co, "repairs", 15000, "2025-01-16");
    await spend(ravi, "rto", 5000, "2025-01-17");
    await step("CP1", { in_cars: 215000, free: 785000 });

    // CP2
    await sale(sales.record, ka01, 500000, "2025-02-01", [by(co, 40000), by(ravi, 40000)]);
    await expectPayouts("CP2", ka01, ravi, 500000, 255000, 245000);
    await step("CP2", { profit: 40000, in_cars: 0, free: 1040000 });

    // CP3
    await sale(sales.edit, ka01, 500000, "2025-02-01", [by(co, 50000), by(ravi, 30000)]);
    await expectPayouts("CP3", ka01, ravi, 500000, 265000, 235000);
    await step("CP3", { profit: 50000, free: 1050000 });

    // CP4
    const mh01 = await buy("MH-01", 420000, "2025-03-01", [
      by(co, 210000),
      by(ravi, 210000),
    ]);
    await step("CP4: after purchase", { in_cars: 210000, free: 840000 });
    await sale(sales.record, mh01, 390000, "2025-04-01", [by(co, 15000), by(ravi, 15000)]);
    await expectPayouts("CP4 sale", mh01, ravi, 390000, 195000, 195000);
    await step("CP4: sold at a loss", { loss: 15000, in_cars: 0, free: 1035000 });
    await sale(sales.edit, mh01, 390000, "2025-04-01", [by(co, 10000), by(ravi, 20000)]);
    await expectPayouts("CP4 share edit", mh01, ravi, 390000, 200000, 190000);
    await step("CP4: loss 10,000 not 40,000", { loss: 10000, free: 1040000 });
    await sale(sales.edit, mh01, 440000, "2025-04-01", [by(co, 10000), by(ravi, 10000)]);
    await expectPayouts("CP4 price edit", mh01, ravi, 440000, 220000, 220000);
    await step("CP4: loss turned into profit", { profit: 60000, loss: 0, free: 1060000 });

    // CP5
    const commission = { kind: "loan", received_on: "2025-06-10" } as const;
    const commissionId = await tx((t) =>
      commissions.create(t, { ...commission, amount: r(10000) })
    );
    await tx((t) =>
      commissions.update(t, commissionId, { ...commission, amount: r(8000) })
    );
    await step("CP5: commission edited", { profit: 68000, free: 1068000 });

    const psCar = (owner_name: string, expected: number) =>
      tx((t) =>
        parkSell.create(t, { owner_name, owner_price: r(400000), expected_price: r(expected) })
      );
    const psSale = (id: string, price: number, paid: number) =>
      tx((t) =>
        parkSell.recordSale(t, {
          id,
          final_price: r(price),
          owner_paid: r(paid),
          our_share: r(price - paid),
        })
      );
    const suresh = await psCar("Suresh", 450000);
    await psSale(suresh, 430000, 400000);
    await expectPsPayouts("CP5: P&S sold", suresh, 430000, 400000, 30000);
    await step("CP5: P&S sold", { profit: 98000, free: 1098000 });
    await tx((t) => parkSell.cancelSale(t, suresh));
    await step("CP5: P&S cancelled", { profit: 68000, free: 1068000 });

    const rent = { name: "Office rent", due_on: "2025-06-05" };
    const rentId = await tx((t) => expenses.create(t, { ...rent, amount: r(25000) }));
    await tx((t) => expenses.markPaid(t, { id: rentId }));
    await tx((t) => expenses.edit(t, { ...rent, id: rentId, amount: r(27000) }));
    await step("CP5: rent edited, net return 41,000", { loss: 27000, free: 1041000 });

    const imran = await psCar("Imran", 420000);
    await expect(psSale(imran, 390000, 400000)).rejects.toThrow(
      "The owner's money cannot be more than the sold price."
    );
    await step("CP5: owner's money above the sold price is blocked", {});
    await psSale(imran, 390000, 385000);
    await expectPsPayouts("CP5: below the agreed price", imran, 390000, 385000, 5000);
    await step("CP5: below the agreed price", { profit: 73000, free: 1046000 });
    await tx((t) => parkSell.cancelSale(t, imran));
    await step("CP5: below-price sale cancelled", { profit: 68000, free: 1041000 });

    // CP6
    const open = (direction: "receivable" | "payable", counterparty: string, rupees: number) =>
      tx((t) => receivables.create(t, { direction, counterparty, amount: r(rupees) }));
    const receivable = await open("receivable", "Suresh", 20000);
    const payable = await open("payable", "Tyre shop", 12000);
    await tx((t) => receivables.settle(t, receivable, {}));
    await tx((t) => receivables.settle(t, payable, {}));
    await step("CP6: receivable and payable are not profit or loss", { free: 1049000 });

    // CP7
    const mistake = await tx((t) =>
      deposit(t, {
        amount: r(100000),
        date: "2025-07-01",
        source: "other",
        note: "mistake",
      })
    );
    await tx((t) => reverse(t, { entry_id: mistake, note: "wrong" }));
    await step("CP7: reversed deposit not counted", {});
    const salary = await tx((t) =>
      withdrawal(t, {
        amount: r(40000),
        date: "2025-07-02",
        reason: "salary",
        paid_to: "Arun",
      })
    );
    await tx((t) => reverse(t, { entry_id: salary, note: "wrong" }));
    await step("CP7: reversed withdrawal not counted", {});
    await tx((t) =>
      withdrawal(t, { amount: r(49000), date: "2025-07-03", reason: "other", note: "test" })
    );
    await step("CP7: withdrawn 49,000", { withdrawn: 49000, free: 1000000 });
    await tx((t) => transfer(t, { amount: r(300000), date: "2025-07-04", from: "cash" }));
    await step("CP7: after transfer", { bank: 300000 });

    // CP8
    await tx((t) =>
      confidential.record(t, { amount: r(25000), date: "2025-08-01", account: "cash" })
    );
    await step("CP8", { free: 1025000 });

    // CP9
    const meena = await investor("Meena", 100000, "2025-09-01");
    const tn09 = await buy("TN-09", 100000, "2025-09-02", [by(meena, 100000)]);
    await sale(sales.record, tn09, 90000, "2025-09-10", [by(meena, 10000)]);
    await expectPayouts("CP9", tn09, meena, 90000, 0, 90000);
    await step("CP9: company unchanged", {});
    expect(await investors.totals({ db }), "CP9: investor totals").toEqual({
      deposited: 600000,
      profit: 40000,
      loss: 10000,
      net_return: 30000,
    });
  });
});
