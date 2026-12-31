/**
 * Sale preview and record: worked examples W2-W7, W15 (record), C3, C5, B4, B6, C10 (sale),
 * two sales of one car, and a sale racing a contribution and a withdrawal. Edits are step 13.
 * Ported from supabase/tests/00011 and the sale parts of 00014, 00015 and 00016.
 *
 * pgTAP checks dropped, and what replaces them:
 * - 00005 (1 placeholder): retired.
 * - non-owner raises on record_car_sale (00011): auth/action.test.ts; the sale actions and
 *   drawer are step 14.
 * - clean slate, auth.users, app_owner, company party and capital seed rows: test/db.ts.
 * - "Ravi/Meena created" and "car created" setup checks: investors and cars service tests.
 * - "record_payout is dropped", "one edit_car_sale signature" (00016): no SQL functions.
 * - has_column car_sales.return_bank and the other has_column/has_function checks (00015):
 *   db/schema.test.ts and typecheck.
 * - "lock: record_car_sale locks the car first" (00014): the parallel cases here.
 * - "set constraints all immediate": the capital row is written before commit.
 * - every edit_car_sale / edit preview check (00011 W9, 00014 C4, 00015 B5, 00016): step 13.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import * as investors from "../investors/service";
import * as statements from "../statements/service";
import { testDb } from "../test/db";
import { preview, record, type RecordInput, type ShareInput } from "./service";

const { db, client } = testDb();

/** Rupees -> paise. */
const r = (rupees: number) => Math.round(rupees * 100);

const UNKNOWN = "00000000-0000-0000-0000-000000000000";

const realNow = clock.now;
let time = 0;
let company = "";

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  time = Date.parse("2025-06-01T06:00:00Z");
  company = String((await db.collection("parties").findOne({ kind: "company" }))!._id);
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const investor = (name: string, rupees: number) =>
  tx((t) => investors.create(t, { name, initial: r(rupees), date: "2025-01-01" }));

const seedCapital = (rupees = 1_000_000, split: { cash?: number; bank?: number } = {}) =>
  tx((t) =>
    capital.deposit(t, {
      amount: r(rupees),
      date: "2025-01-01",
      source: "owner_funds",
      ...(split.cash != null && { cash: r(split.cash) }),
      ...(split.bank != null && { bank: r(split.bank) }),
    })
  );

const by = (party_id: string, rupees: number, extra: { cash?: number; bank?: number } = {}) => ({
  party_id,
  amount: r(rupees),
  ...extra,
});

const newCar = (reg_no: string, price: number, funding: cars.FundingInput[]) =>
  tx((t) =>
    cars.create(
      t,
      { reg_no, purchase_price: r(price), purchased_on: "2025-01-15" },
      funding
    )
  );

const spend = (
  car_id: string,
  paid_by_party_id: string,
  category: string,
  rupees: number,
  split: { cash?: number; bank?: number } = {}
) =>
  tx((t) =>
    cars.addExpense(t, {
      car_id,
      paid_by_party_id,
      category,
      amount: r(rupees),
      date: "2025-01-18",
      ...split,
    })
  );

/** [party, rupees] pairs, in the order the drawer sends them: company last. */
type Shares = [string, number][];

const shares = (list: Shares): ShareInput[] =>
  list.map(([party_id, rupees]) => ({ party_id, amount: r(rupees) }));

const look = (car_id: string, price: number, list: Shares = []) =>
  preview({ db }, { car_id, sale_price: r(price), shares: shares(list) });

const sell = (
  car_id: string,
  price: number,
  list: Shares = [],
  extra: Partial<RecordInput> = {}
) =>
  tx((t) =>
    record(t, {
      car_id,
      sale_price: r(price),
      sold_on: "2025-02-01",
      buyer: "Kumar",
      shares: shares(list),
      ...extra,
    })
  );

const position = (party_id: string) => investors.position({ db }, party_id);
const accounts = () => capital.accounts({ db });

const count = (collection: string, filter = {}) =>
  db.collection(collection).countDocuments(filter);

const doc = async (collection: string, id: string) =>
  (await db.collection<{ _id: string }>(collection).findOne({ _id: id })) as Record<
    string,
    unknown
  > | null;

