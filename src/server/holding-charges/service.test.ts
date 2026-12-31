/**
 * Holding charge: worked examples H1-H13 (docs/worked-examples.md, "Holding charge").
 * A refundable charge inside a car's price. When it comes back it is returned capital,
 * never profit: after every receive and reopen the trading figures are compared.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { position as companyPosition } from "../capital/position";
import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import * as investors from "../investors/service";
import * as receivables from "../receivables-payables/service";
import * as sales from "../sales/service";
import * as statements from "../statements/service";
import { testDb } from "../test/db";
import { forCar, list, receive, remove, reopen, set } from "./service";

const { db, client } = testDb();

/** Rupees -> paise. */
const r = (rupees: number) => Math.round(rupees * 100);

const TODAY = "2026-03-05";
const UNKNOWN = "00000000-0000-4000-8000-000000000000";

const realNow = clock.now;
let time = 0;
let company = "";
let ravi = "";
let meena = "";

const at = (instant: string) => {
  time = Date.parse(instant);
};

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

/** Company 10,00,000, Ravi 5,00,000, Meena 1,00,000, all cash on 1 Jan. */
beforeEach(async () => {
  at(`${TODAY}T06:00:00Z`);
  company = String((await db.collection("parties").findOne({ kind: "company" }))!._id);
  await tx((t) =>
    capital.deposit(t, { amount: r(1000000), date: "2026-01-01", source: "owner_funds" })
  );
  const investor = (name: string, rupees: number) =>
    tx((t) => investors.create(t, { name, initial: r(rupees), date: "2026-01-01" }));
  ravi = await investor("Ravi", 500000);
  meena = await investor("Meena", 100000);
});

// --- writers ------------------------------------------------------------------

const by = (party_id: string, rupees: number, extra: { cash?: number; bank?: number } = {}) => ({
  party_id,
  amount: r(rupees),
  ...extra,
});

const newCar = (reg_no: string, price: number, funding: cars.FundingInput[]) =>
  tx((t) =>
    cars.create(
      t,
      {
        reg_no,
        make: "Maruti",
        model: "Swift",
        purchase_price: r(price),
        purchased_on: "2026-01-01",
      },
      funding
    )
  );

const charge = (car_id: string, rupees: number, from: string | null = "City Showroom") =>
  tx((t) => set(t, { car_id, amount: r(rupees), from }));

const drop = (car_id: string) => tx((t) => remove(t, car_id));

/** `parts` are rupees. */
const get = (
  id: string,
  investor_id: string | null,
  received_on: string,
  parts: { cash?: number; bank?: number } = {}
) =>
  tx((t) =>
    receive(t, {
      id,
      received_on,
      investor_id,
      cash: parts.cash == null ? null : r(parts.cash),
      bank: parts.bank == null ? null : r(parts.bank),
    })
  );

const undo = (id: string) => tx((t) => reopen(t, id));

const approve = async (period_from: string, period_to: string) => {
  const id = await tx((t) => statements.create(t, { party_id: ravi, period_from, period_to }));
  await tx((t) => statements.approve(t, id));
  return id;
};

const companyTransfer = (rupees: number, from: "cash" | "bank") =>
  tx((t) => capital.transfer(t, { amount: r(rupees), date: TODAY, from }));

// --- readers ------------------------------------------------------------------

const idOf = async (car_id: string) => (await forCar({ db }, car_id))!.id;
const companyMoney = () => capital.accounts({ db });
const position = (party_id: string) => investors.position({ db }, party_id);
const toReceive = async () => (await receivables.openTotals({ db })).receivables_open;
const count = (collection: string, filter = {}) => db.collection(collection).countDocuments(filter);
const holdingRows = () =>
  db
    .collection("ledger_entries")
    .find({ type: "holding_charge_return" })
    .sort({ created_at: 1 })
    .toArray();
const entry = async (id: string) =>
  (await db.collection<{ _id: string }>("receivables_payables").findOne({ _id: id })) as Record<
    string,
    unknown
  >;

