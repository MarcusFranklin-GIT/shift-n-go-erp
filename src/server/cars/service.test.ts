/**
 * Cars and funding: worked examples W1, C2, C7 (new car, contribution, expense), B3, B11
 * (investor funding carrying cash/bank), sold-car blocks and parallel contributions.
 * Ported from supabase/tests/00010, the car parts of 00014 and 00015.
 * None of these examples is a sale, so there are no payouts to assert here (step 11).
 * CE1-CE5 (who can pay a car's expenses) are new here; CE5 ends in a sale, with payouts.
 *
 * pgTAP checks dropped, and what replaces them:
 * - non-owner raises on create_car and add_car_expense (00010: 2): auth/action.test.ts; the
 *   car actions and pages are step 10.
 * - clean slate, auth.users, app_owner and company party setup: test/db.ts.
 * - "Ravi/Meena created" and "party exists" (00010: 3): investors/service.test.ts.
 * - direct UPDATE of purchase_price or Sold status (00010: 2): db/write.test.ts.
 * - "lock: ... locks the car first" (00015: 6 car functions): the parallel cases here.
 * - select-only grants on car_contributions / car_expenses: db/app-role.test.ts and the
 *   gateway; there is no client access to the database.
 * - investor_funded sale, preview_car_sale and capital rows of a sale (C3, B4, C10): step 11.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { AMOUNT_ERROR } from "@/lib/paise";

import * as capital from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { insert, update } from "../db/write";
import * as investors from "../investors/service";
import { toDbPaise } from "../money";
import * as sales from "../sales/service";
import { testDb } from "../test/db";
import {
  addCarData,
  addContribution,
  addExpense,
  capitalSummary,
  carPage,
  create,
  list,
  removeContribution,
  removeExpense,
  updateContribution,
  updateExpense,
  type CarInput,
  type ContributionInput,
  type ExpenseInput,
  type FundingInput,
} from "./service";

const { db, client } = testDb();

/** Rupees -> paise. */
const r = (rupees: number) => Math.round(rupees * 100);

const UNKNOWN = "00000000-0000-0000-0000-000000000000";

const realNow = clock.now;
let time = 0;
let company = "";
let companyName = "";

/** Every transaction is one second after the last, so "newest first" is testable. */
beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  time = Date.parse("2025-06-01T06:00:00Z");
  const row = (await db.collection("parties").findOne({ kind: "company" }))!;
  company = String(row._id);
  companyName = row.name;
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

const by = (party_id: string, rupees: number, extra: Partial<FundingInput> = {}): FundingInput => ({
  party_id,
  amount: r(rupees),
  ...extra,
});

const newCar = (
  reg_no: string,
  price: number,
  funding: FundingInput[],
  extra: Partial<CarInput> = {}
) =>
  tx((t) =>
    create(t, { reg_no, purchase_price: r(price), purchased_on: "2025-01-15", ...extra }, funding)
  );

const fund = (
  car_id: string,
  party_id: string,
  rupees: number,
  extra: Partial<ContributionInput> = {}
) =>
  tx((t) =>
    addContribution(t, { car_id, party_id, amount: r(rupees), date: "2025-01-16", ...extra })
  );

const spend = (
  car_id: string,
  paid_by_party_id: string,
  category: string,
  rupees: number,
  extra: Partial<ExpenseInput> = {}
) =>
  tx((t) =>
    addExpense(t, {
      car_id,
      paid_by_party_id,
      category,
      amount: r(rupees),
      date: "2025-01-18",
      ...extra,
    })
  );

const setContribution = (id: string, rupees: number, split: { cash?: number; bank?: number } = {}) =>
  tx((t) => updateContribution(t, { id, amount: r(rupees), ...split }));

const dropContribution = (id: string) => tx((t) => removeContribution(t, id));

const setExpense = (
  id: string,
  rupees: number,
  extra: { category?: string; note?: string; cash?: number; bank?: number } = {}
) => tx((t) => updateExpense(t, { id, amount: r(rupees), ...extra }));

const dropExpense = (id: string) => tx((t) => removeExpense(t, id));

const free = async (party_id: string) =>
  (await investors.position({ db }, party_id)).free_balance;

const accounts = () => capital.accounts({ db });

const count = (collection: string, filter = {}) =>
  db.collection(collection).countDocuments(filter);

const doc = async (collection: string, id: string) =>
  (await db.collection<{ _id: string }>(collection).findOne({ _id: id })) as Record<
    string,
    unknown
  > | null;

const contributionId = async (car_id: string, party_id: string) =>
  String((await db.collection("car_contributions").findOne({ car_id, party_id }))!._id);