/** Everything a sale writes, to show that a preview or a blocked sale wrote nothing. */
const written = async () => ({
  sales: await count("car_sales"),
  shares: await count("car_sale_shares"),
  ledger: await count("ledger_entries"),
  capital: await count("capital_entries"),
  audit: await count("audit_log"),
  sold: await count("cars", { status: "Sold" }),
});

const ledgerOf = async (car_id: string) =>
  (await db.collection("ledger_entries").find({ car_id }).sort({ line_no: 1 }).toArray()).map(
    (row) => [row.party_id, row.type, row.amount, row.date, row.ref]
  );

/** [party, share paise] of a sale, sorted. */
const shareRows = async (sale_id: string) =>
  (await db.collection("car_sale_shares").find({ sale_id }).toArray())
    .map((row) => [row.party_id, row.amount, row.version])
    .sort();

/** Capital rows of one sale. */
const saleRows = (sale_id: string) =>
  db
    .collection("capital_entries")
    .find({ source_table: "car_sales", source_id: sale_id })
    .sort({ seq: 1 })
    .toArray();

/**
 * What each party takes out of the sale: its money in the car plus its signed share. The
 * company's must be what the capital log got, and all of them must add up to the price.
 */
async function expectPayouts(car_id: string, sale_id: string, price: number, expected: Shares) {
  const paid = new Map<string, number>();
  const add = async (collection: string, field: string) => {
    for (const row of await db
      .collection(collection)
      .find({ car_id, deleted_at: null })
      .toArray()) {
      paid.set(row[field], (paid.get(row[field]) ?? 0) + row.amount);
    }
  };
  await add("car_contributions", "party_id");
  await add("car_expenses", "paid_by_party_id");
  await add("ledger_entries", "party_id");

  expect(Object.fromEntries(paid)).toEqual(
    Object.fromEntries(expected.map(([party, rupees]) => [party, r(rupees)]))
  );
  expect([...paid.values()].reduce((sum, amount) => sum + amount, 0)).toBe(r(price));
  const toCompany = (await saleRows(sale_id)).reduce((sum, row) => sum + row.amount, 0);
  expect(toCompany).toBe(paid.get(company) ?? 0);
}

/** KA-01 of W2: cost 4,20,000, Ravi 2,05,000 and the company 2,15,000 of it. */
async function ka01(split: { cash?: number; bank?: number }[] = [{}, {}, {}]) {
  const [deposit, funding, repairs] = split;
  await seedCapital(1_000_000, deposit);
  const ravi = await investor("Ravi", 500000);
  const car = await newCar("KA-01", 400000, [
    by(company, 200000, {
      ...(funding.cash != null && { cash: r(funding.cash) }),
      ...(funding.bank != null && { bank: r(funding.bank) }),
    }),
    by(ravi, 200000),
  ]);
  await spend(car, company, "Repairs", 15000, {
    ...(repairs.cash != null && { cash: r(repairs.cash) }),
    ...(repairs.bank != null && { bank: r(repairs.bank) }),
  });
  await spend(car, ravi, "RTO", 5000);
  return { ravi, car };
}

/** TN-09 of W4. */
async function tn09() {
  await seedCapital();
  const ravi = await investor("Ravi", 500000);
  const meena = await investor("Meena", 100000);
  const car = await newCar("TN-09", 600000, [
    by(company, 200000),
    by(ravi, 300000),
    by(meena, 100000),
  ]);
  return { ravi, meena, car };
}

/** MH-12 of W6. */
async function mh12() {
  await seedCapital();
  const meena = await investor("Meena", 100000);
  const car = await newCar("MH-12", 400000, [by(company, 300000), by(meena, 100000)]);
  return { meena, car };
}

/** A company-only car of 1,00,000. */
async function ownCar() {
  await seedCapital();
  return newCar("KA-04", 100000, [by(company, 100000)]);
}

// --- profit -------------------------------------------------------------------

