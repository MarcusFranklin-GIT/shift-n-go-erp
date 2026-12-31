/**
 * Investor accounts: worked examples W1, W7, W8, C10 (deposit and withdrawal), B11 and
 * parallel withdrawals. Ported from supabase/tests/00009 (and C10/B11 of 00014/00015).
 * Cars, contributions, expenses and sale shares are written straight through the gateway,
 * as their services are not ported yet.
 *
 * pgTAP checks dropped, and what replaces them:
 * - non-owner raises on create_investor and investor_positions (00009: 2): auth/action.test.ts;
 *   the investor actions and pages are step 8.
 * - clean slate, auth.users and app_owner setup: test/db.ts gives every test an empty database.
 * - W1 "Ravi has only ₹3,00,000 free" on the next car: step 9 (car funding).
 * - C10 investor-only car through create_car / record_car_sale: steps 9 and 11 (here: the
 *   same money as direct rows).
 * - B11 investor funding with cash/bank keys: step 9 (the empty split is in
 *   capital/service.test.ts). Unknown confidential account: step 19 and db/schema.test.ts.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import * as capital from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { toDbPaise } from "../money";
import * as statements from "../statements/service";
import { testDb } from "../test/db";
import {
  create,
  deposit,
  freeBalances,
  history,
  investor,
  position,
  positions,
  withdraw,
  type CreateInput,
  type MovementInput,
} from "./service";

const { db, client } = testDb();

/** Whole rupees -> paise. */
const r = (rupees: number) => rupees * 100;
/** Whole rupees -> the stored int64. */
const m = (rupees: number) => toDbPaise(r(rupees));

const UNKNOWN = "00000000-0000-0000-0000-000000000000";

const realNow = clock.now;
let time = 0;
let company = "";

/** Every transaction is one second after the last, so history order is testable. */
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

const open = (name: string, rupees = 0, extra: Partial<CreateInput> = {}) =>
  tx((t) => create(t, { name, initial: r(rupees), date: "2024-01-01", ...extra }));

const put = (party_id: string, rupees: number, extra: Partial<MovementInput> = {}) =>
  tx((t) => deposit(t, { party_id, amount: r(rupees), date: "2024-02-01", ...extra }));

const take = (party_id: string, rupees: number, extra: Partial<MovementInput> = {}) =>
  tx((t) => withdraw(t, { party_id, amount: r(rupees), date: "2024-03-01", ...extra }));

const pos = (party_id: string) => position({ db }, party_id);

const ledger = (party_id: string) =>
  db.collection("ledger_entries").find({ party_id }).sort({ created_at: 1 }).toArray();
const count = (collection: string, filter = {}) =>
  db.collection(collection).countDocuments(filter);

// --- direct gateway rows ------------------------------------------------------

const add = (collection: string, values: Record<string, unknown>) =>
  tx(async (t) => (await insert(t, collection, values))._id);

/** Company money in a car needs company capital (00009 seeds 1,00,00,000). */
const seedCapital = (rupees = 10_000_000) =>
  tx((t) =>
    capital.deposit(t, { amount: r(rupees), date: "2024-01-01", source: "owner_funds" })
  );

const car = (reg_no: string, price: number) =>
  add("cars", {
    kind: "investor_funded",
    reg_no,
    make: null,
    model: null,
    year: null,
    purchase_price: m(price),
    expected_price: null,
    status: "Available",
    purchased_on: "2024-01-15",
  });

const fund = (car_id: string, party_id: string, rupees: number) =>
  add("car_contributions", { car_id, party_id, amount: m(rupees), date: "2024-01-15" });

const spend = (car_id: string, party: string, category: string, rupees: number) =>
  add("car_expenses", {
    car_id,
    paid_by_party_id: party,
    category,
    amount: m(rupees),
    date: "2024-01-16",
    note: null,
  });

const share = (
  party_id: string,
  car_id: string,
  type: "profit_share" | "loss_share" | "confidential",
  rupees: number,
  date = "2024-02-15"
) =>
  add("ledger_entries", { party_id, car_id, type, amount: m(rupees), date, ref: null });

const markSold = (car_id: string) =>
  tx((t) => update(t, "cars", car_id, { status: "Sold" }, { bySale: true }));