/** Company capital log, oldest first, in rupees. */
const log = async () =>
  (await capital.log({ db }, { limit: 100 }))
    .reverse()
    .map((row) => [row.category, row.amount, row.cash_amount, row.bank_amount]);

const markSold = (car_id: string) =>
  tx((t) => update(t, "cars", car_id, { status: "Sold" }, { bySale: true }));

/** W1: Ravi 5,00,000, Meena 1,00,000; KA-01 4,00,000 = company 2,00,000 + Ravi 2,00,000. */
async function w1() {
  await seedCapital();
  const ravi = await investor("Ravi", 500000);
  const meena = await investor("Meena", 100000);
  const ka01 = await newCar("KA-01", 400000, [by(company, 200000), by(ravi, 200000)], {
    make: "Honda",
    model: "City",
    year: 2020,
  });
  return { ravi, meena, ka01 };
}

/** W1 plus a company-only car KA-04 of 1,00,000. */
async function w1AndKa04() {
  const ids = await w1();
  const ka04 = await newCar("KA-04", 100000, [by(company, 100000)], {
    purchased_on: "2025-02-01",
  });
  return { ...ids, ka04 };
}

// --- create -------------------------------------------------------------------

describe("create car", () => {
  it("PS8: the expected price is optional; 0 or less is rejected", async () => {
    await seedCapital();

    const without = await newCar("KA-08", 1000, [by(company, 1000)]);
    const blank = await newCar("KA-09", 1000, [by(company, 1000)], { expected_price: null });
    const priced = await newCar("KA-10", 1000, [by(company, 1000)], { expected_price: r(1500) });
    expect((await doc("cars", without))!.expected_price).toBeNull();
    expect((await doc("cars", blank))!.expected_price).toBeNull();
    expect((await doc("cars", priced))!.expected_price).toBe(r(1500));

    for (const expected_price of [0, -100]) {
      await expect(
        newCar("KA-11", 1000, [by(company, 1000)], { expected_price })
      ).rejects.toThrow(AMOUNT_ERROR);
    }
    expect(await count("cars")).toBe(3);
  });

  it("W1: stores the car and both contributions; Ravi 3,00,000 free", async () => {
    const { ravi, ka01 } = await w1();

    expect(await doc("cars", ka01)).toMatchObject({
      kind: "investor_funded",
      reg_no: "KA-01",
      make: "Honda",
      model: "City",
      year: 2020,
      purchase_price: r(400000),
      expected_price: null,
      status: "Available",
      purchased_on: "2025-01-15",
      deleted_at: null,
    });
    const rows = await db.collection("car_contributions").find({ car_id: ka01 }).toArray();
    expect(rows).toHaveLength(2);
    expect(rows.map((row) => [row.party_id, row.amount, row.date]).sort()).toEqual(
      [
        [company, r(200000), "2025-01-15"],
        [ravi, r(200000), "2025-01-15"],
      ].sort()
    );
    expect(await investors.position({ db }, ravi)).toMatchObject({
      total_capital: 500000,
      in_cars: 200000,
      free_balance: 300000,
    });
  });

  it("W1: blocks Ravi at 3,50,000 and writes nothing", async () => {
    const { ravi } = await w1();

    await expect(newCar("KA-02", 350000, [by(ravi, 350000)])).rejects.toThrow(
      "Ravi has only ₹300000.00 free"
    );
    expect(await count("cars")).toBe(1);
    expect(await count("car_contributions")).toBe(2);
    expect(await free(ravi)).toBe(300000);
  });

  it("W1: the whole free balance can be used; then Ravi leaves the dropdown", async () => {
    const { ravi, meena } = await w1();
    expect((await addCarData({ db })).investors).toEqual([
      { party_id: meena, party_name: "Meena", free_balance: 100000, cash: 100000, bank: 0 },
      { party_id: ravi, party_name: "Ravi", free_balance: 300000, cash: 300000, bank: 0 },
    ]);

    await newCar("KA-02", 300000, [by(ravi, 300000)]);

    expect(await free(ravi)).toBe(0);
    expect(await addCarData({ db })).toEqual({
      company: { id: company, name: companyName },
      investors: [
        { party_id: meena, party_name: "Meena", free_balance: 100000, cash: 100000, bank: 0 },
      ],
    });
  });

  it("funding must equal the purchase price, to the paisa", async () => {
    await seedCapital();

    await expect(newCar("KA-03", 300000, [by(company, 100000)])).rejects.toThrow(
      "funding (₹100000.00) must equal purchase price (₹300000.00)"
    );
    await expect(newCar("KA-03", 100000, [by(company, 99999.99)])).rejects.toThrow(
      "funding (₹99999.99) must equal purchase price (₹100000.00)"
    );
    await expect(newCar("KA-03", 100000, [])).rejects.toThrow(
      "funding (₹0.00) must equal purchase price (₹100000.00)"
    );
    expect(await count("cars")).toBe(0);
  });

  it("price and every funding amount must be positive; the party must exist", async () => {
    await seedCapital();

    await expect(newCar("X", 0, [])).rejects.toThrow("purchase_price must be positive");
    await expect(newCar("X", 100, [by(company, 100), by(company, 0)])).rejects.toThrow(
      "each funding amount must be positive"
    );
    await expect(newCar("X", 100, [by(UNKNOWN, 100)])).rejects.toThrow(
      "query returned no rows"
    );
    expect(await count("cars")).toBe(0);
  });

  it("a company-only car is company_owned; an investor-only car logs nothing (C10)", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);

    const own = await newCar("KA-04", 100000, [by(company, 100000)]);
    const theirs = await newCar("TN-10", 300000, [by(ravi, 300000)]);

    expect((await doc("cars", own))!.kind).toBe("company_owned");
    expect((await doc("cars", theirs))!.kind).toBe("investor_funded");
    expect(await accounts()).toEqual({ cash: 900000, bank: 0, total: 900000 });
    expect(await count("capital_entries")).toBe(2);
  });

  it("without a purchase date, the car and its funding are dated today in India", async () => {
    await seedCapital();
    time = Date.parse("2025-02-28T19:00:00Z");

    const id = await newCar("KA-05", 1000, [by(company, 1000)], { purchased_on: null });

    expect((await doc("cars", id))!.purchased_on).toBe("2025-03-01");
    expect((await db.collection("car_contributions").findOne({ car_id: id }))!.date).toBe(
      "2025-03-01"
    );
  });
});