/** Money and every row a holding charge writer may touch. */
const written = async () => ({
  entries: await db.collection("receivables_payables").find().toArray(),
  ledger: await count("ledger_entries"),
  capital: await count("capital_entries"),
});

async function blocked(work: () => Promise<unknown>, message?: string) {
  const before = await written();
  if (message) await expect(work()).rejects.toThrow(message);
  else await expect(work()).rejects.toMatchObject({ name: "UserError" });
  expect(await written()).toEqual(before);
}

/** Everything that a receive or a reopen must leave alone. */
async function trading() {
  const { deposited, withdrawn, profit, loss } = await companyPosition({ db });
  const rows = [];
  for (const party_id of [ravi, meena]) {
    const p = await position(party_id);
    const { car_results } = await statements.report(
      { db },
      { party_id, period_from: "2026-01-01", period_to: "2026-12-31" }
    );
    rows.push({
      deposited: p.deposited,
      withdrawn: p.withdrawn,
      profit: p.profit,
      loss: p.loss,
      car_results,
    });
  }
  return {
    company: { deposited, withdrawn, profit, loss },
    investors: rows,
    totals: await investors.totals({ db }),
  };
}

/**
 * An investor's bank balance in paise, worked out from the rows: the ledger's bank part, less
 * the bank put into cars, plus the bank that sales returned. A sale's share rows move no money
 * themselves: it is inside what the sale returned.
 */
async function bankFromRows(party_id: string) {
  const rowsOf = (name: string, filter: object = {}) =>
    db
      .collection(name)
      .find({ ...filter, deleted_at: null })
      .toArray();
  const bankPart = (rows: Awaited<ReturnType<typeof rowsOf>>) =>
    rows.reduce((sum, row) => sum + Number(row.amount) - Number(row.cash_amount), 0);

  const moved = await rowsOf("ledger_entries", {
    party_id,
    type: { $nin: ["profit_share", "loss_share", "loss_absorbed"] },
  });
  const spent =
    bankPart(await rowsOf("car_contributions", { party_id })) +
    bankPart(await rowsOf("car_expenses", { paid_by_party_id: party_id }));
  let returned = 0;
  for (const sale of await rowsOf("car_sales")) {
    for (const row of sale.investor_returns) {
      if (row.party_id === party_id) returned += Number(row.bank);
    }
  }
  return bankPart(moved) - spent + returned;
}

/** Cash + bank = free, and each total capital is the plain sum of the ledger. */
async function balanced() {
  for (const party_id of [ravi, meena]) {
    const p = await position(party_id);
    const bank = (await bankFromRows(party_id)) / 100;
    expect(p.bank).toBe(bank);
    expect(p.cash + bank).toBe(p.free_balance);
    const rows = await db.collection("ledger_entries").find({ party_id }).toArray();
    expect(p.total_capital).toBe(rows.reduce((sum, row) => sum + row.amount, 0) / 100);
  }
  const money = await companyMoney();
  expect(money.cash + money.bank).toBe(money.total);
}

/** Run a receive or reopen: no trading figure may move. */
async function keeps(work: () => Promise<unknown>) {
  const before = await trading();
  await work();
  expect(await trading()).toEqual(before);
  await balanced();
}

/** What each party got from the car's sale, rupees; they sum to the sale price. */
async function payouts(car_id: string, price: number) {
  const sale = (await db.collection("car_sales").findOne({ car_id }))!;
  const got: Record<string, number> = {
    [company]: (sale.return_cash + sale.return_bank) / 100,
  };
  for (const row of sale.investor_returns) got[row.party_id] = (row.cash + row.bank) / 100;
  expect(Object.values(got).reduce((a, b) => a + b, 0)).toBe(price);
  return got;
}

// --- the stories --------------------------------------------------------------

/** H1: KA-01, 4,50,000 incl. 5,000: company 2,50,000, Ravi 2,00,000. */
async function h1() {
  const car = await newCar("KA-01", 450000, [by(company, 250000), by(ravi, 200000)]);
  await charge(car, 5000);
  return { car, id: await idOf(car) };
}

