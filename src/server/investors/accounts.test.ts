/**
 * Investor accounts, Cash and Bank: worked examples IC1-IC12, all through the services
 * (IC12's old rows are written raw). IC1-IC8 run on from one another, so each calls the one
 * before. C = cash, B = bank, F = free; `balances` asserts all three after every step.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import { insert } from "../db/write";
import { toDbPaise } from "../money";
import * as sales from "../sales/service";
import * as statements from "../statements/service";
import { testDb } from "../test/db";
import * as investors from "./service";

const { db, client } = testDb();

/** Rupees -> paise. */
const r = (rupees: number) => Math.round(rupees * 100);
/** Rupees -> the stored int64. */
const m = (rupees: number) => toDbPaise(r(rupees));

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

// --- writers ------------------------------------------------------------------

/** Cash and bank typed in rupees; absent = nothing typed. */
type Typed = [cash: number, bank: number] | undefined;

const typed = (split: Typed) => split && { cash: r(split[0]), bank: r(split[1]) };

const seedCapital = () =>
  tx((t) =>
    capital.deposit(t, { amount: r(1_000_000), date: "2025-01-01", source: "owner_funds" })
  );

const open = (name: string, rupees = 0, split?: Typed) =>
  tx((t) =>
    investors.create(t, { name, initial: r(rupees), date: "2025-01-01", ...typed(split) })
  );

const put = (party_id: string, rupees: number, split?: Typed, date = "2025-01-02") =>
  tx((t) => investors.deposit(t, { party_id, amount: r(rupees), date, ...typed(split) }));

const take = (party_id: string, rupees: number, split?: Typed, date = "2025-03-05") =>
  tx((t) => investors.withdraw(t, { party_id, amount: r(rupees), date, ...typed(split) }));

const move = (
  party_id: string,
  rupees: number,
  from: "cash" | "bank",
  note?: string,
  date = "2025-03-01"
) => tx((t) => investors.transfer(t, { party_id, amount: r(rupees), date, from, note }));

const by = (party_id: string, rupees: number, split?: Typed) => ({
  party_id,
  amount: r(rupees),
  ...typed(split),
});

const newCar = (reg_no: string, price: number, funding: cars.FundingInput[]) =>
  tx((t) =>
    cars.create(t, { reg_no, purchase_price: r(price), purchased_on: "2025-01-15" }, funding)
  );

const fund = (car_id: string, party_id: string, rupees: number, split?: Typed) =>
  tx((t) =>
    cars.addContribution(t, {
      car_id,
      party_id,
      amount: r(rupees),
      date: "2025-01-16",
      ...typed(split),
    })
  );

const spend = (car_id: string, paid_by_party_id: string, category: string, rupees: number) =>
  tx((t) =>
    cars.addExpense(t, {
      car_id,
      paid_by_party_id,
      category,
      amount: r(rupees),
      date: "2025-01-18",
    })
  );

const setExpense = (id: string, rupees: number, split?: Typed) =>
  tx((t) => cars.updateExpense(t, { id, amount: r(rupees), ...typed(split) }));

/** [party, share in rupees]. */
type Shares = [string, number][];
/** [party, cash, bank] of what an investor gets back or pays, unsigned. */
type Returns = [string, number, number][];

const saleInput = (
  car_id: string,
  price: number,
  shares: Shares,
  returns?: Returns,
  buyer = "Kumar"
) => ({
  car_id,
  sale_price: r(price),
  sold_on: "2025-02-01",
  buyer,
  shares: shares.map(([party_id, rupees]) => ({ party_id, amount: r(rupees) })),
  ...(returns && {
    returns: returns.map(([party_id, cash, bank]) => ({
      party_id,
      cash: r(cash),
      bank: r(bank),
    })),
  }),
});

const sell = (...args: Parameters<typeof saleInput>) =>
  tx((t) => sales.record(t, saleInput(...args)));