// --- company capital ----------------------------------------------------------

describe("company money", () => {
  it("C2: the car takes 2,00,000, repairs 15,000, Ravi's RTO nothing", async () => {
    const { ravi, ka01 } = await w1();
    expect((await accounts()).total).toBe(800000);

    await spend(ka01, company, "Repairs", 15000);
    expect((await accounts()).total).toBe(785000);

    await spend(ka01, ravi, "RTO", 5000, { date: "2025-01-20" });
    expect((await accounts()).total).toBe(785000);
    expect(await free(ravi)).toBe(295000);

    expect(await log()).toEqual([
      ["deposit", 1000000, 1000000, 0],
      ["car_purchase", -200000, -200000, 0],
      ["car_expense", -15000, -15000, 0],
    ]);
    const [last] = await capital.log({ db }, { limit: 1 });
    expect(last).toMatchObject({ entry_date: "2025-01-18", link_path: `/cars/${ka01}` });
  });

  it("B3: company split 50,000 cash + 1,50,000 bank; Ravi's split is stored, not logged", async () => {
    await seedCapital(1_000_000, { cash: 400000, bank: 600000 });
    const ravi = await investor("Ravi", 500000);

    const ka01 = await newCar("KA-01", 400000, [
      by(company, 200000, { cash: r(50000), bank: r(150000) }),
      by(ravi, 200000),
    ]);
    expect(await accounts()).toEqual({ cash: 350000, bank: 450000, total: 800000 });

    await spend(ka01, company, "repairs", 15000, { cash: r(15000), bank: 0 });
    expect(await accounts()).toEqual({ cash: 335000, bank: 450000, total: 785000 });

    await spend(ka01, ravi, "rto", 5000);
    expect(await log()).toEqual([
      ["deposit", 1000000, 400000, 600000],
      ["car_purchase", -200000, -50000, -150000],
      ["car_expense", -15000, -15000, 0],
    ]);
    expect(
      await db.collection("car_contributions").findOne({ car_id: ka01, party_id: company })
    ).toMatchObject({ cash_amount: r(50000), bank_amount: r(150000) });
    expect(
      await db.collection("car_expenses").findOne({ car_id: ka01, paid_by_party_id: ravi })
    ).toMatchObject({ cash_amount: r(5000), bank_amount: 0 });
  });

  it("B11: investor money keeps its split and logs nothing", async () => {
    await seedCapital();
    const ravi = await investor("Ravi", 500000);
    await expect(
      newCar("KA-01", 100000, [by(ravi, 100000, { cash: r(1), bank: r(2) })])
    ).rejects.toThrow("Cash ₹1 + bank ₹2 must equal ₹1,00,000.");
    expect(await count("cars")).toBe(0);
    const car = await newCar("KA-01", 100000, [by(ravi, 100000)]);
    await fund(car, ravi, 50000, { cash: r(50000), bank: 0 });

    const rows = await db.collection("car_contributions").find({ car_id: car }).toArray();
    expect(rows.map((row) => [row.amount, row.cash_amount, row.bank_amount]).sort()).toEqual(
      [
        [r(100000), r(100000), 0],
        [r(50000), r(50000), 0],
      ].sort()
    );
    expect(await count("capital_entries")).toBe(1);
  });

  it("B2: a company split that does not add up saves nothing", async () => {
    await seedCapital();

    await expect(
      newCar("KA-01", 100000, [by(company, 100000, { cash: r(50000), bank: r(40000) })])
    ).rejects.toThrow("Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000.");
    expect(await count("cars")).toBe(0);
    expect(await count("car_contributions")).toBe(0);
  });

  it("C7: with 50,000 capital a new car, contribution or expense of 1,00,000 is blocked", async () => {
    await seedCapital(150000);
    const car = await newCar("KA-01", 100000, [by(company, 100000)]);
    const message =
      "Not enough company capital: available ₹50,000, this needs ₹1,00,000.";

    await expect(newCar("KA-07", 100000, [by(company, 100000)])).rejects.toThrow(message);
    await expect(fund(car, company, 100000)).rejects.toThrow(message);
    await expect(spend(car, company, "engine", 100000)).rejects.toThrow(message);

    expect(await count("cars")).toBe(1);
    expect(await count("car_contributions")).toBe(1);
    expect(await count("car_expenses")).toBe(0);
    expect(await count("capital_entries")).toBe(2);
    expect((await accounts()).total).toBe(50000);
  });

  it("C7: editing company money up past the capital is blocked and changes nothing", async () => {
    await seedCapital(150000);
    const car = await newCar("KA-01", 100000, [by(company, 100000)]);
    const expense = await spend(car, company, "engine", 10000);
    const contribution = await contributionId(car, company);

    await expect(setContribution(contribution, 150000)).rejects.toThrow(
      "Not enough company capital: available ₹40,000, this needs ₹50,000."
    );
    await expect(setExpense(expense, 60000)).rejects.toThrow(
      "Not enough company capital: available ₹40,000, this needs ₹50,000."
    );
    expect((await doc("car_contributions", contribution))!.amount).toBe(r(100000));
    expect((await doc("car_expenses", expense))!.amount).toBe(r(10000));
    expect((await accounts()).total).toBe(40000);
  });

  it("an edit or removal moves company capital by the difference, back to the start", async () => {
    await seedCapital();
    const car = await newCar("KA-01", 100000, [by(company, 100000)]);
    const expense = await spend(car, company, "repairs", 15000);

    await setExpense(expense, 12000);
    expect((await accounts()).total).toBe(888000);
    await setContribution(await contributionId(car, company), 90000);
    expect((await accounts()).total).toBe(898000);

    await dropExpense(expense);
    await dropContribution(await contributionId(car, company));
    expect((await accounts()).total).toBe(1000000);
  });
});

