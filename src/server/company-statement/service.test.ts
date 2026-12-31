/**
 * The owner's month or year. Worked examples OS1-OS6 ("Statements"): the story below is
 * the one in docs/worked-examples.md, plus one cash to bank transfer that must not show.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import type { CompanyStatement } from "@/lib/types";

import { position } from "../capital/position";
import * as capital from "../capital/service";
import { forCar } from "../car-statement/service";
import * as cars from "../cars/service";
import * as commissions from "../commissions/service";
import * as confidential from "../confidential/service";
import { clock, runTx, type Tx } from "../db/tx";
import * as investors from "../investors/service";
import * as expenses from "../office-expenses/service";
import * as parkSell from "../park-sell/service";
import * as sales from "../sales/service";
import * as statements from "../statements/service";
import { testDb } from "../test/db";
import { r } from "../test/story";
import { forPeriod } from "./service";

const { db, client } = testDb();

const realNow = clock.now;
let time = 0;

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

const JAN = { from: "2026-01-01", to: "2026-01-31" };
const FEB = { from: "2026-02-01", to: "2026-02-28" };
const MAR = { from: "2026-03-01", to: "2026-03-31" };
const YEAR = { from: "2026-01-01", to: "2026-12-31" };

async function story() {
  at("01-01");
  const owner = (await db.collection("parties").findOne({ kind: "company" }))!;
  const co = String(owner._id);
  const coName = String(owner.name);
  const ravi = await tx((t) =>
    investors.create(t, { name: "Ravi", initial: r(500000), date: "2026-01-01" })
  );
  const deposit = await tx((t) =>
    capital.deposit(t, { amount: r(2000000), date: "2026-01-01", source: "owner_funds" })
  );

  const newCar = (reg_no: string, price: number, day: string, funding: cars.FundingInput[]) =>
    tx((t) =>
      cars.create(
        t,
        {
          reg_no,
          make: "Maruti",
          model: "Swift",
          year: 2020,
          purchase_price: r(price),
          purchased_on: `2026-${day}`,
        },
        funding
      )
    );
  const spend = (
    car_id: string,
    paid_by_party_id: string,
    category: string,
    rupees: number,
    day: string
  ) =>
    tx((t) =>
      cars.addExpense(t, {
        car_id,
        paid_by_party_id,
        category,
        amount: r(rupees),
        date: `2026-${day}`,
      })
    );

  at("01-05");
  const ka01 = await newCar("KA-01", 400000, "01-05", [by(co, 200000), by(ravi, 200000)]);
  at("01-10");
  const repairs = await spend(ka01, co, "repairs", 15000, "01-10");
  const rto = await spend(ka01, ravi, "rto", 5000, "01-10");
  at("01-12");
  const commission = await tx((t) =>
    commissions.create(t, { kind: "loan", amount: r(8000), received_on: "2026-01-12" })
  );
  at("01-15");
  const ps = await tx((t) =>
    parkSell.create(t, {
      owner_name: "Kumar",
      owner_price: r(400000),
      expected_price: r(430000),
    })
  );
  await tx((t) =>
    parkSell.recordSale(t, {
      id: ps,
      final_price: r(430000),
      owner_paid: r(400000),
      our_share: r(30000),
    })
  );
  at("01-20");
  const sale = {
    car_id: ka01,
    sale_price: r(500000),
    sold_on: "2026-01-20",
    shares: [by(ravi, 40000), by(co, 40000)],
  };
  await tx((t) => sales.record(t, sale));
  await tx((t) => confidential.record(t, { amount: r(25000), date: "2026-01-20" }));
  at("01-22");
  await tx((t) => capital.transfer(t, { amount: r(100000), date: "2026-01-22", from: "cash" }));
  at("01-25");
  const mh02 = await newCar("MH-02", 300000, "01-25", [by(co, 100000), by(ravi, 200000)]);
  at("01-28");
  await tx((t) => investors.withdraw(t, { party_id: ravi, amount: r(50000), date: "2026-01-28" }));
  at("01-31");
  const rent = await tx((t) =>
    expenses.create(t, { name: "Rent", amount: r(25000), due_on: "2026-01-31" })
  );
  await tx((t) => expenses.markPaid(t, { id: rent }));
  const salary = await tx((t) =>
    capital.withdrawal(t, {
      amount: r(40000),
      date: "2026-01-31",
      reason: "salary",
      paid_to: "Imran",
    })
  );

  const ids = { co, coName, ravi, ka01, mh02, deposit, salary, repairs, rto };
  return { ...ids, commission, ps, rent, sale };
}

type Story = Awaited<ReturnType<typeof story>>;

/** February: Ravi pays MH-02's transport and it is sold at a loss. */
async function february({ co, ravi, mh02 }: Story) {
  at("02-03");
  const transport = await tx((t) =>
    cars.addExpense(t, {
      car_id: mh02,
      paid_by_party_id: ravi,
      category: "transport",
      amount: r(10000),
      date: "2026-02-03",
    })
  );
  at("02-18");
  await tx((t) =>
    sales.record(t, {
      car_id: mh02,
      sale_price: r(290000),
      sold_on: "2026-02-18",
      shares: [by(ravi, 12000), by(co, 8000)],
    })
  );
  return transport;
}