/** What each party gets back from a sold car: money put in plus its share, in rupees. */
async function payouts(car_id: string, parties: string[]) {
  const total = async (collection: string, filter: Record<string, unknown>) => {
    const rows = await db.collection(collection).find(filter).toArray();
    return rows.reduce((sum, row) => sum + Number(row.amount), 0);
  };
  const result: number[] = [];
  for (const party_id of parties) {
    const paise =
      (await total("car_contributions", { car_id, party_id })) +
      (await total("car_expenses", { car_id, paid_by_party_id: party_id })) +
      (await total("ledger_entries", { car_id, party_id }));
    result.push(paise / 100);
  }
  return result;
}

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** W1: Ravi 5,00,000, Meena 1,00,000; KA-01 4,00,000 = company 2,00,000 + Ravi 2,00,000. */
async function w1() {
  await seedCapital();
  const ravi = await open("Ravi", 500000, { phone: "9999900001" });
  const meena = await open("Meena", 100000, { phone: "9999900002" });
  const ka01 = await car("KA-01", 400000);
  await fund(ka01, company, 200000);
  await fund(ka01, ravi, 200000);
  return { ravi, meena, ka01 };
}

/** W2: expenses 15,000 + 5,000; sold 5,00,000, profit 80,000, 40,000 each. */
async function w2() {
  const ids = await w1();
  await spend(ids.ka01, company, "repairs", 15000);
  await spend(ids.ka01, ids.ravi, "rto", 5000);
  await share(ids.ravi, ids.ka01, "profit_share", 40000);
  await share(company, ids.ka01, "profit_share", 40000);
  await markSold(ids.ka01);
  return ids;
}

// --- create and deposit -------------------------------------------------------

describe("create and deposit", () => {
  it("W1: a new investor with 5,00,000 has it all free", async () => {
    const id = await open("  Ravi ", 500000, { phone: "9999900001", notes: "friend" });

    expect(await investor({ db }, id)).toMatchObject({
      id,
      kind: "investor",
      name: "Ravi",
      phone: "9999900001",
      notes: "friend",
      deleted_at: null,
    });
    expect(await pos(id)).toEqual({
      party_id: id,
      party_name: "Ravi",
      deposited: 500000,
      withdrawn: 0,
      profit: 0,
      loss: 0,
      total_capital: 500000,
      in_cars: 0,
      free_balance: 500000,
      net_value: 500000,
      cash: 500000,
      bank: 0,
      holding_charge_returned: 0,
    });
    const rows = await ledger(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      type: "deposit",
      amount: r(500000),
      date: "2024-01-01",
      ref: "initial_deposit",
      car_id: null,
    });
  });

  it("no initial amount means no ledger row", async () => {
    const zero = await open("Zero", 0);
    const none = await tx((t) => create(t, { name: "None", date: "2024-01-01" }));
    expect(await count("ledger_entries")).toBe(0);
    for (const id of [zero, none]) {
      expect(await pos(id)).toMatchObject({ total_capital: 0, free_balance: 0 });
    }
    expect(await investor({ db }, none)).toMatchObject({ phone: null, notes: null });
  });

  it("a name is required", async () => {
    await expect(open("   ", 1000)).rejects.toThrow("investor name is required");
    expect(await count("parties", { kind: "investor" })).toBe(0);
    expect(await count("ledger_entries")).toBe(0);
  });

  it("an extra deposit of 50,000 makes 5,50,000; the note is the ref", async () => {
    const ravi = await open("Ravi", 500000);
    const id = await put(ravi, 50000, { note: "extra deposit" });
    const plain = await put(ravi, 1);
    expect(await pos(ravi)).toMatchObject({
      deposited: 550001,
      total_capital: 550001,
      free_balance: 550001,
    });
    const rows = await ledger(ravi);
    expect(rows[1]).toMatchObject({
      _id: id,
      type: "deposit",
      amount: r(50000),
      date: "2024-02-01",
      ref: "extra deposit",
    });
    expect(rows[2]).toMatchObject({ _id: plain, ref: "deposit" });
  });

  it("paise add exactly: 0.10 + 0.20 = 0.30", async () => {
    const ravi = await open("Ravi");
    await tx((t) => deposit(t, { party_id: ravi, amount: 10, date: "2024-02-01" }));
    await tx((t) => deposit(t, { party_id: ravi, amount: 20, date: "2024-02-01" }));
    expect(await pos(ravi)).toMatchObject({ total_capital: 0.3, free_balance: 0.3 });
    await tx((t) => withdraw(t, { party_id: ravi, amount: 30, date: "2024-03-01" }));
    expect(await pos(ravi)).toMatchObject({ total_capital: 0, free_balance: 0 });
  });

  it("amount must be positive, for investors only, and the date must exist", async () => {
    const ravi = await open("Ravi", 1000);
    for (const move of [put, take]) {
      await expect(move(ravi, 0)).rejects.toThrow("amount must be positive");
      await expect(move(ravi, -1)).rejects.toThrow("amount must be positive");
      await expect(move(UNKNOWN, 1)).rejects.toThrow("query returned no rows");
      await expect(move(ravi, 1, { date: "2024-02-30" })).rejects.toThrow(
        'date/time field value out of range: "2024-02-30"'
      );
    }
    await expect(put(company, 1)).rejects.toThrow("deposits are for investors only");
    await expect(take(company, 1)).rejects.toThrow("withdrawals are for investors only");
    expect(await count("ledger_entries")).toBe(1);
  });
});

