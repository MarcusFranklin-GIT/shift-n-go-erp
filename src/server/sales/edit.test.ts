/**
 * Sale edit: changed parties, default entry date, edit and the preview of a sold car. Worked
 * examples W9, W11-W15, W17, C4, B5, "edit equals fresh sale", the break-even quirk, and an
 * edit racing an approval and a withdrawal. Ported from supabase/tests/00017, 00016 and the
 * edit parts of 00011, 00012, 00014 and 00015.
 *
 * pgTAP checks dropped, and what replaces them:
 * - non-owner and anon on edit_car_sale and edit_sale_entry_date (00008, 00017):
 *   auth/action.test.ts; the sale actions and drawer are step 14.
 * - "old 7-argument edit_car_sale is dropped", "one edit_car_sale signature" (00016, 00017)
 *   and grants: no SQL functions.
 * - "lock: edit_car_sale locks the car first" (00014, reads prosrc): the parallel cases here.
 * - "set constraints all immediate": the capital rows are written before commit.
 * - today_ist(timestamp) (00017): the IST boundary is checked through edit and entryDate.
 * - clean slate, auth.users, app_owner, company party and capital seed rows: test/db.ts.
 * - W16 approve-ended-period (00017): statements/service.test.ts (step 12).
 * - 00011's 5,55,000 / 5,45,000 totals depend on its other cars: W9 and C4 here assert the
 *   same edit on KA-01 alone.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import * as investors from "../investors/service";
import * as statements from "../statements/service";
import { testDb } from "../test/db";
import {
  changedParties,
  edit,
  entryDate,
  preview,
  record,
  type EditInput,
  type ShareInput,
} from "./service";

const { db, client } = testDb();

/** Rupees -> paise. */
const r = (rupees: number) => Math.round(rupees * 100);

const TODAY = "2025-06-01";

const realNow = clock.now;
let time = 0;
let company = "";

const at = (instant: string) => {
  time = Date.parse(instant);
};

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  at(`${TODAY}T06:00:00Z`);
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

const input = (car_id: string, price: number, list: Shares) => ({
  car_id,
  sale_price: r(price),
  shares: shares(list),
});

const look = (car_id: string, price: number, list: Shares = []) =>
  preview({ db }, input(car_id, price, list));

const changed = (car_id: string, price: number, list: Shares = []) =>
  changedParties({ db }, input(car_id, price, list));

const prefill = (car_id: string, price: number, sold_on: string, list: Shares = []) =>
  entryDate({ db }, { ...input(car_id, price, list), sold_on });

const sell = (car_id: string, price: number, list: Shares = [], sold_on = "2025-01-20") =>
  tx((t) => record(t, { ...input(car_id, price, list), sold_on, buyer: "Kumar" }));