// --- contributions ------------------------------------------------------------

describe("contributions", () => {
  it("blocks an investor above free balance; the exact amount is allowed", async () => {
    const { ravi, ka04 } = await w1AndKa04();

    await expect(fund(ka04, ravi, 400000)).rejects.toThrow("Ravi has only ₹300000.00 free");
    await expect(fund(ka04, ravi, 300000.01)).rejects.toThrow(
      "Ravi has only ₹300000.00 free"
    );
    expect((await doc("cars", ka04))!.kind).toBe("company_owned");

    const id = await fund(ka04, ravi, 300000);
    expect(await doc("car_contributions", id)).toMatchObject({
      car_id: ka04,
      party_id: ravi,
      amount: r(300000),
      date: "2025-01-16",
    });
    expect((await doc("cars", ka04))!.kind).toBe("investor_funded");
    expect(await free(ravi)).toBe(0);
  });

  it("update counts only the increase against free balance", async () => {
    const { ravi, ka01 } = await w1();
    const id = await contributionId(ka01, ravi);

    await setContribution(id, 210000);
    expect(await free(ravi)).toBe(290000);

    await expect(setContribution(id, 500000.01)).rejects.toThrow(
      "Ravi has only ₹290000.00 free"
    );
    await setContribution(id, 500000);
    expect(await free(ravi)).toBe(0);
    await setContribution(id, 200000);
    expect(await free(ravi)).toBe(300000);
  });

  it("remove frees the money and, with no investor money left, the car is company_owned", async () => {
    const { ravi, ka01 } = await w1();
    const id = await contributionId(ka01, ravi);

    await dropContribution(id);

    expect((await doc("car_contributions", id))!.deleted_at).toBeInstanceOf(Date);
    expect((await doc("cars", ka01))!.kind).toBe("company_owned");
    expect(await free(ravi)).toBe(500000);
    await expect(dropContribution(id)).rejects.toThrow("query returned no rows");
    await expect(setContribution(id, 1)).rejects.toThrow("query returned no rows");
  });

  it("remove keeps investor_funded while an investor still paid an expense", async () => {
    const { ravi, ka01 } = await w1();
    await spend(ka01, ravi, "RTO", 5000);

    await dropContribution(await contributionId(ka01, ravi));

    expect((await doc("cars", ka01))!.kind).toBe("investor_funded");
    expect(await free(ravi)).toBe(495000);
  });

  it("amount must be positive; car and party must exist", async () => {
    const { ravi, ka01 } = await w1();

    await expect(fund(ka01, ravi, 0)).rejects.toThrow("amount must be positive");
    await expect(setContribution(await contributionId(ka01, ravi), -1)).rejects.toThrow(
      "amount must be positive"
    );
    await expect(fund(UNKNOWN, ravi, 1)).rejects.toThrow("query returned no rows");
    await expect(fund(ka01, UNKNOWN, 1)).rejects.toThrow("query returned no rows");
    expect(await count("car_contributions")).toBe(2);
  });
});