// --- positions ----------------------------------------------------------------

describe("positions and free balances", () => {
  it("W1: 2,00,000 in KA-01 leaves Ravi 3,00,000 free; dropdown lists both", async () => {
    const { ravi, meena } = await w1();
    await open("Zero");

    expect(await pos(ravi)).toMatchObject({
      total_capital: 500000,
      in_cars: 200000,
      free_balance: 300000,
      net_value: 500000,
    });
    expect((await positions({ db })).map((p) => [p.party_name, p.free_balance])).toEqual([
      ["Meena", 100000],
      ["Ravi", 300000],
      ["Zero", 0],
    ]);
    expect(await freeBalances({ db })).toEqual([
      { party_id: meena, party_name: "Meena", free_balance: 100000, cash: 100000, bank: 0 },
      { party_id: ravi, party_name: "Ravi", free_balance: 300000, cash: 300000, bank: 0 },
    ]);
    expect((await positions({ db }))[1]).toEqual(await pos(ravi));
  });

  it("expenses on an unsold car count too; removed rows do not", async () => {
    const { ravi, ka01 } = await w1();
    const expense = await spend(ka01, ravi, "rto", 5000);
    expect(await pos(ravi)).toMatchObject({ in_cars: 205000, free_balance: 295000 });
    await tx((t) => update(t, "car_expenses", expense, { deleted_at: t.now }));
    expect(await pos(ravi)).toMatchObject({ in_cars: 200000, free_balance: 300000 });
  });

  it("the company, an unknown id and a removed investor have no position", async () => {
    const gone = await open("Gone", 100);
    await tx((t) => update(t, "parties", gone, { deleted_at: t.now }));
    for (const id of [company, UNKNOWN, gone]) {
      await expect(pos(id)).rejects.toThrow("query returned no rows");
      expect(await investor({ db }, id)).toBeNull();
    }
    expect(await positions({ db })).toEqual([]);
    expect(await freeBalances({ db })).toEqual([]);
  });
});

// --- withdrawals --------------------------------------------------------------