const change = (
  car_id: string,
  price: number,
  list: Shares = [],
  extra: Partial<EditInput> = {}
) =>
  tx((t) =>
    edit(t, { ...input(car_id, price, list), sold_on: "2025-01-20", buyer: "Kumar", ...extra })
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

const saleOf = async (car_id: string) =>
  (await db.collection("car_sales").findOne({ car_id }))!;

/** Everything a sale writes, to show that a blocked edit wrote nothing. */
const written = async () => ({
  sales: await db.collection("car_sales").find({}, { projection: { lock_v: 0 } }).toArray(),
  shares: await count("car_sale_shares"),
  ledger: await count("ledger_entries"),
  capital: await count("capital_entries"),
  audit: await count("audit_log"),
});

/** A reader of the ledger and capital rows added after this call. */
async function mark() {
  const ids = async (collection: string) =>
    new Set((await db.collection(collection).find().toArray()).map((row) => String(row._id)));
  const ledger = await ids("ledger_entries");
  const logged = await ids("capital_entries");
  return {
    /** [party, type, rupees, date], sorted. */
    ledger: async () =>
      (await db.collection("ledger_entries").find().toArray())
        .filter((row) => !ledger.has(String(row._id)))
        .map((row) => [row.party_id, row.type, row.amount / 100, row.date])
        .sort(),
    /** [category, rupees, date], in log order. */
    capital: async () =>
      (await db.collection("capital_entries").find().sort({ seq: 1 }).toArray())
        .filter((row) => !logged.has(String(row._id)))
        .map((row) => [row.category, row.amount / 100, row.entry_date]),
  };
}

/** The share rows of the sale's current version: [party, rupees], sorted. */
async function currentShares(car_id: string) {
  const sale = await saleOf(car_id);
  return (
    await db
      .collection("car_sale_shares")
      .find({ sale_id: sale._id as unknown as string, version: sale.version })
      .toArray()
  )
    .map((row) => [row.party_id, row.amount / 100])
    .sort();
}

/** Money in the car plus ledger shares, per party, paise. */
async function payouts(car_id: string) {
  const paid = new Map<string, number>();
  for (const [collection, field] of [
    ["car_contributions", "party_id"],
    ["car_expenses", "paid_by_party_id"],
    ["ledger_entries", "party_id"],
  ]) {
    for (const row of await db
      .collection(collection)
      .find({ car_id, deleted_at: null })
      .toArray()) {
      paid.set(row[field], (paid.get(row[field]) ?? 0) + row.amount);
    }
  }
  return paid;
}

/** Every payout, their sum = sale price, and the capital log holds the company's. */
async function expectPayouts(car_id: string, price: number, expected: Shares) {
  const paid = await payouts(car_id);
  expect(Object.fromEntries(paid)).toEqual(
    Object.fromEntries(expected.map(([party, rupees]) => [party, r(rupees)]))
  );
  expect([...paid.values()].reduce((sum, amount) => sum + amount, 0)).toBe(r(price));
  const logged = await db
    .collection("capital_entries")
    .find({ source_table: "car_sales", source_id: (await saleOf(car_id))._id })
    .toArray();
  expect(logged.reduce((sum, row) => sum + row.amount, 0)).toBe(paid.get(company) ?? 0);
}

/** KA-01 of W2: cost 4,20,000, Ravi 2,05,000 and the company 2,15,000 of it. */
async function ka01(split: { cash?: number; bank?: number }[] = [{}, {}, {}], name = "Ravi") {
  const [deposit, funding, repairs] = split;
  await seedCapital(1_000_000, deposit);
  const ravi = await investor(name, 500000);
  const car = await newCar(`KA-01 ${name}`, 400000, [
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

/** Ravi's and the company's shares, rupees. */
const split = (ravi: string, mine: number, ours: number): Shares => [
  [ravi, mine],
  [company, ours],
];

/** KA-01 sold on 20 January for 5,00,000, 40,000 each. */
async function sold(funding?: { cash?: number; bank?: number }[], sold_on = "2025-01-20") {
  const world = await ka01(funding);
  await sell(world.car, 500000, split(world.ravi, 40000, 40000), sold_on);
  return world;
}

/** MH-12 of W6, sold 2,50,000: Meena 1,00,000 and the company 50,000 of the loss. */
async function mh12() {
  await seedCapital();
  const meena = await investor("Meena", 100000);
  const car = await newCar("MH-12", 400000, [by(company, 300000), by(meena, 100000)]);
  await sell(car, 250000, [
    [meena, 100000],
    [company, 50000],
  ]);
  return { meena, car };
}

const draft = (party_id: string, period_from: string, period_to: string) =>
  tx((t) => statements.create(t, { party_id, period_from, period_to }));

const approve = (id: string) => tx((t) => statements.approve(t, id));

/** W9: January approved, and it is now 10 February. */
async function januaryApproved() {
  const world = await sold();
  at("2025-02-10T06:00:00Z");
  const jan = await draft(world.ravi, "2025-01-01", "2025-01-31");
  await approve(jan);
  return { ...world, jan };
}

// --- preview of a sold car ----------------------------------------------------

describe("preview of a sold car", () => {
  it("W11: does not count the sale being edited: Ravi 5,30,000, not 5,70,000", async () => {
    const { ravi, car } = await sold();

    const seen = await look(car, 500000, split(ravi, 30000, 50000));

    expect(seen).toMatchObject({
      cost: 420000,
      result: 80000,
      company_return: 265000,
      errors: [],
      warnings: [],
    });
    expect(seen.parties[0]).toMatchObject({
      share: 30000,
      new_total_capital: 530000,
      new_free_balance: 530000,
    });
  });
});

// --- changed parties ----------------------------------------------------------

describe("changedParties", () => {
  it("is empty for the same shares, and both parties for a new split", async () => {
    const { ravi, car } = await sold();

    expect(await changed(car, 500000, split(ravi, 40000, 40000))).toEqual([]);
    expect(await changed(car, 500000, split(ravi, 30000, 50000))).toEqual(
      [ravi, company].sort()
    );
  });

  it("leaves out a party whose share stays, and counts one left out as 0", async () => {
    const { ravi, car } = await sold();

    expect(await changed(car, 510000, split(ravi, 40000, 50000))).toEqual([company]);
    expect(await changed(car, 500000, [[company, 80000]])).toEqual([ravi, company].sort());
    expect(await changed(car, 420000)).toEqual([ravi, company].sort());
  });

  it("compares signed amounts: the same numbers as a loss are a change", async () => {
    const { ravi, car } = await sold();

    expect(await changed(car, 340000, split(ravi, 40000, 40000))).toEqual(
      [ravi, company].sort()
    );
  });

  it("gives a company-only car its result with no shares typed", async () => {
    await seedCapital();
    const car = await newCar("KA-04", 100000, [by(company, 100000)]);
    await sell(car, 120000);

    expect(await changed(car, 120000)).toEqual([]);
    expect(await changed(car, 130000)).toEqual([company]);
  });
});

// --- entry date ---------------------------------------------------------------

describe("entryDate", () => {
  it("W13: with no approved statement it is the sale date in the form", async () => {
    const { ravi, car } = await sold();

    expect(await prefill(car, 500000, "2025-01-20", split(ravi, 30000, 50000))).toBe(
      "2025-01-20"
    );
    expect(await prefill(car, 500000, "2025-01-22", split(ravi, 30000, 50000))).toBe(
      "2025-01-22"
    );
  });

  it("W9: today when an affected investor's statement covers the sale date", async () => {
    const { ravi, car } = await januaryApproved();
    const next = split(ravi, 30000, 50000);

    expect(await prefill(car, 500000, "2025-01-20", next)).toBe("2025-02-10");
    // A changed sale date is where the whole sale goes (ST11).
    expect(await prefill(car, 500000, "2025-01-31", next)).toBe("2025-01-31");
    expect(await prefill(car, 500000, "2025-02-01", next)).toBe("2025-02-01");
    // Nobody with a statement is affected.
    expect(await prefill(car, 500000, "2025-01-20", split(ravi, 40000, 40000))).toBe(
      "2025-01-20"
    );
  });

  it("W15: a future sale date prefills today in India", async () => {
    const { ravi, car } = await sold();
    at("2025-02-28T19:00:00Z");

    expect(await prefill(car, 500000, "2025-03-02", split(ravi, 30000, 50000))).toBe(
      "2025-03-01"
    );
    expect(await prefill(car, 500000, "2025-03-01", split(ravi, 30000, 50000))).toBe(
      "2025-03-01"
    );
  });
});

// --- edit ---------------------------------------------------------------------

describe("edit", () => {
  it("W9: rows dated today; January stays 5,40,000 and the next closes 5,30,000", async () => {
    const { ravi, car, jan } = await januaryApproved();
    const added = await mark();

    await change(car, 500000, split(ravi, 30000, 50000));

    expect(await added.ledger()).toEqual(
      [
        [ravi, "profit_share", -40000, "2025-02-10"],
        [ravi, "profit_share", 30000, "2025-02-10"],
        [company, "profit_share", -40000, "2025-02-10"],
        [company, "profit_share", 50000, "2025-02-10"],
      ].sort()
    );
    expect(await added.capital()).toEqual([
      ["reversal", -255000, "2025-02-10"],
      ["car_sale_return", 265000, "2025-02-10"],
    ]);
    await expectPayouts(car, 500000, split(ravi, 235000, 265000));
    expect(await currentShares(car)).toEqual(
      [
        [ravi, 30000],
        [company, 50000],
      ].sort()
    );
    expect(await saleOf(car)).toMatchObject({ version: 2, entry_date: "2025-02-10" });
    expect((await position(ravi)).total_capital).toBe(530000);

    expect(await doc("statements", jan)).toMatchObject({
      closing_total_capital: r(540000),
    });
    expect(await count("statement_lines", { statement_id: jan })).toBe(2);
    const feb = await draft(ravi, "2025-02-01", "2025-02-10");
    at("2025-02-11T06:00:00Z");
    expect(await approve(feb)).toMatchObject({
      opening_total_capital: 540000,
      closing_total_capital: 530000,
    });
    expect(
      (await db.collection("statement_lines").find({ statement_id: feb }).toArray())
        .map((row) => row.amount)
        .sort((a, b) => a - b)
    ).toEqual([r(-40000), r(30000)]);
  });

  it("W13: dated the sale date by default, then the date the owner chose", async () => {
    const { ravi, car } = await sold();
    const first = await mark();

    await change(car, 500000, split(ravi, 30000, 50000));

    expect((await first.ledger()).map((row) => row[3])).toEqual(Array(4).fill("2025-01-20"));
    expect(await first.capital()).toEqual([
      ["reversal", -255000, "2025-01-20"],
      ["car_sale_return", 265000, "2025-01-20"],
    ]);
    await expectPayouts(car, 500000, split(ravi, 235000, 265000));
    const second = await mark();

    await change(car, 500000, split(ravi, 40000, 40000), { entry_date: "2025-01-25" });

    // W12: only the current net is reversed, 4 rows.
    expect(await second.ledger()).toEqual(
      [
        [ravi, "profit_share", -30000, "2025-01-25"],
        [ravi, "profit_share", 40000, "2025-01-25"],
        [company, "profit_share", -50000, "2025-01-25"],
        [company, "profit_share", 40000, "2025-01-25"],
      ].sort()
    );
    expect(await second.capital()).toEqual([
      ["reversal", -265000, "2025-01-25"],
      ["car_sale_return", 255000, "2025-01-25"],
    ]);
    await expectPayouts(car, 500000, split(ravi, 245000, 255000));
    expect(await saleOf(car)).toMatchObject({ version: 3, entry_date: "2025-01-25" });
  });

  it("W12: the same shares with a new buyer post nothing; version + 1", async () => {
    const { ravi, car } = await januaryApproved();
    const added = await mark();

    // Inside Ravi's approved period, but he is not affected.
    await change(car, 500000, split(ravi, 40000, 40000), {
      buyer: "Suresh",
      entry_date: "2025-01-25",
    });

    expect(await added.ledger()).toEqual([]);
    expect(await added.capital()).toEqual([]);
    expect(await saleOf(car)).toMatchObject({
      buyer: "Suresh",
      sold_on: "2025-01-20",
      version: 2,
      entry_date: "2025-01-25",
    });
    expect(await currentShares(car)).toEqual(
      [
        [ravi, 40000],
        [company, 40000],
      ].sort()
    );
    await expectPayouts(car, 500000, split(ravi, 245000, 255000));
  });

  it.each([
    [
      "2025-01-25",
      "Entry date 25 Jan 2025 is inside Ravi's approved statement (01 Jan 2025 to " +
        "31 Jan 2025). Pick another date.",
    ],
    [
      "2025-01-31",
      "Entry date 31 Jan 2025 is inside Ravi's approved statement (01 Jan 2025 to " +
        "31 Jan 2025). Pick another date.",
    ],
    [
      "2024-12-31",
      "Entry date 31 Dec 2024 is before Ravi's approved statement (01 Jan 2025 to " +
        "31 Jan 2025). Pick a later date.",
    ],
  ])("W14: entry date %s is blocked", async (entry_date, message) => {
    const { ravi, car } = await januaryApproved();
    const before = await written();

    await expect(
      change(car, 500000, split(ravi, 30000, 50000), { entry_date })
    ).rejects.toThrow(message);
    expect(await written()).toEqual(before);
  });

  it("W14: Meena's approved March does not block moving 10,000 from Ravi", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    const meena = await investor("Meena", 100000);
    const car = await newCar("TN-09", 600000, [
      by(company, 200000),
      by(ravi, 300000),
      by(meena, 100000),
    ]);
    const list = (a: number, b: number, c: number): Shares => [
      [ravi, a],
      [meena, b],
      [company, c],
    ];
    await sell(car, 690000, list(30000, 15000, 45000), "2025-03-10");
    await approve(await draft(meena, "2025-03-01", "2025-03-31"));
    const next = list(20000, 15000, 55000);

    expect(await prefill(car, 690000, "2025-03-10", next)).toBe("2025-03-10");
    const added = await mark();
    await change(car, 690000, next, { sold_on: "2025-03-10" });

    expect(await added.ledger()).toEqual(
      [
        [ravi, "profit_share", -30000, "2025-03-10"],
        [ravi, "profit_share", 20000, "2025-03-10"],
        [company, "profit_share", -45000, "2025-03-10"],
        [company, "profit_share", 55000, "2025-03-10"],
      ].sort()
    );
    await expectPayouts(car, 690000, [
      [ravi, 320000],
      [meena, 115000],
      [company, 255000],
    ]);
  });

  it("W15: a future sale date or entry date is blocked, today is allowed", async () => {
    const { ravi, car } = await sold();
    const next = split(ravi, 30000, 50000);
    const before = await written();

    await expect(change(car, 500000, next, { sold_on: "2025-06-02" })).rejects.toThrow(
      "Sale date cannot be in the future."
    );
    await expect(change(car, 500000, next, { entry_date: "2025-06-02" })).rejects.toThrow(
      "Entry date cannot be in the future."
    );
    expect(await written()).toEqual(before);

    await change(car, 500000, next, { sold_on: TODAY, entry_date: TODAY });
    await expectPayouts(car, 500000, split(ravi, 235000, 265000));
  });

  it("W15: today is the date in India", async () => {
    const { ravi, car } = await sold();
    at("2025-02-28T19:00:00Z");
    const next = split(ravi, 30000, 50000);

    await expect(change(car, 500000, next, { entry_date: "2025-03-02" })).rejects.toThrow(
      "Entry date cannot be in the future."
    );
    await change(car, 500000, next, { sold_on: "2025-03-01", entry_date: "2025-03-01" });
    await expectPayouts(car, 500000, split(ravi, 235000, 265000));
  });

  it("W11: Meena 90,000 / company 60,000 after W6 is allowed", async () => {
    const { meena, car } = await mh12();
    const next: Shares = [
      [meena, 90000],
      [company, 60000],
    ];

    expect((await look(car, 250000, next)).parties[0].new_total_capital).toBe(10000);
    await change(car, 250000, next);

    await expectPayouts(car, 250000, [
      [meena, 10000],
      [company, 240000],
    ]);
    expect((await position(meena)).total_capital).toBe(10000);
  });

  it("W11: a bigger loss share is checked without the old one", async () => {
    await seedCapital();
    const meena = await investor("Meena", 100000);
    const car = await newCar("W11A", 400000, [by(company, 300000), by(meena, 100000)]);
    const list = (mine: number, ours: number): Shares => [
      [meena, mine],
      [company, ours],
    ];
    await sell(car, 280000, list(60000, 60000));

    const seen = await look(car, 280000, list(80000, 40000));
    expect(seen).toMatchObject({ errors: [], warnings: [], company_return: 260000 });
    expect(seen.parties[0]).toMatchObject({
      new_total_capital: 20000,
      new_free_balance: 20000,
    });
    await change(car, 280000, list(80000, 40000));

    await expectPayouts(car, 280000, [
      [meena, 20000],
      [company, 260000],
    ]);
    expect((await position(meena)).total_capital).toBe(20000);
  });

  it("W11: break-even after the profit was withdrawn is blocked", async () => {
    await seedCapital();
    const arun = await investor("Arun", 100000);
    const car = await newCar("W11B", 200000, [by(company, 100000), by(arun, 100000)]);
    await sell(car, 240000, [
      [arun, 40000],
      [company, 0],
    ]);
    await tx((t) =>
      investors.withdraw(t, { party_id: arun, amount: r(140000), date: "2025-03-01" })
    );
    const message =
      "Arun's total capital would go below zero (−₹40000.00). Arun has already withdrawn " +
      "money this change would take back.";
    const before = await written();

    expect((await look(car, 200000)).errors).toEqual([message]);
    await expect(change(car, 200000)).rejects.toThrow(message);
    expect(await written()).toEqual(before);
  });

  it("a break-even edit keeps zero share rows for the next edit", async () => {
    const { meena, car } = await mh12();

    await change(car, 400000);

    expect(await currentShares(car)).toEqual(
      [
        [meena, 0],
        [company, 0],
      ].sort()
    );
    await expectPayouts(car, 400000, [
      [meena, 100000],
      [company, 300000],
    ]);

    await change(car, 250000, [
      [meena, 90000],
      [company, 60000],
    ]);
    await expectPayouts(car, 250000, [
      [meena, 10000],
      [company, 240000],
    ]);
    expect(await saleOf(car)).toMatchObject({ version: 3 });
  });

  it("a company-only car needs no typed shares", async () => {
    await seedCapital();
    const car = await newCar("KA-04", 100000, [by(company, 100000)]);
    await sell(car, 120000);

    await change(car, 130000);

    await expectPayouts(car, 130000, [[company, 130000]]);
    expect(await currentShares(car)).toEqual([[company, 30000]]);
  });

  it("needs a sale, a positive price and shares that add up", async () => {
    const { ravi, car } = await sold();
    const unsold = await newCar("KA-09", 100000, [by(company, 100000)]);
    const before = await written();

    await expect(change(unsold, 120000)).rejects.toThrow("query returned no rows");
    await expect(change(car, 0)).rejects.toThrow("sale_price must be positive");
    await expect(change(car, 500000, split(ravi, 30000, 49999.99))).rejects.toThrow(
      "shares sum to ₹79999.99 but profit is ₹80000.00"
    );
    expect(await written()).toEqual(before);
  });

  it("is blocked when it would take company capital below zero", async () => {
    await seedCapital(100000);
    const car = await newCar("KA-04", 100000, [by(company, 100000)]);
    await sell(car, 120000);
    await tx((t) =>
      capital.withdrawal(t, {
        amount: r(120000),
        date: "2025-03-01",
        reason: "other",
        note: "spent",
      })
    );
    const before = await written();

    await expect(change(car, 100000)).rejects.toThrow(
      "Not enough company capital: available ₹0, this needs ₹20,000."
    );
    expect(await written()).toEqual(before);
  });

  it("equals a fresh sale with the new split, a profit turned into a loss too", async () => {
    const first = await ka01(undefined, "Edited");
    const second = await ka01(undefined, "Fresh");
    await sell(first.car, 500000, split(first.ravi, 40000, 40000));
    const start = (await accounts()).total;

    await change(first.car, 390000, split(first.ravi, 15000, 15000));
    const afterEdit = (await accounts()).total - start;
    const before = (await accounts()).total;
    await sell(second.car, 390000, split(second.ravi, 15000, 15000));

    await expectPayouts(first.car, 390000, split(first.ravi, 190000, 200000));
    await expectPayouts(second.car, 390000, split(second.ravi, 190000, 200000));
    const { total_capital, in_cars, free_balance } = await position(second.ravi);
    expect(await position(first.ravi)).toMatchObject({
      total_capital,
      in_cars,
      free_balance,
    });
    expect(total_capital).toBe(485000);
    // Sold at 5,00,000 the company had 2,55,000 back; now 2,00,000, like the fresh sale.
    expect(afterEdit).toBe(-55000);
    expect((await accounts()).total - before).toBe(200000);
    expect(await currentShares(first.car)).toEqual(
      [
        [first.ravi, 15000],
        [company, 15000],
      ].sort()
    );
  });
});

// --- company capital ----------------------------------------------------------

describe("company capital", () => {
  it("C4: reversal -2,55,000 then +2,65,000; capital 10,50,000", async () => {
    const { ravi, car } = await sold(undefined, "2025-02-01");
    const [c3] = await capital.log({ db }, { limit: 1 });

    await change(car, 500000, split(ravi, 30000, 50000), { sold_on: "2025-02-01" });

    await expectPayouts(car, 500000, split(ravi, 235000, 265000));
    expect((await accounts()).total).toBe(1050000);
    const [added, reversal, original] = await capital.log({ db }, { limit: 3 });
    expect(reversal).toMatchObject({
      category: "reversal",
      amount: -255000,
      balance_after: 785000,
      entry_date: "2025-02-01",
      corrects_entry_id: c3.id,
    });
    expect(added).toMatchObject({
      category: "car_sale_return",
      amount: 265000,
      balance_after: 1050000,
      entry_date: "2025-02-01",
      corrects_entry_id: c3.id,
      link_path: `/cars/${car}`,
      source_label: "KA-01 Ravi sold to Kumar (sale v2)",
    });
    expect(original).toMatchObject({ id: c3.id, is_reversed: true });
  });

  const b5 = [
    { cash: 400000, bank: 600000 },
    { cash: 50000, bank: 150000 },
    { cash: 15000, bank: 0 },
  ];

  async function b5World() {
    const world = await ka01(b5);
    await tx((t) =>
      record(t, {
        ...input(world.car, 500000, split(world.ravi, 40000, 40000)),
        sold_on: "2025-02-01",
        buyer: "Kumar",
        cash: r(55000),
        bank: r(200000),
      })
    );
    return world;
  }

  const same = { sold_on: "2025-02-01" };

  it("B5: a split-only edit to all cash gives 5,90,000 / 4,50,000", async () => {
    const { ravi, car } = await b5World();
    const added = await mark();

    await change(car, 500000, split(ravi, 40000, 40000), {
      ...same,
      cash: r(255000),
      bank: 0,
    });

    expect(await added.ledger()).toEqual([]);
    expect(await accounts()).toEqual({ cash: 590000, bank: 450000, total: 1040000 });
    const [row, reversal] = await capital.log({ db }, { limit: 2 });
    expect(reversal).toMatchObject({
      category: "reversal",
      amount: -255000,
      cash_amount: -55000,
      bank_amount: -200000,
    });
    expect(row).toMatchObject({
      category: "car_sale_return",
      amount: 255000,
      cash_amount: 255000,
      bank_amount: 0,
    });
    expect(await saleOf(car)).toMatchObject({ return_cash: r(255000), return_bank: 0 });
    await expectPayouts(car, 500000, split(ravi, 245000, 255000));
  });

  it("B5: a split that does not add up is blocked", async () => {
    const { ravi, car } = await b5World();
    const before = await written();

    await expect(
      change(car, 500000, split(ravi, 40000, 40000), {
        ...same,
        cash: r(200000),
        bank: r(50000),
      })
    ).rejects.toThrow("Cash ₹2,00,000 + bank ₹50,000 must equal ₹2,55,000.");
    expect(await written()).toEqual(before);
  });

  it("with no split: kept while the return is the same, else it must be typed", async () => {
    const { ravi, car } = await b5World();

    await change(car, 500000, split(ravi, 40000, 40000), { ...same, buyer: "Suresh" });
    expect(await saleOf(car)).toMatchObject({
      return_cash: r(55000),
      return_bank: r(200000),
    });
    await expectPayouts(car, 500000, split(ravi, 245000, 255000));

    const before = await written();
    await expect(change(car, 500000, split(ravi, 30000, 50000), same)).rejects.toThrow(
      "Sale return changed: edit the sale and set cash and bank again."
    );
    expect(await written()).toEqual(before);
  });
});

describe("a stored sale with no cash and bank split", () => {
  it("is edited when the company gets nothing back", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    const car = await newCar("KA-09", 400000, [by(ravi, 400000)]);
    await sell(car, 500000, [[ravi, 100000]]);
    await db
      .collection("car_sales")
      .updateOne({ car_id: car }, { $set: { return_cash: null, return_bank: null } });

    await change(car, 500000, [[ravi, 100000]], { buyer: "Suresh" });

    expect(await saleOf(car)).toMatchObject({
      buyer: "Suresh",
      version: 2,
      return_cash: 0,
      return_bank: 0,
    });
  });
});

// --- repeated party -----------------------------------------------------------

describe("W17: a party is listed once", () => {
  it("is rejected in the preview and the edit of a sold car, break-even too", async () => {
    const { meena, car } = await mh12();
    const name = String((await doc("parties", company))!.name);
    const cases: [number, Shares, string][] = [
      [
        250000,
        [
          [meena, 75000],
          [meena, 75000],
        ],
        "Meena",
      ],
      [
        250000,
        [
          [company, 75000],
          [company, 75000],
        ],
        name,
      ],
      [
        400000,
        [
          [meena, 0],
          [meena, 0],
        ],
        "Meena",
      ],
    ];
    const before = await written();

    for (const [price, list, who] of cases) {
      const message = `${who} is listed more than once in the shares`;
      expect((await look(car, price, list)).errors[0]).toBe(message);
      await expect(change(car, price, list)).rejects.toThrow(message);
    }
    expect(await written()).toEqual(before);
  });
});

// --- parallel -----------------------------------------------------------------

describe("parallel", () => {
  const RUNS = 20;

  /** A sale of 20 January and a January draft for its own investor. */
  async function races() {
    await seedCapital(10_000_000);
    at("2025-02-10T06:00:00Z");
    const made = [];
    for (let i = 0; i < RUNS; i++) {
      const id = await investor(`R${i}`, 500000);
      const car = await newCar(`R${i}`, 400000, [by(company, 200000), by(id, 200000)]);
      await sell(car, 480000, split(id, 40000, 40000));
      made.push({ id, car, jan: await draft(id, "2025-01-01", "2025-01-31") });
    }
    return made;
  }

  /** The approved January holds exactly the ledger rows dated up to 31 January. */
  async function januaryTotals(id: string, jan: string) {
    const rows = await db
      .collection("ledger_entries")
      .find({ party_id: id, date: { $lte: "2025-01-31" } })
      .toArray();
    const closing = (await doc("statements", jan))!.closing_total_capital;
    expect(closing).toBe(rows.reduce((sum, row) => sum + row.amount, 0));
    return closing;
  }

  // An approval does not lock company capital: only the party lock can order these two.
  it("approve against an edit with an entry date inside the period", async () => {
    for (const { id, car, jan } of await races()) {
      const [approved, changedSale] = await Promise.allSettled([
        approve(jan),
        change(car, 480000, split(id, 30000, 50000), { entry_date: "2025-01-25" }),
      ]);

      expect(approved.status).toBe("fulfilled");
      const saved = changedSale.status === "fulfilled";
      if (!saved) {
        expect((changedSale as PromiseRejectedResult).reason.message).toContain(
          "Entry date 25 Jan 2025 is inside"
        );
      }
      expect(await januaryTotals(id, jan)).toBe(r(saved ? 530000 : 540000));
      await expectPayouts(car, 480000, split(id, saved ? 230000 : 240000, saved ? 250000 : 240000));
    }
  });

  it("approve against an edit with the default entry date", async () => {
    for (const { id, car, jan } of await races()) {
      await Promise.all([approve(jan), change(car, 480000, split(id, 30000, 50000))]);

      // Edit first: dated 20 January and frozen. Approval first: dated today.
      const entry = (await saleOf(car)).entry_date;
      expect(["2025-01-20", "2025-02-10"]).toContain(entry);
      expect(await januaryTotals(id, jan)).toBe(
        r(entry === "2025-01-20" ? 530000 : 540000)
      );
      await expectPayouts(car, 480000, split(id, 230000, 250000));
    }
  });

  // A withdrawal does not lock company capital either.
  it("a bigger loss share against a withdrawal: capital never goes below zero", async () => {
    await seedCapital(10_000_000);

    for (let i = 0; i < RUNS; i++) {
      const id = await investor(`W${i}`, 500000);
      const car = await newCar(`W${i}`, 300000, [by(company, 100000), by(id, 200000)]);
      await sell(car, 300000);

      const results = await Promise.allSettled([
        change(car, 50000, split(id, 250000, 0)),
        tx((t) =>
          investors.withdraw(t, { party_id: id, amount: r(300000), date: "2025-02-01" })
        ),
      ]);

      expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      const index = results.findIndex((x) => x.status === "rejected");
      expect((results[index] as PromiseRejectedResult).reason.message).toContain(
        index === 0
          ? "total capital would go below zero (−₹50000.00)"
          : "withdrawal exceeds free balance (free: 250000.00)"
      );
      expect((await position(id)).total_capital).toBe(index === 0 ? 200000 : 250000);
    }
  });
});