// --- expenses -----------------------------------------------------------------

describe("expenses", () => {
  it("an investor expense uses free balance and the car stays investor_funded", async () => {
    const { ravi, ka01 } = await w1();

    await expect(spend(ka01, ravi, "RTO", 300000.01)).rejects.toThrow(
      "Ravi has only ₹300000.00 free"
    );
    const id = await spend(ka01, ravi, "  RTO ", 5000, { note: "fees" });

    expect(await doc("car_expenses", id)).toMatchObject({
      car_id: ka01,
      paid_by_party_id: ravi,
      category: "RTO",
      amount: r(5000),
      date: "2025-01-18",
      note: "fees",
    });
    expect((await doc("cars", ka01))!.kind).toBe("investor_funded");
    expect(await free(ravi)).toBe(295000);
  });

  it("update changes amount, category and note; only the increase is checked", async () => {
    const { ravi, ka01 } = await w1();
    const id = await spend(ka01, ravi, "RTO", 5000, { note: "fees" });

    await expect(setExpense(id, 300000.01)).rejects.toThrow("Ravi has only ₹295000.00 free");

    await setExpense(id, 300000, { category: "Transfer" });
    expect(await doc("car_expenses", id)).toMatchObject({
      amount: r(300000),
      category: "Transfer",
      note: null,
    });
    expect(await free(ravi)).toBe(0);

    await setExpense(id, 4000, { note: "less" });
    expect(await doc("car_expenses", id)).toMatchObject({ category: "Transfer", note: "less" });
    expect(await free(ravi)).toBe(296000);
  });

  it("remove frees the money", async () => {
    const { ravi, ka01 } = await w1();
    const id = await spend(ka01, ravi, "RTO", 5000);

    await dropExpense(id);

    expect((await doc("car_expenses", id))!.deleted_at).toBeInstanceOf(Date);
    expect(await free(ravi)).toBe(300000);
    await expect(dropExpense(id)).rejects.toThrow("query returned no rows");
    await expect(setExpense(id, 1)).rejects.toThrow("query returned no rows");
  });

  it("needs a positive amount and a category", async () => {
    const { ka01 } = await w1();

    await expect(spend(ka01, company, "Polish", 0)).rejects.toThrow("amount must be positive");
    await expect(spend(ka01, company, "   ", 100)).rejects.toThrow("category is required");
    expect(await count("car_expenses")).toBe(0);
  });
});

// --- expense payers -----------------------------------------------------------