const sellKa01 = (car_id: string) =>
  tx((t) =>
    sales.record(t, {
      car_id,
      sale_price: r(500000),
      sold_on: "2026-01-10",
      shares: [by(ravi, 25000), by(company, 25000)],
      returns: [{ party_id: ravi, cash: r(25000), bank: r(200000) }],
    })
  );

/** H4: H1 sold on 10 Jan for 5,00,000. */
async function h4() {
  const ids = await h1();
  await sellKa01(ids.car);
  return ids;
}

/** H7: Ravi has received it, C 1,000 + B 4,000. */
async function h7() {
  const ids = await h4();
  await get(ids.id, ravi, "2026-01-20", { cash: 1000, bank: 4000 });
  return ids;
}

/** H12: TN-09, 6,00,000 incl. 5,000, sold 10 Jan for 6,90,000. */
async function h12() {
  const car = await newCar("TN-09", 600000, [
    by(company, 200000),
    by(ravi, 300000),
    by(meena, 100000),
  ]);
  await charge(car, 5000);
  await tx((t) =>
    sales.record(t, {
      car_id: car,
      sale_price: r(690000),
      sold_on: "2026-01-10",
      shares: [by(ravi, 30000), by(meena, 15000), by(company, 45000)],
    })
  );
  return { car, id: await idOf(car) };
}

// --- H1, H2 -------------------------------------------------------------------

describe("H1: the charge waits to be received", () => {
  it("is inside the cost and listed under to receive", async () => {
    const { car, id } = await h1();

    expect(await companyMoney()).toEqual({ cash: 750000, bank: 0, total: 750000 });
    expect(await position(ravi)).toMatchObject({
      total_capital: 500000,
      cash: 300000,
      free_balance: 300000,
      holding_charge_returned: 0,
    });
    expect((await cars.carPage({ db }, car))!.totalCost).toBe(450000);
    expect(await toReceive()).toBe(5000);
    expect(await entry(id)).toMatchObject({
      direction: "receivable",
      car_id: car,
      counterparty: "City Showroom",
      description: "Holding charge KA-01 Maruti Swift",
      amount: r(5000),
      settled: false,
    });
    const expected = {
      id,
      car_id: car,
      reg_no: "KA-01",
      amount: 5000,
      counterparty: "City Showroom",
      sold_on: null,
      received_on: null,
      received_by: null,
      company: "Shift N GO",
      receivers: [],
    };
    expect(await forCar({ db }, car)).toEqual(expected);
    expect(await list({ db })).toEqual([expected]);

    const plain = await newCar("KA-02", 100000, [by(company, 100000)]);
    expect(await forCar({ db }, plain)).toBeNull();
    expect(await list({ db })).toHaveLength(1);
  });
});

describe("H2: adding, correcting and removing", () => {
  it.each([0, -1, 450000, 460000])("a charge of %s is blocked", async (amount) => {
    const car = await newCar("KA-01", 450000, [by(company, 250000), by(ravi, 200000)]);
    await blocked(() => charge(car, amount));
    expect(await forCar({ db }, car)).toBeNull();
  });

  it("setting it again changes the one entry; a blank name is Seller", async () => {
    const { car, id } = await h1();
    await charge(car, 4000, "  ");
    expect(await count("receivables_payables")).toBe(1);
    expect(await forCar({ db }, car)).toMatchObject({ id, amount: 4000, counterparty: "Seller" });
    expect(await toReceive()).toBe(4000);
  });

  it("remove takes it off to receive, and it can be added again", async () => {
    const { car, id } = await h1();
    await drop(car);
    expect(await forCar({ db }, car)).toBeNull();
    expect(await list({ db })).toEqual([]);
    expect(await toReceive()).toBe(0);
    expect((await entry(id)).deleted_at).not.toBeNull();

    await charge(car, 5000);
    expect(await toReceive()).toBe(5000);
  });

  it("an older car, sold or not, can get one; its cost does not change", async () => {
    const car = await newCar("KA-01", 450000, [by(company, 250000), by(ravi, 200000)]);
    await sellKa01(car);
    const money = await companyMoney();
    await charge(car, 5000);
    expect(await forCar({ db }, car)).toMatchObject({
      amount: 5000,
      sold_on: "2026-01-10",
      receivers: [{ party_id: ravi, party_name: "Ravi" }],
    });
    expect((await cars.carPage({ db }, car))!.totalCost).toBe(450000);
    expect(await companyMoney()).toEqual(money);
  });

  it("an unknown car is refused", async () => {
    await blocked(() => charge(UNKNOWN, 5000));
  });
});