const resell = (...args: Parameters<typeof saleInput>) =>
  tx((t) => sales.edit(t, saleInput(...args)));

// --- readers ------------------------------------------------------------------

/** C and B of one investor, the same everywhere they are shown, and C + B = F. */
async function balances(party_id: string, cash: number, bank: number) {
  const free = cash + bank;
  expect(await investors.accounts({ db }, party_id)).toEqual({
    free: r(free),
    cash: r(cash),
    bank: r(bank),
  });
  const position = await investors.position({ db }, party_id);
  expect(position).toMatchObject({ cash, bank, free_balance: free });
  const all = await investors.positions({ db });
  expect(all.find((row) => row.party_id === party_id)).toEqual(position);
}

/** Everything a blocked write must leave alone. */
async function written() {
  const rows: Record<string, unknown> = {};
  for (const name of [
    "cars",
    "car_contributions",
    "car_expenses",
    "car_sales",
    "car_sale_shares",
    "ledger_entries",
    "capital_entries",
  ]) {
    rows[name] = await db.collection(name).find().sort({ _id: 1 }).toArray();
  }
  return rows;
}

async function blocked(action: () => Promise<unknown>, message: string) {
  const before = await written();
  await expect(action()).rejects.toThrow(message);
  expect(await written()).toEqual(before);
}

const ledgerCount = (filter = {}) => db.collection("ledger_entries").countDocuments(filter);

/** What each party takes out of a sold car: its money in it plus its ledger shares. */
async function expectPayouts(car_id: string, price: number, expected: [string, number][]) {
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
  expect(Object.fromEntries(paid)).toEqual(
    Object.fromEntries(expected.map(([party, rupees]) => [party, r(rupees)]))
  );
  expect([...paid.values()].reduce((sum, amount) => sum + amount, 0)).toBe(r(price));
}

/** The investor returns the car page shows: rupees, signed. */
async function expectReturns(car_id: string, expected: Returns) {
  const page = (await cars.carPage({ db }, car_id))!;
  const byParty = (a: { party_id: string }, b: { party_id: string }) =>
    a.party_id.localeCompare(b.party_id);
  expect([...page.sale!.investor_returns].sort(byParty)).toEqual(
    expected.map(([party_id, cash, bank]) => ({ party_id, cash, bank })).sort(byParty)
  );
}

// --- IC1-IC8 ------------------------------------------------------------------

async function ic1() {
  await seedCapital();
  const ravi = await open("Ravi", 500000, [200000, 300000]);
  await balances(ravi, 200000, 300000);
  const meena = await open("Meena", 100000);
  await balances(meena, 100000, 0);

  await blocked(
    () => put(ravi, 100000, [50000, 40000]),
    "Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000."
  );
  await balances(ravi, 200000, 300000);
  expect(await db.collection("capital_entries").countDocuments()).toBe(1);
  return { ravi, meena };
}

async function ic2() {
  const ids = await ic1();
  const { ravi } = ids;
  const ka01 = await newCar("KA-01", 400000, [
    by(company, 200000),
    by(ravi, 200000, [50000, 150000]),
  ]);
  await balances(ravi, 150000, 150000);
  await spend(ka01, company, "repairs", 15000);
  const rto = await spend(ka01, ravi, "rto", 5000);
  await balances(ravi, 145000, 150000);
  expect(await investors.position({ db }, ravi)).toMatchObject({ in_cars: 205000 });

  await blocked(
    () => fund(ka01, ravi, 160000),
    "Not enough cash for Ravi: available ₹1,45,000, this needs ₹1,60,000."
  );
  await balances(ravi, 145000, 150000);
  return { ...ids, ka01, rto };
}