describe("profit", () => {
  it("W2: preview of 5,00,000 gives cost 4,20,000, profit 80,000 and writes nothing", async () => {
    const { ravi, car } = await ka01();
    const before = await written();

    expect(
      await look(car, 500000, [
        [ravi, 40000],
        [company, 40000],
      ])
    ).toEqual({
      cost: 420000,
      result: 80000,
      company_return: 255000,
      investor_returns: [{ party_id: ravi, party_name: "Ravi", amount: 245000 }],
      errors: [],
      warnings: [],
      parties: [
        {
          party_id: ravi,
          party_name: "Ravi",
          party_kind: "investor",
          capital_in_car: 205000,
          share: 40000,
          new_total_capital: 540000,
          new_free_balance: 540000,
        },
        {
          party_id: company,
          party_name: expect.any(String),
          party_kind: "company",
          capital_in_car: 215000,
          share: 40000,
          new_total_capital: null,
          new_free_balance: null,
        },
      ],
    });
    expect(await written()).toEqual(before);
  });

  it("W2: with no shares yet, preview still gives cost and result", async () => {
    const { ravi, car } = await ka01();

    expect(await look(car, 500000)).toEqual({
      cost: 420000,
      result: 80000,
      company_return: 215000,
      // Every investor with money in the car, typed share or not.
      investor_returns: [{ party_id: ravi, party_name: "Ravi", amount: 205000 }],
      parties: [],
      errors: ["shares sum to ₹0.00 but profit is ₹80000.00"],
      warnings: [],
    });
  });

  it("W2: record pays Ravi 2,45,000 and the company 2,55,000; Ravi 5,40,000", async () => {
    const { ravi, car } = await ka01();

    const sale = await sell(car, 500000, [
      [ravi, 40000],
      [company, 40000],
    ]);

    await expectPayouts(car, sale, 500000, [
      [ravi, 245000],
      [company, 255000],
    ]);
    expect(await doc("car_sales", sale)).toMatchObject({
      car_id: car,
      sale_price: r(500000),
      sold_on: "2025-02-01",
      buyer: "Kumar",
      version: 1,
      return_cash: r(255000),
      return_bank: 0,
      entry_date: null,
      deleted_at: null,
    });
    expect((await doc("cars", car))!.status).toBe("Sold");
    expect(await ledgerOf(car)).toEqual([
      [ravi, "profit_share", r(40000), "2025-02-01", sale],
      [company, "profit_share", r(40000), "2025-02-01", sale],
    ]);
    expect(await shareRows(sale)).toEqual(
      [
        [ravi, r(40000), 1],
        [company, r(40000), 1],
      ].sort()
    );
    expect(await position(ravi)).toMatchObject({
      total_capital: 540000,
      in_cars: 0,
      free_balance: 540000,
      net_value: 540000,
    });
  });

  it("W3: Ravi 0: company takes all 80,000, Ravi gets no ledger row", async () => {
    const { ravi, car } = await ka01();

    const sale = await sell(car, 500000, [
      [ravi, 0],
      [company, 80000],
    ]);

    await expectPayouts(car, sale, 500000, [
      [ravi, 205000],
      [company, 295000],
    ]);
    expect(await ledgerOf(car)).toEqual([
      [company, "profit_share", r(80000), "2025-02-01", sale],
    ]);
    expect(await shareRows(sale)).toEqual(
      [
        [ravi, 0, 1],
        [company, r(80000), 1],
      ].sort()
    );
    expect(await position(ravi)).toMatchObject({
      total_capital: 500000,
      free_balance: 500000,
    });
  });

  it("W4: 30,000 / 15,000 / 45,000 of 90,000", async () => {
    const { ravi, meena, car } = await tn09();

    const sale = await sell(car, 690000, [
      [ravi, 30000],
      [meena, 15000],
      [company, 45000],
    ]);

    await expectPayouts(car, sale, 690000, [
      [ravi, 330000],
      [meena, 115000],
      [company, 245000],
    ]);
    expect((await ledgerOf(car)).map((row) => row[2])).toEqual([
      r(30000),
      r(15000),
      r(45000),
    ]);
    expect((await position(ravi)).total_capital).toBe(530000);
    expect((await position(meena)).total_capital).toBe(115000);
  });

  it("W4: a share above the profit, or a negative remainder, is blocked", async () => {
    const { ravi, meena, car } = await tn09();
    const tooMuch: Shares = [
      [ravi, 100000],
      [meena, 0],
      [company, -10000],
    ];
    const together: Shares = [
      [ravi, 60000],
      [meena, 40000],
      [company, -10000],
    ];
    const before = await written();

    expect((await look(car, 690000, tooMuch)).errors).toEqual([
      "cannot be more than the total profit ₹90000.00",
      "share amounts cannot be negative",
    ]);
    expect((await look(car, 690000, together)).errors).toEqual([
      "share amounts cannot be negative",
    ]);
    await expect(sell(car, 690000, tooMuch)).rejects.toThrow(
      "cannot be more than the total profit ₹90000.00"
    );
    await expect(sell(car, 690000, together)).rejects.toThrow(
      "share amounts cannot be negative"
    );
    expect(await written()).toEqual(before);
  });

  it("shares must add up to the paisa, and only parties in the car take one", async () => {
    const { ravi, car } = await ka01();
    const meena = await investor("Meena", 100000);
    const before = await written();

    await expect(
      sell(car, 500000, [
        [ravi, 40000],
        [company, 39999.99],
      ])
    ).rejects.toThrow("shares sum to ₹79999.99 but profit is ₹80000.00");
    await expect(
      sell(car, 500000, [
        [meena, 40000],
        [company, 40000],
      ])
    ).rejects.toThrow("Meena has no capital in this car");
    expect(await written()).toEqual(before);
  });
});