// --- H3, H4 -------------------------------------------------------------------

describe("H3 and H4: the sale comes first and keeps the charge in the cost", () => {
  it.each([
    ["the company", () => null],
    ["an investor", () => ravi],
  ])("H3: %s cannot receive before the sale", async (_label, who) => {
    const { id } = await h1();
    await blocked(() => get(id, who(), "2026-01-20"), "Sell the car first.");
  });

  it("H4: profit 50,000, 25,000 each; the charge is still to receive", async () => {
    const { car } = await h4();

    expect(await payouts(car, 500000)).toEqual({ [company]: 275000, [ravi]: 225000 });
    expect(await companyMoney()).toEqual({ cash: 1025000, bank: 0, total: 1025000 });
    expect(await position(ravi)).toMatchObject({
      profit: 25000,
      total_capital: 525000,
      cash: 325000,
      bank: 200000,
      free_balance: 525000,
    });
    expect((await companyMoney()).total + (await position(ravi)).total_capital).toBe(1550000);
    expect(await toReceive()).toBe(5000);
    expect(await forCar({ db }, car)).toMatchObject({
      sold_on: "2026-01-10",
      received_on: null,
      receivers: [{ party_id: ravi, party_name: "Ravi" }],
    });
  });
});

// --- H5, H6: the company ------------------------------------------------------

describe("H5: the company receives", () => {
  it("a split that does not add up is blocked", async () => {
    const { id } = await h4();
    await blocked(
      () => get(id, null, "2026-01-20", { cash: 2000, bank: 2000 }),
      "Cash ₹2,000 + bank ₹2,000 must equal ₹5,000."
    );
  });

  it("adds capital only; profit, deposited and every investor figure stay", async () => {
    const { car, id } = await h4();
    const before = await position(ravi);
    await keeps(() => get(id, null, "2026-01-20", { cash: 2000, bank: 3000 }));

    expect(await companyMoney()).toEqual({ cash: 1027000, bank: 3000, total: 1030000 });
    expect(await companyPosition({ db })).toMatchObject({
      deposited: 1000000,
      withdrawn: 0,
      profit: 25000,
      loss: 0,
      total_capital: 1030000,
    });
    expect(await position(ravi)).toEqual(before);
    expect(1030000 + before.total_capital).toBe(1555000);
    expect(await toReceive()).toBe(0);
    expect(await holdingRows()).toEqual([]);
    expect((await capital.log({ db }, { limit: 1 }))[0]).toMatchObject({
      category: "receivable",
      amount: 5000,
      cash_amount: 2000,
      bank_amount: 3000,
      entry_date: "2026-01-20",
      source_label: "Received from City Showroom: Holding charge KA-01 Maruti Swift",
    });
    expect(await entry(id)).toMatchObject({ settled: true, settled_on: "2026-01-20" });
    expect((await entry(id)).received_by_party_id ?? null).toBeNull();
    expect(await forCar({ db }, car)).toMatchObject({
      received_on: "2026-01-20",
      received_by: "Shift N GO",
      receivers: [],
    });
  });

  it("then receive, set, remove and the generic actions are blocked", async () => {
    const { car, id } = await h4();
    await get(id, null, "2026-01-20", { cash: 2000, bank: 3000 });

    const done = "This holding charge is already received.";
    await blocked(() => get(id, null, "2026-01-20"), done);
    await blocked(() => get(id, ravi, "2026-01-20"), done);
    await blocked(() => charge(car, 4000), `${done} Reopen it first.`);
    await blocked(() => drop(car), `${done} Reopen it first.`);
    const linked = "This is a car's holding charge. Change it on the car's page.";
    const input = { direction: "receivable" as const, counterparty: "X", amount: r(1) };
    await blocked(() => tx((t) => receivables.edit(t, id, input)), linked);
    await blocked(() => tx((t) => receivables.settle(t, id, {})), linked);
    await blocked(() => tx((t) => receivables.reopen(t, id)), linked);
    await blocked(() => tx((t) => receivables.remove(t, id)), linked);
  });

  it("H6: reopening takes it back from the accounts it went into", async () => {
    const { id } = await h4();
    await get(id, null, "2026-01-20", { cash: 2000, bank: 3000 });
    await companyTransfer(3000, "bank");
    await blocked(() => undo(id), "Not enough in bank: available ₹0, this needs ₹3,000.");

    await companyTransfer(3000, "cash");
    await keeps(() => undo(id));

    expect(await companyMoney()).toEqual({ cash: 1025000, bank: 0, total: 1025000 });
    expect((await capital.log({ db }, { limit: 1 }))[0]).toMatchObject({
      category: "reversal",
      amount: -5000,
      cash_amount: -2000,
      bank_amount: -3000,
      entry_date: TODAY,
    });
    expect((await companyPosition({ db })).profit).toBe(25000);
    expect(await entry(id)).toMatchObject({ settled: false, settled_on: null });
    expect(await toReceive()).toBe(5000);
  });

  it("H6: not when all capital has been withdrawn", async () => {
    const { id } = await h4();
    await get(id, null, "2026-01-20", { cash: 2000, bank: 3000 });
    await tx((t) =>
      capital.withdrawal(t, {
        amount: r(1030000),
        date: TODAY,
        reason: "other",
        note: "x",
        cash: r(1027000),
        bank: r(3000),
      })
    );
    await blocked(() => undo(id), "Not enough company capital: available ₹0, this needs ₹5,000.");
  });
});