async function ic3() {
  const ids = await ic2();
  const { ravi, ka01, rto } = ids;

  await setExpense(rto, 5000, [0, 5000]);
  await balances(ravi, 150000, 145000);
  await blocked(() => setExpense(rto, 6000), "Cash ₹0 + bank ₹5,000 must equal ₹6,000.");
  await balances(ravi, 150000, 145000);
  await setExpense(rto, 5000, [5000, 0]);
  await balances(ravi, 145000, 150000);

  const extra = await fund(ka01, ravi, 10000, [0, 10000]);
  await balances(ravi, 145000, 140000);
  await tx((t) => cars.removeContribution(t, extra));
  await balances(ravi, 145000, 150000);
  return ids;
}

const even = (ravi: string): Shares => [
  [ravi, 40000],
  [company, 40000],
];
const uneven = (ravi: string): Shares => [
  [ravi, 30000],
  [company, 50000],
];

async function ic4() {
  const ids = await ic3();
  const { ravi, ka01 } = ids;

  const preview = await sales.preview({ db }, saleInput(ka01, 500000, even(ravi)));
  expect(preview.investor_returns).toEqual([
    { party_id: ravi, party_name: "Ravi", amount: 245000 },
  ]);
  expect(preview.company_return).toBe(255000);

  await blocked(
    () => sell(ka01, 500000, even(ravi), [[ravi, 45000, 100000]]),
    "Cash ₹45,000 + bank ₹1,00,000 must equal ₹2,45,000."
  );
  await blocked(
    () =>
      sell(ka01, 500000, even(ravi), [
        [ravi, 45000, 200000],
        [ravi, 45000, 200000],
      ]),
    "Ravi is listed more than once in the returns"
  );
  await blocked(
    () => sell(ka01, 500000, even(ravi), [[ids.meena, 0, 0]]),
    "Meena has no capital in this car"
  );

  await sell(ka01, 500000, even(ravi), [[ravi, 45000, 200000]]);
  await expectPayouts(ka01, 500000, [
    [ravi, 245000],
    [company, 255000],
  ]);
  await balances(ravi, 190000, 350000);
  await balances(ids.meena, 100000, 0);
  expect(await investors.position({ db }, ravi)).toMatchObject({ in_cars: 0 });
  await expectReturns(ka01, [[ravi, 45000, 200000]]);
  return ids;
}

async function ic5() {
  const ids = await ic4();
  const { ravi, ka01 } = ids;
  const rows = await ledgerCount();

  await resell(ka01, 500000, even(ravi), [[ravi, 0, 245000]]);
  await balances(ravi, 145000, 395000);
  expect(await ledgerCount()).toBe(rows);

  await resell(ka01, 500000, even(ravi), undefined, "Suresh");
  await balances(ravi, 145000, 395000);
  await expectReturns(ka01, [[ravi, 0, 245000]]);

  await resell(ka01, 500000, uneven(ravi), undefined, "Suresh");
  await balances(ravi, 145000, 385000);
  await expectReturns(ka01, [[ravi, 0, 235000]]);
  await expectPayouts(ka01, 500000, [
    [ravi, 235000],
    [company, 265000],
  ]);

  await resell(ka01, 500000, uneven(ravi), [[ravi, 35000, 200000]], "Suresh");
  await balances(ravi, 180000, 350000);
  await expectReturns(ka01, [[ravi, 35000, 200000]]);

  await blocked(
    () => resell(ka01, 500000, even(ravi), undefined, "Suresh"),
    "Ravi's sale return changed: set cash and bank again."
  );
  await balances(ravi, 180000, 350000);
  return ids;
}