// --- loss ---------------------------------------------------------------------

describe("loss", () => {
  it("W5: 30,000 split equally; Ravi 4,85,000", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    const car = await newCar("KA-05", 420000, [by(company, 210000), by(ravi, 210000)]);
    const half: Shares = [
      [ravi, 15000],
      [company, 15000],
    ];

    expect(await look(car, 390000, half)).toMatchObject({
      cost: 420000,
      result: -30000,
      company_return: 195000,
      errors: [],
      warnings: [],
    });
    const sale = await sell(car, 390000, half);

    await expectPayouts(car, sale, 390000, [
      [ravi, 195000],
      [company, 195000],
    ]);
    expect(await ledgerOf(car)).toEqual([
      [ravi, "loss_share", r(-15000), "2025-02-01", sale],
      [company, "loss_share", r(-15000), "2025-02-01", sale],
    ]);
    expect(await position(ravi)).toMatchObject({
      total_capital: 485000,
      free_balance: 485000,
    });
  });

  it("W6: Meena 1,20,000 of the loss is blocked and nothing is written", async () => {
    const { meena, car } = await mh12();
    const tooMuch: Shares = [
      [meena, 120000],
      [company, 30000],
    ];
    const message =
      "Meena's total capital would go below zero (−₹20000.00). The most Meena can take is " +
      "₹100000.00. Give the rest to the company.";
    const before = await written();

    expect((await look(car, 250000, tooMuch)).errors).toEqual([message]);
    await expect(sell(car, 250000, tooMuch)).rejects.toThrow(message);
    expect(await written()).toEqual(before);
    expect((await doc("cars", car))!.status).toBe("Available");
  });

  it("W6: Meena 1,00,000 and company 50,000 is saved; Meena is at 0", async () => {
    const { meena, car } = await mh12();

    const sale = await sell(car, 250000, [
      [meena, 100000],
      [company, 50000],
    ]);

    await expectPayouts(car, sale, 250000, [
      [meena, 0],
      [company, 250000],
    ]);
    expect(await position(meena)).toMatchObject({ total_capital: 0, free_balance: 0 });
    expect(await investors.freeBalances({ db })).toEqual([]);
  });

  it("W7: free balance −50,000 warns but saves; the later sale brings it to 3,10,000", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    const carA = await newCar("A", 300000, [by(company, 100000), by(ravi, 200000)]);
    const carB = await newCar("B", 300000, [by(ravi, 300000)]);
    const allToRavi: Shares = [
      [ravi, 250000],
      [company, 0],
    ];

    const seen = await look(carA, 50000, allToRavi);
    expect(seen.errors).toEqual([]);
    expect(seen.warnings).toEqual([
      "Ravi's free balance will be −₹50000.00. Ravi can't invest or withdraw until it is " +
        "back above zero.",
    ]);
    expect(seen.parties[0]).toMatchObject({
      new_total_capital: 250000,
      new_free_balance: -50000,
    });

    const saleA = await sell(carA, 50000, allToRavi);
    await expectPayouts(carA, saleA, 50000, [
      [ravi, -50000],
      [company, 100000],
    ]);
    expect(await position(ravi)).toMatchObject({
      total_capital: 250000,
      in_cars: 300000,
      free_balance: -50000,
    });

    const saleB = await sell(carB, 360000, [[ravi, 60000]]);
    await expectPayouts(carB, saleB, 360000, [[ravi, 360000]]);
    expect(await position(ravi)).toMatchObject({
      total_capital: 310000,
      in_cars: 0,
      free_balance: 310000,
    });
  });
});