// --- H7-H10: an investor ------------------------------------------------------

describe("H7: an investor receives", () => {
  it("only one with money in the car", async () => {
    const { id } = await h4();
    await blocked(() => get(id, meena, "2026-01-20"), "Meena has no money in this car.");
  });

  it("after a company receipt was reopened, the real date can be entered", async () => {
    const { car, id } = await h4();
    await get(id, null, "2026-01-20", { cash: 2000, bank: 3000 });
    await undo(id);
    const logged = await count("capital_entries");

    await keeps(() => get(id, ravi, "2026-01-20", { cash: 1000, bank: 4000 }));

    expect(await position(ravi)).toMatchObject({
      deposited: 500000,
      profit: 25000,
      loss: 0,
      total_capital: 530000,
      cash: 326000,
      bank: 204000,
      free_balance: 530000,
      holding_charge_returned: 5000,
    });
    const rows = await holdingRows();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      party_id: ravi,
      car_id: car,
      amount: r(5000),
      cash_amount: r(1000),
      date: "2026-01-20",
      ref: id,
    });
    expect(await count("capital_entries")).toBe(logged);
    expect((await companyMoney()).total).toBe(1025000);
    expect((await companyMoney()).total + 530000).toBe(1555000);
    expect(await toReceive()).toBe(0);
    expect(await investors.totals({ db })).toMatchObject({ deposited: 600000, profit: 25000 });
    const report = await statements.report(
      { db },
      { party_id: ravi, period_from: "2026-01-01", period_to: TODAY }
    );
    expect(report.car_results).toMatchObject([{ reg_no: "KA-01", amount: 25000 }]);
    expect(await entry(id)).toMatchObject({
      settled: true,
      received_by_party_id: ravi,
      cash_amount: r(1000),
      bank_amount: r(4000),
    });
    expect(await forCar({ db }, car)).toMatchObject({
      received_on: "2026-01-20",
      received_by: "Ravi",
      receivers: [],
    });
    expect((await investors.history({ db }, ravi)).find((h) => h.amount === 5000)).toMatchObject({
      type: "holding_charge_return",
      cash_amount: 1000,
      bank_amount: 4000,
      cars: { reg_no: "KA-01" },
    });
  });

  it("H8: editing the sale leaves the refund row alone", async () => {
    const { car } = await h7();
    const refund = await holdingRows();

    await tx((t) =>
      sales.edit(t, {
        car_id: car,
        sale_price: r(510000),
        sold_on: "2026-01-10",
        shares: [by(ravi, 30000), by(company, 30000)],
        returns: [{ party_id: ravi, cash: r(30000), bank: r(200000) }],
      })
    );

    expect(await payouts(car, 510000)).toEqual({ [company]: 280000, [ravi]: 230000 });
    expect(await companyMoney()).toEqual({ cash: 1030000, bank: 0, total: 1030000 });
    expect(await position(ravi)).toMatchObject({
      cash: 331000,
      bank: 204000,
      free_balance: 535000,
      holding_charge_returned: 5000,
    });
    expect(1030000 + (await position(ravi)).total_capital).toBe(1565000);
    expect(await holdingRows()).toEqual(refund);
    await balanced();
  });

  it("H9 and H10: reopen needs the money still free; then the company receives 4,000", async () => {
    const { car, id } = await h7();
    await tx((t) =>
      sales.edit(t, {
        car_id: car,
        sale_price: r(510000),
        sold_on: "2026-01-10",
        shares: [by(ravi, 30000), by(company, 30000)],
        returns: [{ party_id: ravi, cash: r(30000), bank: r(200000) }],
      })
    );
    await tx((t) =>
      investors.withdraw(t, {
        party_id: ravi,
        amount: r(535000),
        date: TODAY,
        cash: r(331000),
        bank: r(204000),
      })
    );
    await blocked(() => undo(id), "Ravi has only ₹0.00 free");

    await tx((t) => investors.deposit(t, { party_id: ravi, amount: r(5000), date: TODAY }));
    await blocked(() => undo(id), "Not enough in bank for Ravi: available ₹0, this needs ₹4,000.");

    await tx((t) =>
      investors.transfer(t, { party_id: ravi, amount: r(4000), date: TODAY, from: "cash" })
    );
    await keeps(() => undo(id));

    expect(await position(ravi)).toMatchObject({
      deposited: 505000,
      withdrawn: 535000,
      profit: 30000,
      total_capital: 0,
      cash: 0,
      bank: 0,
      holding_charge_returned: 0,
    });
    const rows = await holdingRows();
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({
      party_id: ravi,
      car_id: car,
      amount: r(-5000),
      cash_amount: r(-1000),
      date: TODAY,
    });
    expect((await investors.history({ db }, ravi)).find((h) => h.amount === -5000)).toMatchObject({
      cash_amount: -1000,
      bank_amount: -4000,
    });
    expect(await entry(id)).toMatchObject({ settled: false, received_by_party_id: null });
    expect(await toReceive()).toBe(5000);

    // H10
    await charge(car, 4000);
    await keeps(() => get(id, null, "2026-01-20"));
    expect(await companyMoney()).toEqual({ cash: 1034000, bank: 0, total: 1034000 });
    expect((await companyPosition({ db })).profit).toBe(30000);

    await keeps(() => undo(id));
    await drop(car);
    expect(await companyMoney()).toEqual({ cash: 1030000, bank: 0, total: 1030000 });
    expect(await toReceive()).toBe(0);
    expect(await forCar({ db }, car)).toBeNull();
  });

  it("H9: not when the money is in another car", async () => {
    const { id } = await h7();
    await newCar("KA-03", 530000, [by(ravi, 530000, { cash: r(326000), bank: r(204000) })]);
    expect(await position(ravi)).toMatchObject({ total_capital: 530000, free_balance: 0 });
    await blocked(() => undo(id), "Ravi has only ₹0.00 free");
  });
});