describe("CE1-CE5: only the company and the car's investors pay its expenses", () => {
  const notInCar = (name: string) =>
    `${name} has no money in this car. Only the company and this car's investors can pay its expenses.`;

  /** KA-08 6,00,000 = company 2,00,000 + Ravi 3,00,000 (0 free) + Meena 1,00,000 (2,000 free). */
  async function ka08() {
    await seedCapital();
    const ravi = await investor("Ravi", 300000);
    const meena = await investor("Meena", 102000);
    const asha = await investor("Asha", 50000);
    const car = await newCar("KA-08", 600000, [
      by(company, 200000),
      by(ravi, 300000),
      by(meena, 100000),
    ]);
    return { ravi, meena, asha, car };
  }

  it("CE1: a member with 0 free is refused for the free balance", async () => {
    const { ravi, car } = await ka08();

    await expect(spend(car, ravi, "RTO", 5000)).rejects.toThrow("Ravi has only ₹0.00 free");
    expect(await count("car_expenses")).toBe(0);
  });

  it("CE2: a member can pay up to the free balance", async () => {
    const { meena, car } = await ka08();

    await expect(spend(car, meena, "RTO", 5000)).rejects.toThrow("Meena has only ₹2000.00 free");
    expect(await count("car_expenses")).toBe(0);

    await spend(car, meena, "RTO", 2000);
    expect(await investors.position({ db }, meena)).toMatchObject({
      in_cars: 102000,
      free_balance: 0,
    });
  });

  it("CE3: an outsider with plenty free is refused and nothing is written", async () => {
    const { asha, car } = await ka08();
    const before = await accounts();
    const audits = await count("audit_log");

    await expect(spend(car, asha, "RTO", 1000)).rejects.toThrow(notInCar("Asha"));
    // Above the free balance too: membership is checked first.
    await expect(spend(car, asha, "RTO", 60000)).rejects.toThrow(notInCar("Asha"));

    expect(await count("car_expenses")).toBe(0);
    expect(await count("audit_log")).toBe(audits);
    expect(await free(asha)).toBe(50000);
    expect(await accounts()).toEqual(before);
  });

  it("CE3: money in another car does not count; a company-only car stays company_owned", async () => {
    const { asha } = await ka08();
    const own = await newCar("KA-04", 100000, [by(company, 100000)]);
    await newCar("KA-09", 10000, [by(asha, 10000)]);

    await expect(spend(own, asha, "RTO", 1000)).rejects.toThrow(notInCar("Asha"));

    expect(await count("car_expenses")).toBe(0);
    expect((await doc("cars", own))!.kind).toBe("company_owned");
  });

  it("an investor who only paid an expense is refused", async () => {
    const { asha, car } = await ka08();
    // A row from before the rule.
    await tx((t) =>
      insert(t, "car_expenses", {
        car_id: car,
        paid_by_party_id: asha,
        category: "RTO",
        amount: toDbPaise(r(1000)),
        date: "2025-01-18",
        note: null,
        cash_amount: null,
        bank_amount: null,
      })
    );

    await expect(spend(car, asha, "Polish", 500)).rejects.toThrow(notInCar("Asha"));
    expect(await count("car_expenses")).toBe(1);
  });

  it("CE4: after the contribution is removed, the old expense can be edited and removed", async () => {
    const { asha, car } = await ka08();
    await fund(car, asha, 10000);
    const expense = await spend(car, asha, "RTO", 1000);
    await dropContribution(await contributionId(car, asha));
    expect(await free(asha)).toBe(49000);

    await setExpense(expense, 1500);
    expect(await free(asha)).toBe(48500);
    await setExpense(expense, 500);
    expect(await free(asha)).toBe(49500);

    await expect(spend(car, asha, "Polish", 100)).rejects.toThrow(notInCar("Asha"));
    expect(await count("car_expenses")).toBe(1);

    await dropExpense(expense);
    expect(await free(asha)).toBe(50000);
  });

  it("CE5: the company pays repairs; the payouts add up to the sale price", async () => {
    const { ravi, meena, car } = await ka08();
    await spend(car, meena, "RTO", 2000);
    await spend(car, company, "Repairs", 18000);
    const sale = {
      car_id: car,
      sale_price: r(710000),
      sold_on: "2025-02-01",
      shares: [by(ravi, 22500), by(meena, 22500), by(company, 45000)],
    };

    const preview = await sales.preview({ db }, sale);
    expect(preview).toMatchObject({
      cost: 620000,
      result: 90000,
      company_return: 263000,
      errors: [],
    });
    const payouts = Object.fromEntries(
      preview.parties.map((row) => [row.party_id, row.capital_in_car + row.share])
    );
    expect(payouts).toEqual({ [company]: 263000, [ravi]: 322500, [meena]: 124500 });
    expect(payouts[company] + payouts[ravi] + payouts[meena]).toBe(710000);

    await tx((t) => sales.record(t, sale));
    expect((await accounts()).total).toBe(1045000);
    expect(await free(ravi)).toBe(322500);
    expect(await free(meena)).toBe(124500);
  });

  it("the company can pay on a car it has no money in", async () => {
    const { asha } = await ka08();
    const theirs = await newCar("KA-09", 10000, [by(asha, 10000)]);

    await spend(theirs, company, "Repairs", 1000);

    expect(await count("car_expenses", { car_id: theirs })).toBe(1);
    expect((await accounts()).total).toBe(799000);
  });

  it("car page: expensePayers are the investors with a live contribution, at any balance", async () => {
    const { ravi, meena, asha, car } = await ka08();
    const members = [
      { party_id: meena, party_name: "Meena", free_balance: 2000, cash: 2000, bank: 0 },
      { party_id: ravi, party_name: "Ravi", free_balance: 0, cash: 0, bank: 0 },
    ];
    const page = async () => (await carPage({ db }, car))!;
    expect((await page()).expensePayers).toEqual(members);
    expect((await page()).investors.map((row) => row.party_name)).toEqual(["Asha", "Meena"]);

    await fund(car, asha, 10000);
    await spend(car, asha, "RTO", 1000);
    expect((await page()).expensePayers).toEqual([
      { party_id: asha, party_name: "Asha", free_balance: 39000, cash: 39000, bank: 0 },
      ...members,
    ]);

    // Only the expense is left.
    await dropContribution(await contributionId(car, asha));
    expect((await page()).expensePayers).toEqual(members);
  });
});