describe("withdrawals", () => {
  it("W8: after W2, 6,00,000 is blocked and 1,00,000 leaves 4,40,000", async () => {
    const { ravi, ka01 } = await w2();
    const paid = await payouts(ka01, [ravi, company]);
    expect(paid).toEqual([245000, 255000]);
    expect(sum(paid)).toBe(500000);
    expect(await pos(ravi)).toMatchObject({
      profit: 40000,
      total_capital: 540000,
      in_cars: 0,
      free_balance: 540000,
    });

    await expect(take(ravi, 600000)).rejects.toThrow(
      "withdrawal exceeds free balance (free: 540000.00)"
    );
    const id = await take(ravi, 100000);
    expect(await pos(ravi)).toMatchObject({
      deposited: 500000,
      withdrawn: 100000,
      profit: 40000,
      loss: 0,
      total_capital: 440000,
      free_balance: 440000,
      net_value: 440000,
    });
    expect((await ledger(ravi)).at(-1)).toMatchObject({
      _id: id,
      type: "withdrawal",
      amount: -r(100000),
      date: "2024-03-01",
      ref: "withdrawal",
    });
  });

  it("W8: money in an unsold car cannot be withdrawn", async () => {
    const { ravi } = await w2();
    const next = await car("KA-02", 200000);
    await fund(next, ravi, 200000);

    await expect(take(ravi, 340001)).rejects.toThrow(
      "withdrawal exceeds free balance (free: 340000.00)"
    );
    // The sale here is only ledger rows, with no return on a sale record: that money is bank.
    await take(ravi, 340000, { cash: r(95000), bank: r(245000) });
    expect(await pos(ravi)).toMatchObject({
      total_capital: 200000,
      in_cars: 200000,
      free_balance: 0,
    });
  });

  it("W8 (00009): deposit 50,000, withdraw 1,00,000, 3,00,000 is blocked", async () => {
    const { ravi } = await w1();
    await put(ravi, 50000, { note: "extra deposit" });
    expect(await pos(ravi)).toMatchObject({ total_capital: 550000, free_balance: 350000 });
    await take(ravi, 100000, { note: "withdrawal test" });
    expect(await pos(ravi)).toMatchObject({ total_capital: 450000, free_balance: 250000 });
    await expect(take(ravi, 300000)).rejects.toThrow(
      "withdrawal exceeds free balance (free: 250000.00)"
    );
    expect(await pos(ravi)).toMatchObject({ withdrawn: 100000, total_capital: 450000 });
  });

  it("W7: a negative free balance blocks withdrawal, not deposit", async () => {
    await seedCapital();
    const ravi = await open("Ravi", 500000);
    const carA = await car("A", 300000);
    await fund(carA, company, 100000);
    await fund(carA, ravi, 200000);
    const carB = await car("B", 300000);
    await fund(carB, ravi, 300000);
    expect(await pos(ravi)).toMatchObject({ free_balance: 0 });

    await share(ravi, carA, "loss_share", -250000);
    await markSold(carA);
    const paid = await payouts(carA, [company, ravi]);
    expect(paid).toEqual([100000, -50000]);
    expect(sum(paid)).toBe(50000);
    expect(await pos(ravi)).toMatchObject({
      loss: 250000,
      total_capital: 250000,
      in_cars: 300000,
      free_balance: -50000,
    });
    expect(await freeBalances({ db })).toEqual([]);
    await expect(take(ravi, 1)).rejects.toThrow(
      "withdrawal exceeds free balance (free: -50000.00)"
    );

    await put(ravi, 10000);
    expect(await pos(ravi)).toMatchObject({ total_capital: 260000, free_balance: -40000 });
  });

  it("parallel withdrawals: of two 4,00,000 from 5,00,000 only one passes", async () => {
    for (let i = 0; i < 20; i++) {
      const id = await open(`P${i}`, 500000);
      const results = await Promise.allSettled([take(id, 400000), take(id, 400000)]);

      expect(results.map((x) => x.status).sort()).toEqual(["fulfilled", "rejected"]);
      const lost = results.find((x) => x.status === "rejected") as PromiseRejectedResult;
      expect(lost.reason.message).toBe("withdrawal exceeds free balance (free: 100000.00)");
      expect(await count("ledger_entries", { party_id: id, type: "withdrawal" })).toBe(1);
      expect(await pos(id)).toMatchObject({ total_capital: 100000, free_balance: 100000 });
    }
  });

  it("parallel withdrawals: of five 1,50,000 from 5,00,000 exactly three pass", async () => {
    for (let i = 0; i < 10; i++) {
      const id = await open(`Q${i}`, 500000);
      const results = await Promise.allSettled([1, 2, 3, 4, 5].map(() => take(id, 150000)));

      expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(3);
      for (const x of results) {
        if (x.status === "rejected") {
          expect(x.reason.message).toBe("withdrawal exceeds free balance (free: 50000.00)");
        }
      }
      expect(await pos(id)).toMatchObject({ withdrawn: 450000, free_balance: 50000 });
    }
  });
});

// --- company capital ----------------------------------------------------------

describe("investor money and company capital", () => {
  it("C10: deposit, withdrawal and an investor-only sale log nothing", async () => {
    await seedCapital(1000000);
    const asha = await open("Asha", 500000);
    await take(asha, 100000);
    const tn10 = await car("TN-10", 300000);
    await fund(tn10, asha, 300000);
    await share(asha, tn10, "profit_share", 60000);
    await markSold(tn10);

    const paid = await payouts(tn10, [asha]);
    expect(paid).toEqual([360000]);
    expect(sum(paid)).toBe(360000);
    expect(await pos(asha)).toMatchObject({ total_capital: 460000, free_balance: 460000 });
    expect(await count("capital_entries")).toBe(1);
    expect(await capital.accounts({ db })).toEqual({ cash: 1000000, bank: 0, total: 1000000 });
  });

  it("B11: investor money with cash/bank values is stored and logs nothing", async () => {
    await seedCapital(1000000);
    const ravi = await open("Ravi");
    await put(ravi, 100000, { cash: r(60000), bank: r(40000) });
    await take(ravi, 50000, { cash: r(30000), bank: r(20000) });

    expect(await count("capital_entries")).toBe(1);
    expect(await capital.accounts({ db })).toEqual({ cash: 1000000, bank: 0, total: 1000000 });
    // Only the cash part is stored; bank is the rest.
    expect((await ledger(ravi)).map((row) => [row.amount, row.cash_amount])).toEqual([
      [r(100000), r(60000)],
      [-r(50000), -r(30000)],
    ]);
  });
});