// --- company-only car, dates, other blocks ------------------------------------

describe("company-only car", () => {
  it("with no shares typed, the whole profit is the company's", async () => {
    const car = await ownCar();

    expect(await look(car, 120000)).toMatchObject({
      cost: 100000,
      result: 20000,
      company_return: 120000,
      errors: [],
    });
    const sale = await sell(car, 120000);

    await expectPayouts(car, sale, 120000, [[company, 120000]]);
    expect(await shareRows(sale)).toEqual([[company, r(20000), 1]]);
    expect(await ledgerOf(car)).toEqual([
      [company, "profit_share", r(20000), "2025-02-01", sale],
    ]);
  });

  it("a break-even sale posts no shares and no ledger rows", async () => {
    const car = await ownCar();

    const sale = await sell(car, 100000);

    await expectPayouts(car, sale, 100000, [[company, 100000]]);
    expect(await shareRows(sale)).toEqual([]);
    expect(await ledgerOf(car)).toEqual([]);
    expect((await doc("cars", car))!.status).toBe("Sold");
  });

  it("price must be positive, the car must exist and not be sold", async () => {
    const car = await ownCar();

    await expect(sell(car, 0)).rejects.toThrow("sale_price must be positive");
    await expect(sell(UNKNOWN, 1)).rejects.toThrow("query returned no rows");
    await expect(look(UNKNOWN, 1)).rejects.toThrow("query returned no rows");

    await sell(car, 120000);
    await expect(sell(car, 130000)).rejects.toThrow("car already sold");
    expect(await count("car_sales")).toBe(1);
  });
});

describe("W15: no future sale dates", () => {
  it("tomorrow is blocked, today is allowed", async () => {
    const car = await ownCar();
    const before = await written();

    await expect(sell(car, 120000, [], { sold_on: "2025-06-02" })).rejects.toThrow(
      "Sale date cannot be in the future."
    );
    expect(await written()).toEqual(before);

    const sale = await sell(car, 120000, [], { sold_on: "2025-06-01" });
    await expectPayouts(car, sale, 120000, [[company, 120000]]);
  });

  it("at 2025-02-28 19:00 UTC, today in India is 2025-03-01", async () => {
    const car = await ownCar();
    time = Date.parse("2025-02-28T19:00:00Z");

    await expect(sell(car, 120000, [], { sold_on: "2025-03-02" })).rejects.toThrow(
      "Sale date cannot be in the future."
    );
    const sale = await sell(car, 120000, [], { sold_on: "2025-03-01" });
    await expectPayouts(car, sale, 120000, [[company, 120000]]);
  });
});

// --- company capital ----------------------------------------------------------