// --- sold car -----------------------------------------------------------------

describe("sold car", () => {
  it("blocks all six contribution and expense changes", async () => {
    const { ravi, ka01 } = await w1();
    const expense = await spend(ka01, company, "Repairs", 15000);
    const contribution = await contributionId(ka01, ravi);
    await markSold(ka01);
    const before = await accounts();

    await expect(fund(ka01, company, 50000)).rejects.toThrow(
      "cannot add contribution to a sold car"
    );
    await expect(setContribution(contribution, 100)).rejects.toThrow(
      "cannot modify contribution on a sold car"
    );
    await expect(dropContribution(contribution)).rejects.toThrow(
      "cannot remove contribution from a sold car"
    );
    await expect(spend(ka01, company, "Polish", 5000)).rejects.toThrow(
      "cannot add expense to a sold car"
    );
    await expect(setExpense(expense, 100)).rejects.toThrow(
      "cannot modify expense on a sold car"
    );
    await expect(dropExpense(expense)).rejects.toThrow(
      "cannot remove expense from a sold car"
    );

    expect(await count("car_contributions", { deleted_at: null })).toBe(2);
    expect(await count("car_expenses", { deleted_at: null })).toBe(1);
    expect(await accounts()).toEqual(before);
  });
});

// --- parallel -----------------------------------------------------------------

describe("parallel contributions", () => {
  it("two cars cannot both take the same free balance", async () => {
    const { ravi, ka04 } = await w1AndKa04();
    const ka06 = await newCar("KA-06", 100000, [by(company, 100000)]);

    // Ravi puts 50,000 on each (2,00,000 free left), then raises both to 2,00,000:
    // each raise needs 1,50,000, so only one fits. Updates, not inserts, because an
    // insert also locks company capital and would hide a missing party lock.
    const first = await fund(ka04, ravi, 50000);
    const second = await fund(ka06, ravi, 50000);

    const results = await Promise.allSettled([
      setContribution(first, 200000),
      setContribution(second, 200000),
    ]);

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    const failed = results.find((result) => result.status === "rejected")!;
    expect((failed as PromiseRejectedResult).reason.message).toMatch(/^Ravi has only ₹.+ free$/);
    expect(await free(ravi)).toBe(50000);
  });
});

// --- reads --------------------------------------------------------------------