/** Ravi's January statement, approved on 1 Feb. */
async function approveJanuary({ ravi }: Story) {
  at("02-01");
  const id = await tx((t) =>
    statements.create(t, { party_id: ravi, period_from: JAN.from, period_to: JAN.to })
  );
  await tx((t) => statements.approve(t, id));
  return id;
}

const read = async (period: { from: string; to: string }): Promise<CompanyStatement> => {
  const statement = await forPeriod({ db }, period);
  checkTotals(statement);
  return statement;
};

const sum = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + r(value(row)), 0);

/** Every total is the sum of its printed rows, to the paisa; no transfer in money. */
function checkTotals(s: CompanyStatement) {
  const { cars_bought: bought, cars_sold: sold, park_sell: ps, profit, money } = s;
  for (const key of ["price", "company", "investors"] as const) {
    expect(r(bought[key]), `cars_bought.${key}`).toBe(sum(bought.rows, (row) => row[key]));
  }
  for (const key of ["cost", "sale_price", "result", "company_share", "investor_share"] as const) {
    expect(r(sold[key]), `cars_sold.${key}`).toBe(sum(sold.rows, (row) => row[key]));
  }
  for (const row of sold.rows) {
    expect(r(row.cost) + r(row.company_share) + r(row.investor_share)).toBe(r(row.sale_price));
    expect(r(row.result)).toBe(r(row.sale_price) - r(row.cost));
  }
  for (const section of [s.car_expenses, s.commissions, s.office_expenses]) {
    expect(r(section.total)).toBe(sum<{ amount: number }>(section.rows, (row) => row.amount));
  }
  for (const key of ["final_price", "owner_paid", "income"] as const) {
    expect(r(ps[key]), `park_sell.${key}`).toBe(sum(ps.rows, (row) => row[key]));
  }
  expect(profit).toMatchObject({
    car_shares: sold.company_share,
    commissions: s.commissions.total,
    park_sell: ps.income,
    office_expenses: s.office_expenses.total,
  });
  expect(r(profit.total)).toBe(
    r(profit.car_shares) + r(profit.commissions) + r(profit.park_sell) - r(profit.office_expenses)
  );
  expect(r(money.money_in)).toBe(sum(money.rows, (row) => row.money_in));
  expect(r(money.money_out)).toBe(sum(money.rows, (row) => row.money_out));
  const categories = money.rows.map((row) => row.category as string);
  expect(new Set(categories).size).toBe(categories.length);
  expect(categories).not.toContain("transfer");
  expect(categories).not.toContain("reversal");
  for (const row of money.rows) expect(Math.min(row.money_in, row.money_out)).toBe(0);
  for (const category of ["deposit", "withdrawal"] as const) {
    const row = money.rows.find((item) => item.category === category);
    const listed = sum(
      money.entries.filter((entry) => entry.category === category),
      (entry) => entry.amount
    );
    const net =
      category === "deposit"
        ? r(row?.money_in ?? 0) - r(row?.money_out ?? 0)
        : r(row?.money_out ?? 0) - r(row?.money_in ?? 0);
    expect(listed, category).toBe(net);
  }
  expect(r(s.stock.price)).toBe(sum(s.stock.rows, (row) => row.price));
  expect(r(s.stock.cost)).toBe(sum(s.stock.rows, (row) => row.cost));
}

const moneyRows = (s: CompanyStatement) =>
  Object.fromEntries(
    s.money.rows
      .filter((row) => row.money_in !== 0 || row.money_out !== 0)
      .map((row) => [row.category, [r(row.money_in), r(row.money_out)]])
  );

const carRef = (car_id: string, reg_no: string) => ({
  car_id,
  reg_no,
  name: "2020 Maruti Swift",
});

const none = <T extends object>(totals: T) => ({ rows: [], ...totals });