async function ic6() {
  const ids = await ic5();
  const { ravi } = ids;
  const rows = await ledgerCount();
  const total = (await investors.position({ db }, ravi)).total_capital;
  expect(total).toBe(530000);

  const id = await move(ravi, 100000, "bank");
  await balances(ravi, 280000, 250000);
  expect((await investors.position({ db }, ravi)).total_capital).toBe(530000);
  expect(await ledgerCount()).toBe(rows + 1);
  expect(
    await db.collection<{ _id: string }>("ledger_entries").findOne({ _id: id })
  ).toMatchObject({
    party_id: ravi,
    car_id: null,
    type: "transfer",
    amount: 0,
    cash_amount: r(100000),
    date: "2025-03-01",
    ref: "transfer",
  });

  await blocked(
    () => move(ravi, 260000, "bank"),
    "Not enough in bank for Ravi: available ₹2,50,000, this needs ₹2,60,000."
  );
  await balances(ravi, 280000, 250000);

  const statement = () =>
    tx((t) =>
      statements.create(t, {
        party_id: ravi,
        period_from: "2025-01-01",
        period_to: "2025-03-31",
      })
    );
  const draft = await statement();
  const approved = await statement();
  await tx((t) => statements.approve(t, approved));
  for (const statementId of [draft, approved]) {
    const page = (await statements.statementPage({ db }, statementId))!;
    expect(page.rows.map((row) => row.type)).not.toContain("transfer");
    expect(page.rows).toHaveLength(4);
    expect(page.closing).toBe(530000);
  }
  return ids;
}

async function ic7() {
  const ids = await ic6();
  const { ravi } = ids;

  // IC6 approved a statement up to 31 March, so the withdrawals are dated after it.
  const later = "2025-04-05";
  await blocked(
    () => take(ravi, 300000, undefined, later),
    "Not enough cash for Ravi: available ₹2,80,000, this needs ₹3,00,000."
  );
  await take(ravi, 300000, [280000, 20000], later);
  await balances(ravi, 0, 230000);
  await blocked(
    () => take(ravi, 230001, undefined, later),
    "withdrawal exceeds free balance (free: 230000.00)"
  );
  await balances(ravi, 0, 230000);
  return ids;
}

async function ic8() {
  const ids = await ic7();
  const { ravi, ka01 } = ids;
  const allBank = () => resell(ka01, 500000, uneven(ravi), [[ravi, 0, 235000]], "Suresh");

  await blocked(allBank, "Not enough cash for Ravi: available ₹0, this needs ₹35,000.");
  await balances(ravi, 0, 230000);

  await move(ravi, 35000, "bank");
  await balances(ravi, 35000, 195000);
  await allBank();
  await balances(ravi, 0, 230000);
  await expectReturns(ka01, [[ravi, 0, 235000]]);
  await expectPayouts(ka01, 500000, [
    [ravi, 235000],
    [company, 265000],
  ]);
}

describe("IC1-IC8", () => {
  it("IC1: opening split; a split that does not add up saves nothing", async () => {
    await ic1();
  });

  it("IC2: car money comes from each account; cash cannot go below 0", async () => {
    await ic2();
  });

  it("IC3: an expense and a contribution moved between cash and bank", async () => {
    await ic3();
  });

  it("IC4: the sale returns 2,45,000 to Ravi as typed", async () => {
    await ic4();
  });

  it("IC5: a sale edit keeps, follows or asks again for the return split", async () => {
    await ic5();
  });

  it("IC6: a transfer moves money between accounts and is not in statements", async () => {
    await ic6();
  });

  it("IC7: a withdrawal needs the cash; the free balance message wins", async () => {
    await ic7();
  });

  it("IC8: a sale edit cannot take cash below 0", async () => {
    await ic8();
  });
});

// --- IC9-IC11 -----------------------------------------------------------------

/** Company capital, Meena 1,00,000 cash (as in IC1), MH-02 sold at a loss. */
async function ic9() {
  await seedCapital();
  const meena = await open("Meena", 100000);
  const mh02 = await newCar("MH-02", 150000, [by(company, 100000), by(meena, 50000, [50000, 0])]);
  await balances(meena, 50000, 0);
  const shares: Shares = [
    [meena, 80000],
    [company, 10000],
  ];

  expect((await sales.preview({ db }, saleInput(mh02, 60000, shares))).investor_returns).toEqual([
    { party_id: meena, party_name: "Meena", amount: -30000 },
  ]);
  await blocked(
    () => sell(mh02, 60000, shares, [[meena, 10000, 20000]]),
    "Not enough in bank for Meena: available ₹0, this needs ₹20,000."
  );

  await sell(mh02, 60000, shares);
  await expectPayouts(mh02, 60000, [
    [meena, -30000],
    [company, 90000],
  ]);
  await balances(meena, 20000, 0);
  await expectReturns(mh02, [[meena, -30000, 0]]);
  return { meena };
}