describe("company capital", () => {
  it("C3: the sale returns 2,55,000 in one row; capital 10,40,000", async () => {
    const { ravi, car } = await ka01();
    expect((await accounts()).total).toBe(785000);

    const sale = await sell(car, 500000, [
      [ravi, 40000],
      [company, 40000],
    ]);

    await expectPayouts(car, sale, 500000, [
      [ravi, 245000],
      [company, 255000],
    ]);
    expect((await accounts()).total).toBe(1040000);
    expect(await saleRows(sale)).toHaveLength(1);
    const [last] = await capital.log({ db }, { limit: 1 });
    expect(last).toMatchObject({
      category: "car_sale_return",
      entry_date: "2025-02-01",
      amount: 255000,
      balance_after: 1040000,
      source_label: "KA-01 sold to Kumar (sale v1)",
      link_path: `/cars/${car}`,
      counterparty: "Kumar",
    });
  });

  it("C5: a loss returns less: MH-01 1,95,000, the W6 car 2,50,000", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    const meena = await investor("Meena", 100000);

    const mh01 = await newCar("MH-01", 420000, [by(company, 210000), by(ravi, 210000)]);
    expect((await accounts()).total).toBe(790000);
    const first = await sell(mh01, 390000, [
      [ravi, 15000],
      [company, 15000],
    ]);
    await expectPayouts(mh01, first, 390000, [
      [ravi, 195000],
      [company, 195000],
    ]);
    expect((await accounts()).total).toBe(985000);

    const w6 = await newCar("MH-12", 400000, [by(company, 300000), by(meena, 100000)]);
    expect((await accounts()).total).toBe(685000);
    const second = await sell(w6, 250000, [
      [meena, 100000],
      [company, 50000],
    ]);
    await expectPayouts(w6, second, 250000, [
      [meena, 0],
      [company, 250000],
    ]);
    expect((await accounts()).total).toBe(935000);
  });

  it("B4: 2,55,000 back as 55,000 cash and 2,00,000 bank", async () => {
    const { ravi, car } = await ka01([
      { cash: 400000, bank: 600000 },
      { cash: 50000, bank: 150000 },
      { cash: 15000, bank: 0 },
    ]);
    expect(await accounts()).toEqual({ cash: 335000, bank: 450000, total: 785000 });

    const sale = await sell(
      car,
      500000,
      [
        [ravi, 40000],
        [company, 40000],
      ],
      { cash: r(55000), bank: r(200000) }
    );

    await expectPayouts(car, sale, 500000, [
      [ravi, 245000],
      [company, 255000],
    ]);
    expect(await accounts()).toEqual({ cash: 390000, bank: 650000, total: 1040000 });
    expect(await doc("car_sales", sale)).toMatchObject({
      return_cash: r(55000),
      return_bank: r(200000),
    });
    expect((await saleRows(sale))[0]).toMatchObject({
      amount: r(255000),
      cash_amount: r(55000),
      bank_amount: r(200000),
    });
  });

  it("B4: a return split that does not add up saves nothing", async () => {
    const { ravi, car } = await ka01();
    const half: Shares = [
      [ravi, 40000],
      [company, 40000],
    ];
    const before = await written();

    await expect(
      sell(car, 500000, half, { cash: r(55000), bank: r(100000) })
    ).rejects.toThrow("Cash ₹55,000 + bank ₹1,00,000 must equal ₹2,55,000.");
    await expect(
      sell(car, 500000, half, { cash: r(-1), bank: r(255001) })
    ).rejects.toThrow("Cash and bank cannot be negative.");
    expect(await written()).toEqual(before);
    expect((await doc("cars", car))!.status).toBe("Available");
  });

  it("B6: on a loss the company pays 50,000 as 20,000 cash and 30,000 bank", async () => {
    await seedCapital(1_040_000, { cash: 590000, bank: 450000 });
    const ravi = await investor("Ravi", 500000);
    const car = await newCar("MH-02", 200000, [
      by(company, 100000, { cash: 0, bank: r(100000) }),
      by(ravi, 100000),
    ]);
    expect(await accounts()).toEqual({ cash: 590000, bank: 350000, total: 940000 });
    const allToCompany: Shares = [[company, 150000]];
    expect((await look(car, 50000, allToCompany)).company_return).toBe(-50000);

    const sale = await sell(car, 50000, allToCompany, { cash: r(20000), bank: r(30000) });

    // Ravi takes back his 1,00,000; the company's side is -50,000.
    await expectPayouts(car, sale, 50000, [
      [ravi, 100000],
      [company, -50000],
    ]);
    expect(await accounts()).toEqual({ cash: 570000, bank: 320000, total: 890000 });
    expect((await saleRows(sale))[0]).toMatchObject({
      amount: r(-50000),
      cash_amount: r(-20000),
      bank_amount: r(-30000),
    });
    expect(await doc("car_sales", sale)).toMatchObject({
      return_cash: r(20000),
      return_bank: r(30000),
    });
  });

  it("B6: an investor-only car returns nothing to the company", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    const car = await newCar("RJ-01", 100000, [by(ravi, 100000)]);
    const gain: Shares = [[ravi, 20000]];
    expect((await look(car, 120000, gain)).company_return).toBe(0);
    const before = await written();

    await expect(sell(car, 120000, gain, { cash: r(1), bank: 0 })).rejects.toThrow(
      "Cash ₹1 + bank ₹0 must equal ₹0."
    );
    expect(await written()).toEqual(before);

    const sale = await sell(car, 120000, gain);
    await expectPayouts(car, sale, 120000, [[ravi, 120000]]);
    expect(await saleRows(sale)).toEqual([]);
    expect(await accounts()).toEqual({ cash: 1000000, bank: 0, total: 1000000 });
  });

  it("C10: deposit, withdrawal and an investor-only sale log nothing", async () => {
    const ravi = await investor("Ravi", 500000);
    await tx((t) =>
      investors.withdraw(t, { party_id: ravi, amount: r(100000), date: "2025-01-10" })
    );
    const car = await newCar("TN-10", 300000, [by(ravi, 300000)]);

    const sale = await sell(car, 360000, [[ravi, 60000]]);

    await expectPayouts(car, sale, 360000, [[ravi, 360000]]);
    expect(await count("capital_entries")).toBe(0);
    expect((await accounts()).total).toBe(0);
    expect((await position(ravi)).total_capital).toBe(460000);
  });
});