describe("company statement", () => {
  it("cars bought counts only the funding dated by the period end", async () => {
    const s = await story();
    const funding = await db
      .collection("car_contributions")
      .findOne({ car_id: s.mh02, party_id: s.ravi });
    await db
      .collection("car_contributions")
      .updateOne({ _id: funding!._id }, { $set: { date: "2026-02-01" } });

    const { cars_bought } = await read(JAN);

    expect(cars_bought).toMatchObject({ company: 300000, investors: 200000 });
  });

  it("ST11: a sale moved to February takes its profit and money with it", async () => {
    const s = await story();
    const before = await position({ db });
    at("02-10");

    await tx((t) => sales.edit(t, { ...s.sale, sold_on: "2026-02-05" }));

    const january = await read(JAN);
    expect(january.cars_sold.rows).toEqual([]);
    expect(january.profit.total).toBe(13000);
    expect(january.money.rows.map((row) => row.category)).not.toContain("car_sale_return");
    expect(january.money).toMatchObject({ money_in: 2038000, money_out: 380000 });
    expect(january.stock.rows.map((row) => row.reg_no).sort()).toEqual(["KA-01", "MH-02"]);
    const next = await read(FEB);
    expect(next.cars_sold).toMatchObject({ company_share: 40000, investor_share: 40000 });
    expect(moneyRows(next).car_sale_return).toEqual([r(255000), 0]);
    expect(next.money).toMatchObject({ money_in: 255000, money_out: 0 });
    expect(await position({ db })).toEqual(before);
  });

  it("ST11: after a split edit dated March, a move leaves no sale money behind", async () => {
    const s = await story();
    at("03-10");
    // 2,65,000 all to the bank: March nets +10,000, its cash and bank parts of opposite signs.
    await tx((t) =>
      sales.edit(t, {
        ...s.sale,
        shares: [by(s.ravi, 30000), by(s.co, 50000)],
        entry_date: "2026-03-10",
        cash: 0,
        bank: r(265000),
      })
    );
    const before = await position({ db });

    await tx((t) =>
      sales.edit(t, {
        ...s.sale,
        sold_on: "2026-02-05",
        shares: [by(s.ravi, 30000), by(s.co, 50000)],
      })
    );

    expect(moneyRows(await read(JAN))).not.toHaveProperty("car_sale_return");
    expect(moneyRows(await read(MAR))).not.toHaveProperty("car_sale_return");
    expect(moneyRows(await read(FEB)).car_sale_return).toEqual([r(265000), 0]);
    expect((await read(FEB)).cars_sold).toMatchObject({ company_share: 50000 });
    expect(await position({ db })).toEqual(before);
  });

  it("OS1: January lists every section and a profit of 53,000", async () => {
    const s = await story();
    await february(s);
    const statement = await read(JAN);
    const { car_expenses, money, ...rest } = statement;

    expect(rest).toEqual({
      period_from: JAN.from,
      period_to: JAN.to,
      cars_bought: {
        rows: [
          {
            ...carRef(s.ka01, "KA-01"),
            purchased_on: "2026-01-05",
            price: 400000,
            company: 200000,
            investors: 200000,
          },
          {
            ...carRef(s.mh02, "MH-02"),
            purchased_on: "2026-01-25",
            price: 300000,
            company: 100000,
            investors: 200000,
          },
        ],
        price: 700000,
        company: 300000,
        investors: 400000,
      },
      cars_sold: {
        rows: [
          {
            ...carRef(s.ka01, "KA-01"),
            sold_on: "2026-01-20",
            cost: 420000,
            sale_price: 500000,
            result: 80000,
            company_share: 40000,
            investor_share: 40000,
          },
        ],
        cost: 420000,
        sale_price: 500000,
        result: 80000,
        company_share: 40000,
        investor_share: 40000,
      },
      commissions: {
        rows: [
          {
            id: s.commission,
            received_on: "2026-01-12",
            kind: "loan",
            description: null,
            reg_no: null,
            amount: 8000,
          },
        ],
        total: 8000,
      },
      park_sell: {
        rows: [
          {
            id: s.ps,
            sold_on: "2026-01-15",
            owner_name: "Kumar",
            final_price: 430000,
            owner_paid: 400000,
            income: 30000,
          },
        ],
        final_price: 430000,
        owner_paid: 400000,
        income: 30000,
      },
      office_expenses: {
        rows: [{ id: s.rent, paid_on: "2026-01-31", name: "Rent", amount: 25000 }],
        total: 25000,
      },
      profit: {
        car_shares: 40000,
        commissions: 8000,
        park_sell: 30000,
        office_expenses: 25000,
        total: 53000,
      },
      stock: {
        rows: [
          {
            ...carRef(s.mh02, "MH-02"),
            purchased_on: "2026-01-25",
            price: 300000,
            cost: 300000,
          },
        ],
        price: 300000,
        cost: 300000,
      },
    });

    const expense = (id: string, category: string, paid_by: string, amount: number) => ({
      ...carRef(s.ka01, "KA-01"),
      id,
      date: "2026-01-10",
      category,
      note: null,
      paid_by,
      amount,
    });
    expect(car_expenses.total).toBe(20000);
    expect(car_expenses.rows).toHaveLength(2);
    expect(car_expenses.rows).toEqual(
      expect.arrayContaining([
        expense(s.repairs, "repairs", s.coName, 15000),
        expense(s.rto, "rto", "Ravi", 5000),
      ])
    );

    expect(money.money_in).toBe(2293000);
    expect(money.money_out).toBe(380000);
    expect(moneyRows(statement)).toEqual({
      deposit: [r(2000000), 0],
      car_sale_return: [r(255000), 0],
      commission: [r(8000), 0],
      park_sell: [r(30000), 0],
      car_purchase: [0, r(300000)],
      car_expense: [0, r(15000)],
      office_expense: [0, r(25000)],
      withdrawal: [0, r(40000)],
    });
    expect(money.entries).toEqual([
      {
        id: s.deposit,
        entry_date: "2026-01-01",
        category: "deposit",
        reason: "owner_funds",
        name: null,
        amount: 2000000,
      },
      {
        id: s.salary,
        entry_date: "2026-01-31",
        category: "withdrawal",
        reason: "salary",
        name: "Imran",
        amount: 40000,
      },
    ]);
    // The company's and Ravi's payouts from KA-01 make up its sale price.
    expect(r(money.rows.find((row) => row.category === "car_sale_return")!.money_in)).toBe(
      r(statement.cars_sold.sale_price) - r(245000)
    );
  });

  it("OS2: February is MH-02's loss, money in 92,000, nothing out and no stock", async () => {
    const s = await story();
    const transport = await february(s);
    const statement = await read(FEB);

    expect(statement).toEqual({
      period_from: FEB.from,
      period_to: FEB.to,
      cars_bought: none({ price: 0, company: 0, investors: 0 }),
      cars_sold: {
        rows: [
          {
            ...carRef(s.mh02, "MH-02"),
            sold_on: "2026-02-18",
            cost: 310000,
            sale_price: 290000,
            result: -20000,
            company_share: -8000,
            investor_share: -12000,
          },
        ],
        cost: 310000,
        sale_price: 290000,
        result: -20000,
        company_share: -8000,
        investor_share: -12000,
      },
      car_expenses: {
        rows: [
          {
            ...carRef(s.mh02, "MH-02"),
            id: transport,
            date: "2026-02-03",
            category: "transport",
            note: null,
            paid_by: "Ravi",
            amount: 10000,
          },
        ],
        total: 10000,
      },
      commissions: none({ total: 0 }),
      park_sell: none({ final_price: 0, owner_paid: 0, income: 0 }),
      office_expenses: none({ total: 0 }),
      profit: {
        car_shares: -8000,
        commissions: 0,
        park_sell: 0,
        office_expenses: 0,
        total: -8000,
      },
      money: {
        rows: [{ category: "car_sale_return", money_in: 92000, money_out: 0 }],
        money_in: 92000,
        money_out: 0,
        entries: [],
      },
      stock: none({ price: 0, cost: 0 }),
    });
  });

  it("OS3: the year's profit of 45,000 is the position's profit less its loss", async () => {
    await february(await story());
    const { profit, money } = await read(YEAR);

    expect(profit).toEqual({
      car_shares: 32000,
      commissions: 8000,
      park_sell: 30000,
      office_expenses: 25000,
      total: 45000,
    });
    const capitalPosition = await position({ db });
    expect(capitalPosition).toMatchObject({ profit: 78000, loss: 33000 });
    expect(r(profit.total)).toBe(r(capitalPosition.profit) - r(capitalPosition.loss));
    expect(money.money_in).toBe(2385000);
    expect(money.money_out).toBe(380000);
  });

  it("OS4: a later sale edit changes January's shares, not January's money", async () => {
    const s = await story();
    await approveJanuary(s);
    await february(s);
    const before = await read(JAN);

    at("03-10");
    await tx((t) => sales.edit(t, { ...s.sale, shares: [by(s.ravi, 30000), by(s.co, 50000)] }));

    const january = await read(JAN);
    expect(january.cars_sold).toMatchObject({
      result: 80000,
      company_share: 50000,
      investor_share: 30000,
    });
    // Ravi gets 2,35,000 and the company 2,65,000 of the 5,00,000.
    const [sold] = january.cars_sold.rows;
    expect(r(sold.cost) + r(sold.company_share) + r(sold.investor_share)).toBe(r(500000));
    expect(january.profit.total).toBe(63000);
    expect(january.money).toEqual(before.money);

    const march = await read(MAR);
    expect(march.cars_sold.rows).toEqual([]);
    expect(march.profit.total).toBe(0);
    expect(moneyRows(march)).toEqual({ car_sale_return: [r(10000), 0] });
    expect(march.money.money_in).toBe(10000);
    expect(march.money.money_out).toBe(0);

    const year = await read(YEAR);
    expect(year.profit.total).toBe(55000);
    const capitalPosition = await position({ db });
    expect(r(year.profit.total)).toBe(r(capitalPosition.profit) - r(capitalPosition.loss));
  });

  it("OS5: a reversed deposit nets to 0 and a reversed transfer never shows", async () => {
    await story();
    at("02-05");
    const id = await tx((t) =>
      capital.deposit(t, { amount: r(100000), date: "2026-02-05", source: "owner_funds" })
    );
    const moved = await tx((t) =>
      capital.transfer(t, { amount: r(5000), date: "2026-02-05", from: "cash" })
    );
    at("02-06");
    await tx((t) => capital.reverse(t, { entry_id: id }));
    await tx((t) => capital.reverse(t, { entry_id: moved }));

    const { money } = await read(FEB);
    const deposits = money.rows.find((row) => row.category === "deposit");
    expect([deposits?.money_in ?? 0, deposits?.money_out ?? 0]).toEqual([0, 0]);
    expect(money.money_in).toBe(0);
    expect(money.money_out).toBe(0);
    expect(money.entries.map((entry) => [entry.entry_date, r(entry.amount)])).toEqual([
      ["2026-02-05", r(100000)],
      ["2026-02-06", r(-100000)],
    ]);
  });

  it("OS6: confidential profit changes no car, investor or owner statement", async () => {
    const s = await story();
    const approved = await approveJanuary(s);
    await february(s);
    at("03-01");
    const draft = await tx((t) =>
      statements.create(t, { party_id: s.ravi, period_from: FEB.from, period_to: FEB.to })
    );

    const reads = async () => ({
      ka01: await forCar({ db }, s.ka01),
      mh02: await forCar({ db }, s.mh02),
      list: await statements.list({ db }, s.ravi),
      approved: await statements.statementPage({ db }, approved),
      draft: await statements.statementPage({ db }, draft),
      january: await read(JAN),
      february: await read(FEB),
      year: await read(YEAR),
    });
    const before = await reads();
    expect(before.approved!.report).toBeTruthy();
    expect(before.draft!.report).toBeTruthy();
    const totalBefore = (await capital.accounts({ db })).total;

    const MARKER = 7654321; // paise
    at("03-02");
    for (const account of ["cash", "bank"] as const) {
      for (const car_id of [s.ka01, s.mh02, null]) {
        await tx((t) =>
          confidential.record(t, {
            amount: MARKER,
            date: "2026-01-20",
            car_id,
            note: "marker-note-zzq",
            account,
          })
        );
      }
    }
    const accounts = await capital.accounts({ db });
    expect(r(accounts.total) - r(totalBefore)).toBe(6 * MARKER);

    const after = await reads();
    expect(after).toEqual(before);
    const text = JSON.stringify(after);
    expect(text).not.toContain("marker-note-zzq");
    expect(text).not.toContain(String(MARKER / 100));

    // No balance on the owner statement: not by name, and not as a figure.
    const { total_capital, free_balance } = await position({ db });
    const balances = [total_capital, free_balance, accounts.cash, accounts.bank, accounts.total];
    const keys: string[] = [];
    const figures: number[] = [];
    const walk = (value: unknown) => {
      if (typeof value === "number") figures.push(value);
      if (value === null || typeof value !== "object") return;
      for (const [key, inner] of Object.entries(value)) {
        keys.push(key);
        walk(inner);
      }
    };
    walk([after.january, after.february, after.year]);
    expect(
      keys.filter((key) => /capital|free|cash|bank|balance|opening|closing|net/i.test(key))
    ).toEqual([]);
    for (const balance of balances) expect(figures).not.toContain(balance);
  });
});