describe("IC9-IC11", () => {
  it("IC9: an investor who pays on a sale pays from cash unless typed", async () => {
    await ic9();
  });

  it("IC10: a loss may leave cash and free balance below 0; the next sale restores them", async () => {
    await seedCapital();
    const anil = await open("Anil", 500000, [0, 500000]);
    const carA = await newCar("A", 300000, [by(company, 100000), by(anil, 200000, [0, 200000])]);
    const carB = await newCar("B", 300000, [by(anil, 300000, [0, 300000])]);
    await balances(anil, 0, 0);

    await sell(carA, 50000, [[anil, 250000]]);
    await expectPayouts(carA, 50000, [
      [anil, -50000],
      [company, 100000],
    ]);
    await balances(anil, -50000, 0);

    await sell(carB, 360000, [[anil, 60000]], [[anil, 50000, 310000]]);
    await expectPayouts(carB, 360000, [[anil, 360000]]);
    await balances(anil, 0, 310000);
  });

  it("IC11: break-even returns the money; so does a car where the investor has no share", async () => {
    const { meena } = await ic9();
    await put(meena, 80000, [0, 80000]);
    await balances(meena, 20000, 80000);
    const rj03 = await newCar("RJ-03", 100000, [by(meena, 100000, [20000, 80000])]);
    await balances(meena, 0, 0);

    expect((await sales.preview({ db }, saleInput(rj03, 100000, []))).investor_returns).toEqual([
      { party_id: meena, party_name: "Meena", amount: 100000 },
    ]);
    await sell(rj03, 100000, [], [[meena, 0, 100000]]);
    await expectPayouts(rj03, 100000, [[meena, 100000]]);
    await balances(meena, 0, 100000);
    await expectReturns(rj03, [[meena, 0, 100000]]);

    const mixed = await newCar("RJ-04", 150000, [
      by(company, 100000),
      by(meena, 50000, [0, 50000]),
    ]);
    await balances(meena, 0, 50000);
    await sell(mixed, 170000, [[company, 20000]]);
    await expectPayouts(mixed, 170000, [
      [meena, 50000],
      [company, 120000],
    ]);
    await balances(meena, 50000, 50000);
    await expectReturns(mixed, [[meena, 50000, 0]]);
  });
});

// --- IC12 ---------------------------------------------------------------------

/** A row as it was stored before this change: no gateway, so nothing is filled in. */
async function raw(collection: string, values: Record<string, unknown>) {
  const _id = randomUUID();
  const at = clock.now();
  await db
    .collection<Record<string, unknown> & { _id: string }>(collection)
    .insertOne({ _id, ...values, created_at: at, updated_at: at, deleted_at: null });
  return _id;
}

const rawCar = (reg_no: string, price: number, status: "Available" | "Sold") =>
  raw("cars", {
    kind: "investor_funded",
    reg_no,
    make: null,
    model: null,
    year: null,
    purchase_price: m(price),
    expected_price: null,
    status,
    purchased_on: "2025-01-15",
  });

const rawContribution = (car_id: string, party_id: string, rupees: number) =>
  raw("car_contributions", {
    car_id,
    party_id,
    amount: m(rupees),
    cash_amount: null,
    bank_amount: null,
    date: "2025-01-15",
  });

const rawLedger = (
  party_id: string,
  type: string,
  rupees: number,
  car_id: string | null = null,
  ref: string | null = null
) =>
  raw("ledger_entries", {
    party_id,
    car_id,
    type,
    amount: m(rupees),
    date: "2025-01-10",
    ref,
    line_no: 0,
  });

