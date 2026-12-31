/** Car statement: one car over its whole life. Worked examples CS1-CS3 ("Statements"). */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { CarStatement } from "@/lib/types";

import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import * as holding from "../holding-charges/service";
import * as investors from "../investors/service";
import * as sales from "../sales/service";
import { testDb } from "../test/db";
import { r } from "../test/story";
import { forCar } from "./service";

const { db, client } = testDb();

const realNow = clock.now;
let time = 0;
let company = "";
let companyName = "";
let ravi = "";

/** The next transaction runs one second after noon (IST) of this day of 2026. */
const at = (day: string) => void (time = Date.parse(`2026-${day}T06:00:00Z`));

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);
const by = (party_id: string, rupees: number) => ({ party_id, amount: r(rupees) });

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  at("01-01");
  const row = (await db.collection("parties").findOne({ kind: "company" }))!;
  company = String(row._id);
  companyName = String(row.name);
  ravi = await tx((t) =>
    investors.create(t, { name: "Ravi", initial: r(500000), date: "2026-01-01" })
  );
  await tx((t) =>
    capital.deposit(t, { amount: r(2000000), date: "2026-01-01", source: "owner_funds" })
  );
});

const newCar = (
  reg_no: string,
  price: number,
  purchased_on: string,
  funding: cars.FundingInput[]
) =>
  tx((t) =>
    cars.create(
      t,
      {
        reg_no,
        make: "Maruti",
        model: "Swift",
        year: 2020,
        purchase_price: r(price),
        purchased_on,
      },
      funding
    )
  );

const spend = (
  car_id: string,
  paid_by_party_id: string,
  category: string,
  rupees: number,
  date: string
) => tx((t) => cars.addExpense(t, { car_id, paid_by_party_id, category, amount: r(rupees), date }));

const read = async (car_id: string): Promise<CarStatement> => {
  const statement = (await forCar({ db }, car_id))!;
  checkTotals(statement);
  return statement;
};

const sum = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + r(value(row)), 0);

/** Every total is the sum of its rows, to the paisa. */
function checkTotals(s: CarStatement) {
  expect(r(s.contributed_total)).toBe(sum(s.parties, (p) => p.contributed));
  expect(r(s.expenses_total)).toBe(sum(s.expenses, (e) => e.amount));
  expect(r(s.total_cost)).toBe(sum(s.parties, (p) => p.invested));
  for (const party of s.parties) {
    expect(r(party.invested)).toBe(r(party.contributed) + r(party.expenses));
    expect(party.share === null).toBe(s.sale === null);
  }
  if (s.sale) {
    expect(r(s.sale.result)).toBe(r(s.sale.sale_price) - r(s.total_cost));
    expect(sum(s.parties, (p) => p.share!)).toBe(r(s.sale.result));
  }
}

/** What each party gets back from the sale, in paise. */
const payouts = (s: CarStatement) =>
  Object.fromEntries(s.parties.map((p) => [p.party_id, r(p.invested) + r(p.share!)]));

const byId = (s: CarStatement) => Object.fromEntries(s.parties.map((p) => [p.party_id, p]));

const paidOut = (s: CarStatement) => Object.values(payouts(s)).reduce((a, b) => a + b, 0);

const party = (
  party_id: string,
  party_name: string,
  contributed: number,
  expenses: number,
  share: number | null
) => ({
  party_id,
  party_name,
  party_kind: party_id === company ? "company" : "investor",
  contributed,
  expenses,
  invested: contributed + expenses,
  share,
});