// --- H11: dates and statements -------------------------------------------------

describe("H11: dates and approved statements", () => {
  it.each([
    ["after today", "2026-03-06"],
    ["before the sale", "2026-01-09"],
  ])("a date %s is blocked for both", async (_label, date) => {
    const { id } = await h4();
    await blocked(() => get(id, null, date));
    await blocked(() => get(id, ravi, date));
  });

  it("an approved January blocks Ravi's receipt in it, not the company's", async () => {
    const { id } = await h4();
    const january = await approve("2026-01-01", "2026-01-31");
    expect((await statements.statementPage({ db }, january))!.closing).toBe(525000);

    await blocked(
      () => get(id, ravi, "2026-01-20"),
      "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date."
    );
    await keeps(() => get(id, null, "2026-01-20"));
    await keeps(() => undo(id));
    await keeps(() => get(id, ravi, "2026-02-01"));
  });

  it("February shows one returned line, the same in draft and approved", async () => {
    const { id } = await h4();
    await approve("2026-01-01", "2026-01-31");
    await get(id, ravi, "2026-02-01");
    const period = { party_id: ravi, period_from: "2026-02-01", period_to: "2026-02-28" };
    const draft = await tx((t) => statements.create(t, period));

    const shown = async () => {
      const page = (await statements.statementPage({ db }, draft))!;
      const listed = (await statements.list({ db }, ravi)).find((row) => row.id === draft)!;
      expect(listed.closing).toBe(530000);
      return {
        opening: page.opening,
        closing: page.closing,
        rows: page.rows.map(({ date, type, amount, note }) => ({ date, type, amount, note })),
      };
    };
    const february = {
      opening: 525000,
      closing: 530000,
      rows: [{ date: "2026-02-01", type: "holding_charge_return", amount: 5000, note: "KA-01" }],
    };
    expect(await shown()).toEqual(february);
    await tx((t) => statements.approve(t, draft));
    expect(await shown()).toEqual(february);
    expect(await statements.report({ db }, period)).toMatchObject({
      profit: 0,
      deposited: 0,
      closing_total_capital: 530000,
    });
  });

  it("a statement ending before today does not stop a reopen", async () => {
    const { id } = await h4();
    await get(id, ravi, "2026-02-01");
    await approve("2026-03-01", "2026-03-04");
    await keeps(() => undo(id));
  });

  it("a statement ending today blocks reopening until tomorrow", async () => {
    const { id } = await h4();
    await get(id, ravi, "2026-02-01");
    // Approval now waits for the next day; such a statement can only be an older one.
    at("2026-03-06T06:00:00Z");
    await approve("2026-03-01", TODAY);
    at(`${TODAY}T06:00:00Z`);
    await blocked(() => undo(id), "Reopen this tomorrow.");

    at("2026-03-06T06:00:00Z");
    await keeps(() => undo(id));
    expect((await holdingRows())[1]).toMatchObject({ amount: r(-5000), date: "2026-03-06" });
  });
});