// --- parallel -----------------------------------------------------------------

type Settled = PromiseSettledResult<unknown>[];

/** Which of two racing writes was refused, and why. */
function loser(results: Settled) {
  expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
  const index = results.findIndex((x) => x.status === "rejected");
  return { index, message: (results[index] as PromiseRejectedResult).reason.message as string };
}

describe("parallel", () => {
  it("two sales of one car: exactly one is recorded", async () => {
    await seedCapital(10_000_000);
    const ravi = await investor("Ravi", 5_000_000);

    for (let i = 0; i < 10; i++) {
      const car = await newCar(`S${i}`, 200000, [by(company, 100000), by(ravi, 100000)]);
      const half: Shares = [
        [ravi, 10000],
        [company, 10000],
      ];
      const results = await Promise.allSettled([
        sell(car, 220000, half),
        sell(car, 220000, half),
      ]);

      expect(loser(results).message).toBe("car already sold");
      expect(await count("car_sales", { car_id: car })).toBe(1);
      expect(await count("ledger_entries", { car_id: car })).toBe(2);
      const sale = (results.find((x) => x.status === "fulfilled") as
        PromiseFulfilledResult<string>).value;
      await expectPayouts(car, sale, 220000, [
        [ravi, 110000],
        [company, 110000],
      ]);
    }
  });

  it("a contribution raised against a sale: the sale never misses it", async () => {
    await seedCapital(10_000_000);
    const ravi = await investor("Ravi", 5_000_000);

    for (let i = 0; i < 20; i++) {
      const car = await newCar(`C${i}`, 200000, [by(company, 100000), by(ravi, 100000)]);
      const contribution = String(
        (await db.collection("car_contributions").findOne({ car_id: car, party_id: ravi }))!._id
      );
      // An update of investor money does not lock company capital, so that lock cannot
      // stand in for the car and party locks.
      const results = await Promise.allSettled([
        sell(car, 220000, [
          [ravi, 10000],
          [company, 10000],
        ]),
        tx((t) => cars.updateContribution(t, { id: contribution, amount: r(105000) })),
      ]);

      const { index, message } = loser(results);
      const sold = index === 1;
      expect(message).toBe(
        sold
          ? "cannot modify contribution on a sold car"
          : "shares sum to ₹20000.00 but profit is ₹15000.00"
      );
      expect(await count("car_sales", { car_id: car })).toBe(sold ? 1 : 0);
      expect((await doc("car_contributions", contribution))!.amount).toBe(
        r(sold ? 100000 : 105000)
      );
    }
  });

  it("a loss against a withdrawal: total capital never goes below zero", async () => {
    await seedCapital(10_000_000);

    for (let i = 0; i < 20; i++) {
      const id = await investor(`W${i}`, 500000);
      const car = await newCar(`W${i}`, 300000, [by(company, 100000), by(id, 200000)]);
      // A withdrawal does not lock company capital: only the party lock can stop both.
      const results = await Promise.allSettled([
        sell(car, 50000, [
          [id, 250000],
          [company, 0],
        ]),
        tx((t) =>
          investors.withdraw(t, { party_id: id, amount: r(300000), date: "2025-02-01" })
        ),
      ]);

      const { index, message } = loser(results);
      expect(message).toContain(
        index === 0
          ? "total capital would go below zero (−₹50000.00)"
          : "withdrawal exceeds free balance (free: 250000.00)"
      );
      expect((await position(id)).total_capital).toBe(index === 0 ? 200000 : 250000);
    }
  });
});