describe("capital summary, list and car page", () => {
  it("W1 with expenses: one summary row per party, company first", async () => {
    const { ravi, ka01 } = await w1();
    await spend(ka01, company, "Repairs", 15000);
    await spend(ka01, ravi, "RTO", 5000);

    expect(await capitalSummary({ db }, ka01)).toEqual([
      {
        party_id: company,
        party_name: companyName,
        party_kind: "company",
        contributions: 200000,
        expenses: 15000,
        total_capital: 215000,
      },
      {
        party_id: ravi,
        party_name: "Ravi",
        party_kind: "investor",
        contributions: 200000,
        expenses: 5000,
        total_capital: 205000,
      },
    ]);
    expect(await capitalSummary({ db }, UNKNOWN)).toEqual([]);
  });

  it("list: live cars, newest first, amounts in rupees", async () => {
    const { ka01, ka04 } = await w1AndKa04();
    const gone = await newCar("GONE", 1000, [by(company, 1000)]);
    await tx((t) => update(t, "cars", gone, { deleted_at: t.now }));

    const cars = await list({ db });

    expect(cars.map((car) => car.id)).toEqual([ka04, ka01]);
    expect(cars[1]).toEqual({
      id: ka01,
      kind: "investor_funded",
      reg_no: "KA-01",
      make: "Honda",
      model: "City",
      year: 2020,
      purchase_price: 400000,
      expected_price: null,
      status: "Available",
      purchased_on: "2025-01-15",
      created_at: expect.any(String),
      deleted_at: null,
    });
  });

  it("car page: rows, summary, total cost 4,20,000, company and free investors", async () => {
    const { ravi, meena, ka01 } = await w1();
    await spend(ka01, company, "Repairs", 15000);
    await spend(ka01, ravi, "RTO", 5000, { date: "2025-01-20" });
    const removed = await spend(ka01, company, "Polish", 100);
    await dropExpense(removed);

    const page = (await carPage({ db }, ka01))!;

    expect(page.car).toMatchObject({ id: ka01, purchase_price: 400000 });
    expect(page.contributions.map((row) => [row.party_id, row.amount]).sort()).toEqual(
      [
        [company, 200000],
        [ravi, 200000],
      ].sort()
    );
    expect(page.contributions.find((row) => row.party_id === company)).toMatchObject({
      car_id: ka01,
      cash_amount: 200000,
      bank_amount: 0,
      date: "2025-01-15",
    });
    expect(page.expenses.map((row) => [row.category, row.amount, row.cash_amount])).toEqual([
      ["RTO", 5000, 5000],
      ["Repairs", 15000, 15000],
    ]);
    expect(page.capitalSummary.map((row) => row.total_capital)).toEqual([215000, 205000]);
    expect(page.totalCost).toBe(420000);
    expect(page.company).toMatchObject({ id: company, kind: "company", name: companyName });
    expect(page.investors).toEqual([
      { party_id: meena, party_name: "Meena", free_balance: 100000, cash: 100000, bank: 0 },
      { party_id: ravi, party_name: "Ravi", free_balance: 295000, cash: 295000, bank: 0 },
    ]);
    expect(page.sale).toBeNull();
    expect(page.saleShares).toEqual([]);
  });

  it("car page of a sold car: the sale and the shares of its current version only", async () => {
    await seedCapital();
    const car = await newCar("KA-04", 100000, [by(company, 100000)]);
    const sale = await tx(async (t) => {
      const row = await insert(t, "car_sales", {
        car_id: car,
        sale_price: toDbPaise(r(120000)),
        sold_on: "2025-02-01",
        buyer: "Kumar",
        version: 2,
        return_cash: null,
        return_bank: null,
        entry_date: null,
      });
      for (const [version, rupees] of [
        [1, 10000],
        [2, 20000],
      ]) {
        await insert(t, "car_sale_shares", {
          sale_id: row._id,
          party_id: company,
          amount: toDbPaise(r(rupees)),
          version,
        });
      }
      return row._id;
    });
    await markSold(car);

    const page = (await carPage({ db }, car))!;

    expect(page.sale).toMatchObject({
      id: sale,
      sale_price: 120000,
      sold_on: "2025-02-01",
      buyer: "Kumar",
      version: 2,
    });
    expect(page.saleShares).toHaveLength(1);
    expect(page.saleShares[0]).toMatchObject({ party_id: company, amount: 20000, version: 2 });
    expect(page.totalCost).toBe(100000);
  });

  it("car page: null for an unknown or removed car", async () => {
    await seedCapital();
    const car = await newCar("GONE", 1000, [by(company, 1000)]);
    await tx((t) => update(t, "cars", car, { deleted_at: t.now }));

    expect(await carPage({ db }, car)).toBeNull();
    expect(await carPage({ db }, UNKNOWN)).toBeNull();
  });
});

describe("W17: a party is listed once in the funding", () => {
  it("rejects a repeated investor or company and creates no car", async () => {
    await seedCapital();
    const meena = await investor("Meena", 100_000);

    await expect(newCar("KA-17", 150_000, [by(meena, 75_000), by(meena, 75_000)])).rejects.toThrow(
      "Meena is listed more than once in the funding"
    );
    await expect(
      newCar("KA-18", 150_000, [by(company, 75_000), by(company, 75_000)])
    ).rejects.toThrow(`${companyName} is listed more than once in the funding`);
    expect(await count("cars")).toBe(0);
    expect(await count("car_contributions")).toBe(0);
  });
});