// --- history ------------------------------------------------------------------

describe("history", () => {
  it("newest date first, then newest written; rupees and the car's reg no", async () => {
    const { ravi, meena, ka01 } = await w1();
    await share(ravi, ka01, "profit_share", 40000, "2024-02-15");
    await share(ravi, ka01, "confidential", 999, "2024-02-20");
    await put(ravi, 50000, { date: "2024-02-15", note: "extra" });
    await take(ravi, 100000);

    const rows = await history({ db }, ravi);
    expect(rows.map((e) => [e.date, e.type, e.amount, e.ref, e.cars])).toEqual([
      ["2024-03-01", "withdrawal", -100000, "withdrawal", null],
      ["2024-02-15", "deposit", 50000, "extra", null],
      ["2024-02-15", "profit_share", 40000, null, { reg_no: "KA-01" }],
      ["2024-01-01", "deposit", 500000, "initial_deposit", null],
    ]);
    expect(rows[0]).toMatchObject({ party_id: ravi, car_id: null, deleted_at: null });
    expect(rows[2].car_id).toBe(ka01);
    expect(typeof rows[0].id).toBe("string");
    expect(new Date(rows[0].created_at).toISOString()).toBe(rows[0].created_at);
    expect(await history({ db }, meena)).toHaveLength(1);
  });
});

// --- approved statements ------------------------------------------------------

const BLOCKED = "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date.";

const draftTo = (party_id: string, period_to: string) =>
  tx((t) => statements.create(t, { party_id, period_from: "2026-01-01", period_to }));

const approveIt = (id: string) => tx((t) => statements.approve(t, id));

describe("ST9: nothing is dated inside an approved statement", () => {
  beforeEach(() => {
    time = Date.parse("2026-03-05T06:00:00Z");
  });

  it("ST9: a deposit or withdrawal dated 31 Jan or earlier is refused, 1 Feb is not", async () => {
    const ravi = await open("Ravi", 500000);
    const meena = await open("Meena", 300000);
    const id = await draftTo(ravi, "2026-01-31");
    // A draft blocks nothing.
    await put(ravi, 1000, { date: "2026-01-31" });
    await approveIt(id);
    const before = await count("ledger_entries");

    for (const date of ["2026-01-31", "2026-01-01", "2025-12-31"]) {
      await expect(put(ravi, 1000, { date })).rejects.toThrow(BLOCKED);
      await expect(take(ravi, 1000, { date })).rejects.toThrow(BLOCKED);
    }
    expect(await count("ledger_entries")).toBe(before);

    await put(ravi, 1000, { date: "2026-02-01" });
    await take(ravi, 1000, { date: "2026-02-01" });
    // Another investor is not concerned.
    await put(meena, 1000, { date: "2026-01-31" });
    await take(meena, 1000, { date: "2026-01-31" });
    expect(await count("ledger_entries")).toBe(before + 4);
  });

  it("ST9: an approval racing a deposit or withdrawal lets nothing slip through", async () => {
    const ravi = await open("Ravi", 500000);
    for (let run = 0; run < 10; run++) {
      // A later end each run, so the date is after every statement approved before it.
      const day = `2026-01-${10 + run}`;
      const id = await draftTo(ravi, day);
      const move = run % 2 === 0 ? put : take;

      const [approval, movement] = await Promise.allSettled([
        approveIt(id),
        move(ravi, 1000, { date: day }),
      ]);

      expect(approval.status).toBe("fulfilled");
      if (movement.status === "rejected") {
        expect(movement.reason.message).toContain("is approved. Pick a later date.");
      }
      // Whatever was saved up to the period end is in the frozen closing figure.
      const rows = await db
        .collection("ledger_entries")
        .find({ party_id: ravi, date: { $lte: day } })
        .toArray();
      const statement = await db
        .collection<{ _id: string }>("statements")
        .findOne({ _id: id });
      expect(Number((statement as Record<string, unknown>).closing_total_capital)).toBe(
        rows.reduce((sum, row) => sum + Number(row.amount), 0)
      );
    }
  });
});