describe("IC12", () => {
  it("old rows read as bank, and become cash only by a transfer", async () => {
    await seedCapital();
    const asha = await open("Asha");
    await rawLedger(asha, "deposit", 300000);
    const unsold = await rawCar("OLD-1", 100000, "Available");
    const row = await rawContribution(unsold, asha, 100000);
    await balances(asha, 0, 200000);

    await tx((t) => cars.updateContribution(t, { id: row, amount: r(120000) }));
    expect(
      await db.collection<{ _id: string }>("car_contributions").findOne({ _id: row })
    ).toMatchObject({ cash_amount: 0, bank_amount: r(120000) });
    await balances(asha, 0, 180000);

    await blocked(
      () => take(asha, 10000),
      "Not enough cash for Asha: available ₹0, this needs ₹10,000."
    );
    await move(asha, 50000, "bank");
    await take(asha, 10000);
    await balances(asha, 40000, 130000);

    const sold = await rawCar("OLD-2", 100000, "Sold");
    await rawContribution(sold, asha, 100000);
    const sale = await raw("car_sales", {
      car_id: sold,
      sale_price: m(120000),
      sold_on: "2025-02-01",
      buyer: null,
      version: 1,
      return_cash: null,
      return_bank: null,
      entry_date: null,
    });
    await rawLedger(asha, "profit_share", 20000, sold, sale);
    await expectPayouts(sold, 120000, [[asha, 120000]]);
    await expectReturns(sold, [[asha, 0, 120000]]);
    await balances(asha, 40000, 150000);

    const removed = await newCar("OLD-3", 30000, [by(asha, 30000, [30000, 0])]);
    await balances(asha, 10000, 150000);
    await db
      .collection<{ _id: string }>("cars")
      .updateOne({ _id: removed }, { $set: { deleted_at: new Date() } });
    await balances(asha, 40000, 150000);
  });
});

// --- transfers and history ----------------------------------------------------

describe("transfers", () => {
  it("parallel transfers of the same bank money: only one passes", async () => {
    for (let i = 0; i < 10; i++) {
      const id = await open(`P${i}`, 300000, [0, 300000]);
      const results = await Promise.allSettled([
        move(id, 200000, "bank"),
        move(id, 200000, "bank"),
      ]);

      expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      const lost = results.find((x) => x.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason.message).toBe(
        `Not enough in bank for P${i}: available ₹1,00,000, this needs ₹2,00,000.`
      );
      expect(await ledgerCount({ party_id: id, type: "transfer" })).toBe(1);
      await balances(id, 200000, 100000);
    }
  });
});

describe("history", () => {
  it("gives cash and bank per type", async () => {
    const ravi = await open("Ravi", 500000, [200000, 300000]);
    await take(ravi, 30000, [10000, 20000], "2025-02-01");
    await move(ravi, 40000, "cash", "to the bank", "2025-02-02");
    await move(ravi, 5000, "bank", undefined, "2025-02-03");
    await tx((t) =>
      insert(t, "ledger_entries", {
        party_id: ravi,
        car_id: null,
        type: "profit_share",
        amount: m(1000),
        date: "2025-02-04",
        ref: null,
      })
    );
    await rawLedger(ravi, "deposit", 7000);

    const rows = await investors.history({ db }, ravi);

    expect(rows.map((e) => [e.type, e.amount, e.cash_amount, e.bank_amount, e.ref])).toEqual([
      ["profit_share", 1000, null, null, null],
      ["transfer", 0, 5000, -5000, "transfer"],
      ["transfer", 0, -40000, 40000, "to the bank"],
      ["withdrawal", -30000, -10000, -20000, "withdrawal"],
      ["deposit", 7000, 0, 7000, null],
      ["deposit", 500000, 200000, 300000, "initial_deposit"],
    ]);
    await balances(ravi, 155000, 323000);
  });
});