// --- H12: an earlier receipt that was reopened ---------------------------------

describe("H12: dates after a reopened investor receipt", () => {
  const EARLIER = "The earlier receipt was reopened on 05 Mar 2026. Pick that date or later.";

  async function reopened() {
    const ids = await h12();
    expect(await payouts(ids.car, 690000)).toEqual({
      [company]: 245000,
      [ravi]: 330000,
      [meena]: 115000,
    });
    await keeps(() => get(ids.id, ravi, "2026-01-20"));
    await keeps(() => undo(ids.id));
    return ids;
  }

  it("no investor can be dated before the reopening, even after remove and add", async () => {
    const { car, id } = await reopened();
    await blocked(() => get(id, ravi, "2026-01-25"), EARLIER);
    await blocked(() => get(id, meena, "2026-01-25"), EARLIER);

    await drop(car);
    await charge(car, 5000);
    const again = await idOf(car);
    await blocked(() => get(again, ravi, "2026-01-25"), EARLIER);
    await blocked(() => get(again, meena, "2026-01-25"), EARLIER);
  });

  it("the company can be dated 25 Jan, and Meena 5 Mar after that is reopened", async () => {
    const { id } = await reopened();
    const companyBefore = (await companyMoney()).total;
    await keeps(() => get(id, null, "2026-01-25"));
    expect((await companyMoney()).total).toBe(companyBefore + 5000);
    expect((await position(ravi)).holding_charge_returned).toBe(0);
    expect(await holdingRows()).toHaveLength(2);

    await keeps(() => undo(id));
    await keeps(() => get(id, meena, TODAY));
    expect(await position(meena)).toMatchObject({
      total_capital: 120000,
      free_balance: 120000,
      holding_charge_returned: 5000,
    });
  });
});