describe("W17: a party is listed once", () => {
  const setup = async () => {
    await seedCapital();
    const meena = await investor("Meena", 100_000);
    const car = await newCar("MH-12", 400_000, [by(company, 300_000), by(meena, 100_000)]);
    const name = String((await doc("parties", company))!.name);
    return { meena, car, name };
  };

  it("rejects a repeated investor or company in preview and record", async () => {
    const { meena, car, name } = await setup();
    const before = await written();
    const cases: [Shares, string][] = [
      [
        [
          [meena, 75_000],
          [meena, 75_000],
        ],
        "Meena is listed more than once in the shares",
      ],
      [
        [
          [company, 75_000],
          [company, 75_000],
        ],
        `${name} is listed more than once in the shares`,
      ],
    ];

    for (const [list, message] of cases) {
      expect((await look(car, 250_000, list)).errors[0]).toBe(message);
      await expect(sell(car, 250_000, list)).rejects.toThrow(message);
    }
    expect(await written()).toEqual(before);
  });

  it("rejects it on a break-even sale too", async () => {
    const { meena, car } = await setup();
    const list: Shares = [
      [meena, 0],
      [meena, 0],
    ];
    const message = "Meena is listed more than once in the shares";

    expect((await look(car, 400_000, list)).errors).toEqual([message]);
    await expect(sell(car, 400_000, list)).rejects.toThrow(message);
  });
});

describe("ST9: no sale inside an approved statement", () => {
  const BLOCKED = "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date.";

  const draftTo = (party_id: string, period_to: string) =>
    tx((t) => statements.create(t, { party_id, period_from: "2026-01-01", period_to }));
  const approveIt = (id: string) => tx((t) => statements.approve(t, id));

  beforeEach(() => {
    time = Date.parse("2026-03-05T06:00:00Z");
  });

  it("ST9: refused up to 31 Jan for an investor with money in the car, 1 Feb is not", async () => {
    await seedCapital(10_000_000);
    const ravi = await investor("Ravi", 500000);
    const meena = await investor("Meena", 500000);
    const car = await newCar("KA-01", 200000, [by(company, 100000), by(meena, 95000), by(ravi, 5000)]);
    await approveIt(await draftTo(ravi, "2026-01-31"));
    const list: Shares = [
      [ravi, 0],
      [meena, 15000],
      [company, 10000],
    ];
    const before = await written();

    // Ravi takes no share, and a break-even sale returns money too.
    await expect(sell(car, 225000, list, { sold_on: "2026-01-31" })).rejects.toThrow(BLOCKED);
    await expect(sell(car, 200000, [], { sold_on: "2025-12-31" })).rejects.toThrow(BLOCKED);
    expect(await written()).toEqual(before);

    await sell(car, 225000, list, { sold_on: "2026-02-01" });
    expect(await count("car_sales", { car_id: car })).toBe(1);
  });

  it("ST9: a car without Ravi's money can still be sold in January", async () => {
    await seedCapital(10_000_000);
    const ravi = await investor("Ravi", 500000);
    const car = await newCar("KA-02", 200000, [by(company, 200000)]);
    await approveIt(await draftTo(ravi, "2026-01-31"));

    await sell(car, 220000, [], { sold_on: "2026-01-31" });

    expect(await count("car_sales", { car_id: car })).toBe(1);
  });

  it("ST9: an approval racing a sale lets nothing slip through", async () => {
    await seedCapital(10_000_000);
    const ravi = await investor("Ravi", 5_000_000);
    for (let run = 0; run < 10; run++) {
      const car = await newCar(`A${run}`, 200000, [by(company, 100000), by(ravi, 100000)]);
      // A later end each run, so the date is after every statement approved before it.
      const day = `2026-01-${10 + run}`;
      const id = await draftTo(ravi, day);

      const [approval, sale] = await Promise.allSettled([
        approveIt(id),
        sell(
          car,
          220000,
          [
            [ravi, 10000],
            [company, 10000],
          ],
          { sold_on: day }
        ),
      ]);

      expect(approval.status).toBe("fulfilled");
      if (sale.status === "rejected") {
        expect(sale.reason.message).toContain("is approved. Pick a later date.");
      }
      // A sale that was saved is in the frozen profit.
      const statement = (await doc("statements", id)) as unknown as {
        snapshot: { cars: { car_id: string; state: string }[] };
      };
      expect(statement.snapshot.cars.find((line) => line.car_id === car)!.state).toBe(
        sale.status === "fulfilled" ? "sold" : "in_stock"
      );
    }
  });
});