describe("car statement", () => {
  it("CS1: KA-01 shows who paid what, the expenses, the sale and each share", async () => {
    at("01-05");
    const car = await newCar("KA-01", 400000, "2026-01-05", [
      by(company, 200000),
      by(ravi, 200000),
    ]);
    at("01-10");
    const repairs = await spend(car, company, "repairs", 15000, "2026-01-10");
    const rto = await spend(car, ravi, "rto", 5000, "2026-01-10");
    at("01-20");
    await tx((t) =>
      sales.record(t, {
        car_id: car,
        sale_price: r(500000),
        sold_on: "2026-01-20",
        buyer: "Suresh",
        shares: [by(ravi, 40000), by(company, 40000)],
      })
    );

    const statement = await read(car);
    const { parties, expenses, ...rest } = statement;
    expect(rest).toEqual({
      car_id: car,
      name: "2020 Maruti Swift",
      reg_no: "KA-01",
      status: "Sold",
      purchased_on: "2026-01-05",
      purchase_price: 400000,
      holding_charge: null,
      contributed_total: 400000,
      expenses_total: 20000,
      total_cost: 420000,
      sale: { sale_price: 500000, sold_on: "2026-01-20", buyer: "Suresh", result: 80000 },
    });
    expect(parties).toHaveLength(2);
    expect(byId(statement)).toEqual({
      [company]: party(company, companyName, 200000, 15000, 40000),
      [ravi]: party(ravi, "Ravi", 200000, 5000, 40000),
    });
    const expense = (id: string, category: string, payer: string, name: string, n: number) => ({
      id,
      date: "2026-01-10",
      category,
      note: null,
      paid_by_party_id: payer,
      paid_by: name,
      amount: n,
    });
    expect(expenses).toHaveLength(2);
    expect(expenses).toEqual(
      expect.arrayContaining([
        expense(repairs, "repairs", company, companyName, 15000),
        expense(rto, "rto", ravi, "Ravi", 5000),
      ])
    );
    expect(payouts(statement)).toEqual({ [company]: r(255000), [ravi]: r(245000) });
    expect(paidOut(statement)).toBe(r(500000));
  });

  it("CS2: MH-02 has no sale figures before its sale and shows the loss after it", async () => {
    at("01-25");
    const car = await newCar("MH-02", 300000, "2026-01-25", [
      by(company, 100000),
      by(ravi, 200000),
    ]);

    at("02-01");
    const before = await read(car);
    expect(before).toMatchObject({
      status: "Available",
      sale: null,
      expenses: [],
      expenses_total: 0,
      contributed_total: 300000,
      total_cost: 300000,
    });
    expect(byId(before)).toEqual({
      [company]: party(company, companyName, 100000, 0, null),
      [ravi]: party(ravi, "Ravi", 200000, 0, null),
    });

    at("02-03");
    await spend(car, ravi, "transport", 10000, "2026-02-03");
    at("02-18");
    await tx((t) =>
      sales.record(t, {
        car_id: car,
        sale_price: r(290000),
        sold_on: "2026-02-18",
        shares: [by(ravi, 12000), by(company, 8000)],
      })
    );

    const after = await read(car);
    expect(after).toMatchObject({
      status: "Sold",
      expenses_total: 10000,
      total_cost: 310000,
      sale: { sale_price: 290000, sold_on: "2026-02-18", buyer: null, result: -20000 },
    });
    expect(byId(after)).toEqual({
      [company]: party(company, companyName, 100000, 0, -8000),
      [ravi]: party(ravi, "Ravi", 200000, 10000, -12000),
    });
    expect(payouts(after)).toEqual({ [company]: r(92000), [ravi]: r(198000) });
    expect(paidOut(after)).toBe(r(290000));
  });

  it.each(["the company", "an investor"])(
    "CS3: profit is 50,000 before and after %s receives the holding charge",
    async (receiver) => {
      const car = await newCar("KA-01", 450000, "2026-01-01", [
        by(company, 250000),
        by(ravi, 200000),
      ]);
      await tx((t) => holding.set(t, { car_id: car, amount: r(5000), from: "City Showroom" }));
      at("01-10");
      await tx((t) =>
        sales.record(t, {
          car_id: car,
          sale_price: r(500000),
          sold_on: "2026-01-10",
          shares: [by(ravi, 25000), by(company, 25000)],
        })
      );

      const check = async (received_on: string | null, received_by: string | null) => {
        const statement = await read(car);
        expect(statement).toMatchObject({
          purchase_price: 450000,
          total_cost: 450000,
          sale: { sale_price: 500000, result: 50000 },
          holding_charge: {
            amount: 5000,
            counterparty: "City Showroom",
            received_on,
            received_by,
          },
        });
        expect(Object.keys(statement.holding_charge!).sort()).toEqual([
          "amount",
          "counterparty",
          "received_by",
          "received_on",
        ]);
        expect(payouts(statement)).toEqual({ [company]: r(275000), [ravi]: r(225000) });
        expect(paidOut(statement)).toBe(r(500000));
      };
      await check(null, null);

      at("01-20");
      const { id } = (await holding.forCar({ db }, car))!;
      const investor_id = receiver === "an investor" ? ravi : null;
      await tx((t) => holding.receive(t, { id, received_on: "2026-01-20", investor_id }));
      await check("2026-01-20", investor_id ? "Ravi" : companyName);
    }
  );
});