// --- H13 ------------------------------------------------------------------------

describe("H13: two receipts at once", () => {
  it.each([
    ["company twice", () => [null, null], 1, 0],
    ["Ravi twice", () => [ravi, ravi], 0, 1],
  ])("%s: one passes, one row", async (_label, who, capitalRows, ledgerRows) => {
    const { id } = await h4();
    const logged = await count("capital_entries");

    const results = await Promise.allSettled(who().map((party) => get(id, party, "2026-01-20")));

    expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((x) => x.status === "rejected")).toMatchObject({
      reason: { message: "This holding charge is already received." },
    });
    expect((await count("capital_entries")) - logged).toBe(capitalRows);
    expect(await holdingRows()).toHaveLength(ledgerRows);
    await balanced();
  });

  it("company against Ravi: one passes, the money arrives once", async () => {
    const { id } = await h4();
    const results = await Promise.allSettled([
      get(id, null, "2026-01-20"),
      get(id, ravi, "2026-01-20"),
    ]);
    expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect((await companyMoney()).total + (await position(ravi)).total_capital).toBe(1555000);
    await balanced();
  });
});

// --- writers that race ----------------------------------------------------------

describe("two writers at once", () => {
  it("two reopens: one passes, one reversal row", async () => {
    const { id } = await h7();

    const results = await Promise.allSettled([undo(id), undo(id)]);

    expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
    expect(results.find((x) => x.status === "rejected")).toMatchObject({
      reason: { message: "This holding charge is not received yet." },
    });
    expect((await holdingRows()).map((row) => Number(row.amount))).toEqual([r(5000), r(-5000)]);
    expect((await position(ravi)).total_capital).toBe(525000);
    await balanced();
  });

  it.each(["reopen", "withdrawal"])(
    "reopen against a withdrawal of all free money, %s first: exactly one wins",
    async (first) => {
      const { id } = await h7();
      const withdrawAll = () =>
        tx((t) =>
          investors.withdraw(t, {
            party_id: ravi,
            amount: r(530000),
            date: TODAY,
            cash: r(326000),
            bank: r(204000),
          })
        );
      const work = [() => undo(id), withdrawAll];
      if (first === "withdrawal") work.reverse();

      const results = await Promise.allSettled(work.map((run) => run()));

      expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      expect(results.find((x) => x.status === "rejected")).toMatchObject({
        reason: { name: "UserError" },
      });
      const after = await position(ravi);
      expect(after.cash).toBeGreaterThanOrEqual(0);
      expect(after.bank).toBeGreaterThanOrEqual(0);
      expect(after.free_balance).toBeGreaterThanOrEqual(0);
      await balanced();
    }
  );

  it.each(["receive", "approval"])(
    "receive against approving its month, %s first: no approved statement misses it",
    async (first) => {
      const { id } = await h4();
      const period = { party_id: ravi, period_from: "2026-01-01", period_to: "2026-01-31" };
      const january = await tx((t) => statements.create(t, period));
      const work = [
        () => get(id, ravi, "2026-01-20"),
        () => tx((t) => statements.approve(t, january)),
      ];
      if (first === "approval") work.reverse();

      const results = await Promise.allSettled(work.map((run) => run()));
      if (first === "approval") results.reverse();
      const [received, approved] = results;

      const page = (await statements.statementPage({ db }, january))!;
      const receipts = await holdingRows();
      // Either the receipt got in first and is frozen with the month, or it is refused.
      expect(approved.status).toBe("fulfilled");
      expect(page.statement.status).toBe("approved");
      expect(page.rows.filter((row) => row.type === "holding_charge_return")).toHaveLength(
        receipts.length
      );
      expect(receipts).toHaveLength(received.status === "fulfilled" ? 1 : 0);
      expect(page.closing).toBe((await statements.report({ db }, period)).closing_total_capital);
      await balanced();
    }
  );
});
