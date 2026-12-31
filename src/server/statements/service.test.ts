/**
 * Investor statements and reports: worked examples W16 and the statement side of W9, frozen
 * lines and totals, what the list and detail pages load, and two approvals at once.
 * Ported from supabase/tests/00007 and 00012.
 *
 * pgTAP checks dropped, and what replaces them:
 * - RLS enabled and policies on statements / statement_lines (00007, 00012 T1-T2),
 *   create_statement blocked for a non-owner (00012 T24): auth/action.test.ts.
 * - audit trigger on statements: the audit case here.
 * - "function exists" checks (approve_statement, create_statement, investor_report,
 *   investor_balances, dashboard_summary) and "record_payout is dropped": typecheck;
 *   investor_balances is not ported.
 * - has_column opening/closing_total_capital: db/schema.test.ts.
 * - dashboard_summary has no confidential data (00007): dashboard tests, step 20.
 * - payout reduces the balance (00007): investors/service.test.ts (withdraw).
 * - clean slate, auth.users, app_owner, company party and capital seed rows: test/db.ts.
 * - the sale edit behind 00012 T12-T18 is step 13; here its two ledger rows are written
 *   through the gateway.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { position as companyPosition } from "../capital/position";
import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import { insert } from "../db/write";
import * as investors from "../investors/service";
import * as holding from "../holding-charges/service";
import { toDbPaise } from "../money";
import * as sales from "../sales/service";
import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import { approve, create, list, report, statementPage } from "./service";

const { db, client } = testDb();

/** Rupees -> paise. */
const r = (rupees: number) => Math.round(rupees * 100);

const UNKNOWN = "00000000-0000-0000-0000-000000000000";
const NOT_DRAFT = "statement not found or already approved";

const realNow = clock.now;
let time = 0;
let company = "";

/** The next transaction runs one second after this instant. */
const at = (instant: string) => void (time = Date.parse(instant));

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  at("2025-02-10T06:00:00Z");
  company = String((await db.collection("parties").findOne({ kind: "company" }))!._id);
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const investor = (name: string, rupees: number, date = "2025-01-01") =>
  tx((t) => investors.create(t, { name, initial: r(rupees), date }));

const deposit = (party_id: string, rupees: number, date: string) =>
  tx((t) => investors.deposit(t, { party_id, amount: r(rupees), date }));

const withdraw = (party_id: string, rupees: number, date: string) =>
  tx((t) => investors.withdraw(t, { party_id, amount: r(rupees), date }));

/** A deposit row dated inside an approved period, as saved before the service refused it. */
const late = (party_id: string, rupees: number, date: string) =>
  tx((t) =>
    insert(t, "ledger_entries", {
      party_id,
      car_id: null,
      type: "deposit",
      amount: toDbPaise(r(rupees)),
      cash_amount: toDbPaise(r(rupees)),
      date,
      ref: "deposit",
    })
  );

/** A ledger row as a sale edit writes it (step 13). */
const share = (party_id: string, car_id: string, rupees: number, date: string, ref: string) =>
  tx((t) =>
    insert(t, "ledger_entries", {
      party_id,
      car_id,
      type: "profit_share",
      amount: toDbPaise(r(rupees)),
      date,
      ref,
    })
  );

const draft = (party_id: string, period_from: string, period_to: string) =>
  tx((t) => create(t, { party_id, period_from, period_to }));

const approveIt = (id: string) => tx((t) => approve(t, id));

const reportOf = (party_id: string, period_from: string, period_to: string) =>
  report({ db }, { party_id, period_from, period_to });

const page = async (id: string) => (await statementPage({ db }, id))!;

/** [type, rupees, note] of the rows the detail page shows. */
const shown = async (id: string) =>
  (await page(id)).rows.map((row) => [row.type, row.amount, row.note]);

const count = (collection: string, filter = {}) =>
  db.collection(collection).countDocuments(filter);

const doc = (collection: string, _id: string) =>
  db.collection<{ _id: string }>(collection).findOne({ _id });

/** [date, type, amount paise, car_id, description] of the frozen lines. */
const linesOf = async (statement_id: string) =>
  (await db.collection("statement_lines").find({ statement_id }).toArray())
    .map((row) => [row.date, row.type, row.amount, row.car_id, row.description])
    .sort((a, b) => a[0].localeCompare(b[0]) || a[2] - b[2]);

const lockOf = async (collection: string, _id: string) =>
  ((await doc(collection, _id)) as { lock_v?: number } | null)?.lock_v ?? 0;

const newCar = async (reg_no: string, price: number, funding: [string, number][]) =>
  tx((t) =>
    cars.create(
      t,
      { reg_no, purchase_price: r(price), purchased_on: "2025-01-05" },
      funding.map(([party_id, rupees]) => ({ party_id, amount: r(rupees) }))
    )
  );

const spend = (car_id: string, paid_by_party_id: string, category: string, rupees: number) =>
  tx((t) =>
    cars.addExpense(t, {
      car_id,
      paid_by_party_id,
      category,
      amount: r(rupees),
      date: "2025-01-10",
    })
  );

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

/** W2 on the dates of 00012: cost 4,20,000, sold 20 January for 5,00,000, 40,000 each. */
async function january() {
  await tx((t) =>
    capital.deposit(t, {
      amount: r(10_000_000),
      date: "2025-01-01",
      source: "owner_funds",
    })
  );
  const ravi = await investor("Ravi", 500000);
  const car = await newCar("KA-01", 400000, [
    [company, 200000],
    [ravi, 200000],
  ]);
  await spend(car, company, "Repairs", 15000);
  await spend(car, ravi, "RTO", 5000);
  const sale = await tx((t) =>
    sales.record(t, {
      car_id: car,
      sale_price: r(500000),
      sold_on: "2025-01-20",
      buyer: "Buyer Jan",
      shares: [
        { party_id: ravi, amount: r(40000) },
        { party_id: company, amount: r(40000) },
      ],
    })
  );
  return { ravi, car, sale };
}

/** January approved, then the W9 edit to 30,000 dated today (10 February). */
async function edited() {
  const world = await january();
  const jan = await draft(world.ravi, "2025-01-01", "2025-01-31");
  await approveIt(jan);
  await share(world.ravi, world.car, -40000, "2025-02-10", world.sale);
  await share(world.ravi, world.car, 30000, "2025-02-10", world.sale);
  return { ...world, jan };
}

// --- create -------------------------------------------------------------------

describe("create", () => {
  it("saves a draft with no totals and no lines, and audits it", async () => {
    const ravi = await investor("Ravi", 500000);

    const id = await draft(ravi, "2025-01-01", "2025-01-31");

    expect(await doc("statements", id)).toMatchObject({
      party_id: ravi,
      period_from: "2025-01-01",
      period_to: "2025-01-31",
      status: "draft",
      file_path: null,
      approved_at: null,
      opening_total_capital: null,
      closing_total_capital: null,
      deleted_at: null,
    });
    expect(await count("statement_lines")).toBe(0);
    expect(await count("audit_log", { table_name: "statements", row_id: id })).toBe(1);
  });

  it("allows a period of one day and one that has not ended", async () => {
    const ravi = await investor("Ravi", 500000);

    await draft(ravi, "2025-01-01", "2025-01-01");
    await draft(ravi, "2025-01-01", "2030-12-31");

    expect(await count("statements", { status: "draft" })).toBe(2);
  });

  it("refuses a period that ends before it starts", async () => {
    const ravi = await investor("Ravi", 500000);

    await expect(draft(ravi, "2025-02-01", "2025-01-31")).rejects.toThrow(
      "period_to must be >= period_from"
    );
    expect(await count("statements")).toBe(0);
  });

  it("is for live investors only", async () => {
    const gone = await investor("Gone", 1000);
    await db
      .collection<{ _id: string }>("parties")
      .updateOne({ _id: gone }, { $set: { deleted_at: new Date() } });

    for (const party of [UNKNOWN, company, gone]) {
      await expect(draft(party, "2025-01-01", "2025-01-31")).rejects.toThrow(
        "investor not found"
      );
    }
    expect(await count("statements")).toBe(0);
  });
});

// --- approve ------------------------------------------------------------------

describe("approve", () => {
  it("freezes January: opening 0, closing 5,40,000, two lines", async () => {
    const { ravi, car } = await january();
    await expectPayouts(car, 500000, [
      [ravi, 245000],
      [company, 255000],
    ]);
    const id = await draft(ravi, "2025-01-01", "2025-01-31");

    const approved = await approveIt(id);

    expect(approved).toEqual({
      id,
      party_id: ravi,
      period_from: "2025-01-01",
      period_to: "2025-01-31",
      status: "approved",
      file_path: null,
      approved_at: new Date(time).toISOString(),
      opening_total_capital: 0,
      closing_total_capital: 540000,
      created_at: expect.any(String),
      deleted_at: null,
    });
    expect(await doc("statements", id)).toMatchObject({
      status: "approved",
      approved_at: new Date(time),
      opening_total_capital: 0,
      closing_total_capital: r(540000),
    });
    // The description is the car's reg no, or the ledger ref where there is no car.
    expect(await linesOf(id)).toEqual([
      ["2025-01-01", "deposit", r(500000), null, "initial_deposit"],
      ["2025-01-20", "profit_share", r(40000), car, "KA-01"],
    ]);
    expect(await count("audit_log", { table_name: "statements", row_id: id })).toBe(2);
  });

  it("W9: the later edit leaves January alone; the next statement closes 5,30,000", async () => {
    const { ravi, car, jan } = await edited();

    expect(await doc("statements", jan)).toMatchObject({
      opening_total_capital: 0,
      closing_total_capital: r(540000),
    });
    expect(await count("statement_lines", { statement_id: jan })).toBe(2);

    const next = await draft(ravi, "2025-02-01", "2025-02-10");
    at("2025-02-11T06:00:00Z");
    expect(await approveIt(next)).toMatchObject({
      opening_total_capital: 540000,
      closing_total_capital: 530000,
    });
    expect(await linesOf(next)).toEqual([
      ["2025-02-10", "profit_share", r(-40000), car, "KA-01"],
      ["2025-02-10", "profit_share", r(30000), car, "KA-01"],
    ]);
  });

  it("keeps lines and totals when a row is later dated inside the period", async () => {
    const { ravi } = await january();
    const id = await draft(ravi, "2025-01-01", "2025-01-31");
    await approveIt(id);
    const before = await page(id);
    const lines = await linesOf(id);

    // Rows from before such dates were refused: the approved statement must not change.
    await late(ravi, 1000, "2025-01-25");
    await late(ravi, 2000, "2024-12-01");

    expect(await page(id)).toEqual(before);
    expect(await linesOf(id)).toEqual(lines);
  });

  it("freezes paise and only live rows of this investor inside the period", async () => {
    const ravi = await investor("Ravi", 100, "2024-12-31");
    await investor("Meena", 700, "2025-01-15");
    await deposit(ravi, 0.1, "2025-01-01");
    await deposit(ravi, 0.2, "2025-01-31");
    const removed = await deposit(ravi, 999, "2025-01-15");
    await db
      .collection<{ _id: string }>("ledger_entries")
      .updateOne({ _id: removed }, { $set: { deleted_at: new Date() } });
    await deposit(ravi, 50, "2025-02-01");

    const id = await draft(ravi, "2025-01-01", "2025-01-31");

    expect(await approveIt(id)).toMatchObject({
      opening_total_capital: 100,
      closing_total_capital: 100.3,
    });
    expect((await linesOf(id)).map((line) => line[2])).toEqual([10, 20]);
  });

  it("approves an empty period: opening carries to closing", async () => {
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2025-01-02", "2025-01-31");

    expect(await approveIt(id)).toMatchObject({
      opening_total_capital: 500000,
      closing_total_capital: 500000,
    });
    expect(await count("statement_lines")).toBe(0);
  });

  it("refuses an unknown, removed or approved statement", async () => {
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2025-01-01", "2025-01-31");
    await approveIt(id);
    const removed = await draft(ravi, "2025-01-01", "2025-01-31");
    await db
      .collection<{ _id: string }>("statements")
      .updateOne({ _id: removed }, { $set: { deleted_at: new Date() } });
    const approvedAt = (await doc("statements", id))!;

    for (const statement of [UNKNOWN, removed, id]) {
      await expect(approveIt(statement)).rejects.toThrow(NOT_DRAFT);
    }
    expect(await doc("statements", id)).toEqual(approvedAt);
    expect(await count("statement_lines")).toBe(1);
  });

  it("W16: a period ending after today is blocked and stays a draft", async () => {
    at("2026-12-22T06:00:00Z");
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2026-01-01", "2026-12-31");

    await expect(approveIt(id)).rejects.toThrow(
      "This statement period ends on 31 Dec 2026. Approve it after that date."
    );
    expect(await doc("statements", id)).toMatchObject({
      status: "draft",
      approved_at: null,
      opening_total_capital: null,
      closing_total_capital: null,
    });
    expect(await count("statement_lines")).toBe(0);
  });

  it("W16: today is the date in India, and a period ending today is refused", async () => {
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2026-01-01", "2026-12-31");

    at("2026-12-31T18:00:00Z"); // 31 December, 23:30 in India
    await expect(approveIt(id)).rejects.toThrow("This statement period ends on 31 Dec 2026.");

    at("2026-12-31T19:00:00Z"); // 1 January, 00:30 in India
    expect((await approveIt(id)).status).toBe("approved");
  });

  it("locks the investor and not company capital", async () => {
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2025-01-01", "2025-01-31");
    const party = await lockOf("parties", ravi);
    const capitalLock = await lockOf("locks", "company_capital");

    await approveIt(id);

    expect(await lockOf("parties", ravi)).toBeGreaterThan(party);
    expect(await lockOf("locks", "company_capital")).toBe(capitalLock);
  });

  it("two approvals at once: one saves, the lines are frozen once", async () => {
    const ravi = await investor("Ravi", 500000);
    for (let run = 0; run < 10; run++) {
      const id = await draft(ravi, "2025-01-01", "2025-01-31");

      const results = await Promise.allSettled([approveIt(id), approveIt(id)]);

      expect(results.map((result) => result.status).sort()).toEqual([
        "fulfilled",
        "rejected",
      ]);
      const refused = results.find((result) => result.status === "rejected")!;
      expect((refused as PromiseRejectedResult).reason.message).toBe(NOT_DRAFT);
      expect(await count("statement_lines", { statement_id: id })).toBe(1);
      expect(await count("audit_log", { table_name: "statements", row_id: id })).toBe(2);
      expect(await doc("statements", id)).toMatchObject({
        closing_total_capital: r(500000),
      });
    }
  });

  it("approval racing a withdrawal keeps closing = opening + lines", async () => {
    const ravi = await investor("Ravi", 500000);
    let taken = 0;
    for (let run = 0; run < 10; run++) {
      // A later end each run, so the withdrawal is dated after every approved statement.
      const day = `2025-01-${10 + run}`;
      const id = await draft(ravi, "2025-01-01", day);

      const [approval, movement] = await Promise.allSettled([
        approveIt(id),
        withdraw(ravi, 1000, day),
      ]);

      expect(approval.status).toBe("fulfilled");
      if (movement.status === "fulfilled") taken += 1000;
      else expect(movement.reason.message).toContain("is approved. Pick a later date.");
      const statement = (await doc("statements", id)) as unknown as {
        opening_total_capital: number;
        closing_total_capital: number;
      };
      const frozen = (await linesOf(id)).reduce((sum, line) => sum + line[2], 0);
      expect(statement.closing_total_capital).toBe(statement.opening_total_capital + frozen);
      // A withdrawal that was saved is in the frozen figures.
      expect(statement.closing_total_capital).toBe(r(500000 - taken));
    }
  });
});

// --- transfers ----------------------------------------------------------------

describe("transfers", () => {
  it("IC6: a transfer is on neither a draft nor an approved statement", async () => {
    const ravi = await investor("Ravi", 500000);
    await tx((t) =>
      investors.transfer(t, {
        party_id: ravi,
        amount: r(100000),
        date: "2025-01-15",
        from: "cash",
      })
    );
    const rows = [["deposit", 500000, "Initial investment"]];

    const id = await draft(ravi, "2025-01-01", "2025-01-31");
    expect(await shown(id)).toEqual(rows);
    await approveIt(id);

    expect(await shown(id)).toEqual(rows);
    expect(await linesOf(id)).toEqual([
      ["2025-01-01", "deposit", r(500000), null, "initial_deposit"],
    ]);
    const data = await page(id);
    expect([data.opening, data.closing]).toEqual([0, 500000]);
  });
});

// --- report -------------------------------------------------------------------

describe("report", () => {
  it("January: opening 0, deposited 5,00,000, profit 40,000, closing 5,40,000", async () => {
    const { ravi } = await january();

    expect(await reportOf(ravi, "2025-01-01", "2025-01-31")).toEqual({
      party_name: "Ravi",
      period_from: "2025-01-01",
      period_to: "2025-01-31",
      opening_total_capital: 0,
      deposited: 500000,
      withdrawn: 0,
      profit: 40000,
      loss: 0,
      closing_total_capital: 540000,
      in_cars: 0,
      free_balance: 540000,
      car_results: [
        { reg_no: "KA-01", make: null, model: null, type: "profit_share", amount: 40000 },
      ],
    });
  });

  it("W9: January keeps profit 40,000; the edit shows in February", async () => {
    const { ravi } = await edited();

    expect(await reportOf(ravi, "2025-01-01", "2025-01-31")).toMatchObject({
      profit: 40000,
      closing_total_capital: 540000,
    });
    expect(await reportOf(ravi, "2025-02-01", "2025-02-10")).toMatchObject({
      opening_total_capital: 540000,
      deposited: 0,
      profit: -10000,
      closing_total_capital: 530000,
    });
    expect(await reportOf(ravi, "2025-01-01", "2025-02-10")).toMatchObject({
      opening_total_capital: 0,
      profit: 30000,
      closing_total_capital: 530000,
      in_cars: 0,
      free_balance: 530000,
      car_results: [expect.objectContaining({ reg_no: "KA-01", amount: 30000 })],
    });
  });

  it("shows withdrawn and loss as positive amounts", async () => {
    await tx((t) =>
      capital.deposit(t, { amount: r(1_000_000), date: "2025-01-01", source: "owner_funds" })
    );
    const ravi = await investor("Ravi", 500000);
    const car = await newCar("KA-05", 420000, [
      [company, 210000],
      [ravi, 210000],
    ]);
    await tx((t) =>
      sales.record(t, {
        car_id: car,
        sale_price: r(390000),
        sold_on: "2025-01-20",
        shares: [
          { party_id: ravi, amount: r(15000) },
          { party_id: company, amount: r(15000) },
        ],
      })
    );
    await withdraw(ravi, 100000, "2025-01-25");
    await expectPayouts(car, 390000, [
      [ravi, 195000],
      [company, 195000],
    ]);

    expect(await reportOf(ravi, "2025-01-01", "2025-01-31")).toMatchObject({
      deposited: 500000,
      withdrawn: 100000,
      profit: 0,
      loss: 15000,
      closing_total_capital: 385000,
      free_balance: 385000,
      car_results: [expect.objectContaining({ type: "loss_share", amount: -15000 })],
    });
  });

  it("counts money in cars not sold by the end of the period", async () => {
    const { ravi } = await january();
    const car = await newCar("KA-09", 100000, [[ravi, 100000]]);
    await spend(car, ravi, "RTO", 2500.5);

    // KA-01 was sold on 20 January, after a period ending on the 19th.
    expect(await reportOf(ravi, "2025-01-01", "2025-01-19")).toMatchObject({
      closing_total_capital: 500000,
      in_cars: 307500.5,
      free_balance: 192499.5,
    });
    expect(await reportOf(ravi, "2025-01-01", "2025-01-20")).toMatchObject({
      closing_total_capital: 540000,
      in_cars: 102500.5,
      free_balance: 437499.5,
    });
  });

  it("leaves out confidential profit", async () => {
    const { ravi } = await january();
    const before = await reportOf(ravi, "2025-01-01", "2025-01-31");

    await db
      .collection<{ _id: string }>("confidential_profits")
      .insertOne(goodRows.confidential_profits() as { _id: string });

    expect(await reportOf(ravi, "2025-01-01", "2025-01-31")).toEqual(before);
  });

  it("is for investors only", async () => {
    for (const party of [UNKNOWN, company]) {
      await expect(reportOf(party, "2025-01-01", "2025-01-31")).rejects.toThrow(
        "query returned no rows"
      );
    }
  });
});

// --- pages --------------------------------------------------------------------

describe("pages", () => {
  it("list: newest first, stored closing when approved, live closing for a draft", async () => {
    const { ravi, jan } = await edited();
    const next = await draft(ravi, "2025-02-01", "2025-02-10");
    const removed = await draft(ravi, "2025-02-01", "2025-02-10");
    await db
      .collection<{ _id: string }>("statements")
      .updateOne({ _id: removed }, { $set: { deleted_at: new Date() } });
    await late(ravi, 1000, "2025-01-25");

    expect(await list({ db }, ravi)).toEqual([
      expect.objectContaining({
        id: next,
        investor: "Ravi",
        status: "draft",
        closing_total_capital: null,
        closing: 531000,
      }),
      expect.objectContaining({
        id: jan,
        investor: "Ravi",
        status: "approved",
        closing_total_capital: 540000,
        closing: 540000,
      }),
    ]);
  });

  it("list: only the named investor's statements", async () => {
    const ravi = await investor("Ravi", 500000);
    const meena = await investor("Meena", 300000);
    const asha = await investor("Asha", 200000);
    const hers = await draft(meena, "2025-01-01", "2025-01-31");
    const his = await draft(ravi, "2025-01-01", "2025-01-31");

    const ids = async (party_id: string) => (await list({ db }, party_id)).map((row) => row.id);
    expect(await ids(ravi)).toEqual([his]);
    expect(await ids(meena)).toEqual([hers]);
    expect(await ids(asha)).toEqual([]);
    expect(await ids(UNKNOWN)).toEqual([]);
  });

  it("detail of a draft: live rows with totals from the report", async () => {
    const { ravi } = await january();
    const id = await draft(ravi, "2025-01-01", "2025-01-31");

    const data = await page(id);

    expect(data.statement).toMatchObject({ id, status: "draft", approved_at: null });
    expect(data.party).toEqual(await investors.investor({ db }, ravi));
    expect([data.opening, data.closing]).toEqual([0, 540000]);
    expect(await shown(id)).toEqual([
      ["deposit", 500000, "Initial investment"],
      ["profit_share", 40000, "KA-01"],
    ]);

    await deposit(ravi, 1000, "2025-01-31");
    expect((await page(id)).closing).toBe(541000);
    expect(await shown(id)).toHaveLength(3);
  });

  it("detail keeps the order of rows of one date, before and after approval", async () => {
    const ravi = await investor("Ravi", 100);
    await deposit(ravi, 300, "2025-01-01");
    await withdraw(ravi, 350, "2025-01-01");
    await deposit(ravi, 20, "2025-01-01");
    const id = await draft(ravi, "2025-01-01", "2025-01-31");
    const rows = [
      ["deposit", 100, "Initial investment"],
      ["deposit", 300, null],
      ["withdrawal", -350, null],
      ["deposit", 20, null],
    ];

    expect(await shown(id)).toEqual(rows);
    await approveIt(id);
    expect(await shown(id)).toEqual(rows);
  });

  it("detail of an approved statement: stored totals and the frozen rows", async () => {
    const { jan } = await edited();

    const data = await page(jan);

    expect(data.statement).toMatchObject({ id: jan, status: "approved" });
    expect([data.opening, data.closing]).toEqual([0, 540000]);
    expect(data.rows).toEqual([
      {
        id: expect.any(String),
        date: "2025-01-01",
        type: "deposit",
        amount: 500000,
        note: "Initial investment",
      },
      {
        id: expect.any(String),
        date: "2025-01-20",
        type: "profit_share",
        amount: 40000,
        note: "KA-01",
      },
    ]);
  });

  it("detail: null for an unknown or removed statement", async () => {
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2025-01-01", "2025-01-31");
    await db
      .collection<{ _id: string }>("statements")
      .updateOne({ _id: id }, { $set: { deleted_at: new Date() } });

    expect(await statementPage({ db }, id)).toBeNull();
    expect(await statementPage({ db }, UNKNOWN)).toBeNull();
  });
});

// --- the new investor statement: ST1-ST8 ---------------------------------------

type Report = NonNullable<Awaited<ReturnType<typeof page>>["report"]>;
type CarLine = Report["cars"][number];

/** The car lines carry no promised order. */
const byReg = (lines: CarLine[]) =>
  [...lines].sort((a, b) => String(a.reg_no).localeCompare(String(b.reg_no)));

const reportOn = async (id: string): Promise<Report> => {
  const data = (await page(id)).report!;
  return { ...data, cars: byReg(data.cars) };
};

const line = (
  car_id: string,
  reg_no: string,
  state: CarLine["state"],
  sold_on: string | null,
  invested: number | null,
  profit: number | null
) => ({
  car_id,
  name: expect.stringContaining("Maruti Swift"),
  reg_no,
  state,
  sold_on,
  invested,
  profit,
});

const swift = (reg_no: string, price: number, date: string, funding: [string, number][]) =>
  tx((t) =>
    cars.create(
      t,
      {
        reg_no,
        make: "Maruti",
        model: "Swift",
        purchase_price: r(price),
        purchased_on: date,
      },
      funding.map(([party_id, rupees]) => ({ party_id, amount: r(rupees) }))
    )
  );

const pay = (car_id: string, paid_by_party_id: string, rupees: number, date: string) =>
  tx((t) =>
    cars.addExpense(t, {
      car_id,
      paid_by_party_id,
      category: "repair",
      amount: r(rupees),
      date,
    })
  );

const sell = (
  car_id: string,
  sale_price: number,
  sold_on: string,
  shares: [string, number][]
) =>
  tx((t) =>
    sales.record(t, {
      car_id,
      sale_price: r(sale_price),
      sold_on,
      shares: shares.map(([party_id, rupees]) => ({ party_id, amount: r(rupees) })),
    })
  );

const resell = (car_id: string, sold_on: string, ravi: string, his: number, ours: number) =>
  tx((t) =>
    sales.edit(t, {
      car_id,
      sale_price: r(500000),
      sold_on,
      shares: [
        { party_id: ravi, amount: r(his) },
        { party_id: company, amount: r(ours) },
      ],
    })
  );

/** What must not change when a sale only moves: the balances today. */
const standing = async (ravi: string) => ({
  investor: await investors.position({ db }, ravi),
  company: await companyPosition({ db }),
});

/** Ledger net of one sale by date, the dates that net to zero left out. */
async function netByDate(ref: string) {
  const net: Record<string, number> = {};
  for (const row of await db.collection("ledger_entries").find({ ref }).toArray()) {
    net[row.date] = (net[row.date] ?? 0) + row.amount;
  }
  return Object.fromEntries(Object.entries(net).filter(([, amount]) => amount !== 0));
}

/** The story of "Statements" in docs/worked-examples.md, up to 31 January 2026. */
async function statementJanuary() {
  at("2026-03-05T06:00:00Z");
  await tx((t) =>
    capital.deposit(t, { amount: r(2000000), date: "2026-01-01", source: "owner_funds" })
  );
  const ravi = await investor("Ravi", 500000, "2026-01-01");
  const ka = await swift("KA-01", 400000, "2026-01-05", [
    [company, 200000],
    [ravi, 200000],
  ]);
  await pay(ka, company, 15000, "2026-01-10");
  await pay(ka, ravi, 5000, "2026-01-10");
  const kaSale = await sell(ka, 500000, "2026-01-20", [
    [ravi, 40000],
    [company, 40000],
  ]);
  const mh = await swift("MH-02", 300000, "2026-01-25", [
    [company, 100000],
    [ravi, 200000],
  ]);
  await withdraw(ravi, 50000, "2026-01-28");
  return { ravi, ka, mh, kaSale };
}

async function february(world: { ravi: string; mh: string }) {
  await pay(world.mh, world.ravi, 10000, "2026-02-03");
  await sell(world.mh, 290000, "2026-02-18", [
    [world.ravi, 12000],
    [company, 8000],
  ]);
}

async function statementStory() {
  const world = await statementJanuary();
  await february(world);
  await expectPayouts(world.ka, 500000, [
    [world.ravi, 245000],
    [company, 255000],
  ]);
  await expectPayouts(world.mh, 290000, [
    [world.ravi, 198000],
    [company, 92000],
  ]);
  return world;
}

const jan = (ravi: string) => draft(ravi, "2026-01-01", "2026-01-31");
const feb = (ravi: string) => draft(ravi, "2026-02-01", "2026-02-28");
const mar = (ravi: string) => draft(ravi, "2026-03-01", "2026-03-31");

const st1 = (world: { ka: string; mh: string }): Report => ({
  cars: [
    line(world.ka, "KA-01", "sold", "2026-01-20", 205000, 40000),
    line(world.mh, "MH-02", "in_stock", null, 200000, null),
  ],
  invested: 405000,
  returns: 245000,
  profit: 40000,
  opening: 0,
  deposited: 500000,
  withdrawn: 50000,
  holding_returned: 0,
  closing: 490000,
  in_cars: 200000,
  free_balance: 290000,
});

describe("investor statement report", () => {
  it("ST1: January read in March: KA-01 sold, MH-02 in stock, draft and approved", async () => {
    const world = await statementStory();
    const id = await jan(world.ravi);

    expect(await reportOn(id)).toEqual(st1(world));
    await approveIt(id);
    expect(await reportOn(id)).toEqual(st1(world));
    const data = await page(id);
    expect([data.opening, data.closing]).toEqual([0, 490000]);
  });

  it("ST2: February: only MH-02, sold at a loss of 12,000", async () => {
    const world = await statementStory();
    const id = await feb(world.ravi);
    const expected: Report = {
      cars: [line(world.mh, "MH-02", "sold", "2026-02-18", 210000, -12000)],
      invested: 210000,
      returns: 198000,
      profit: -12000,
      opening: 490000,
      deposited: 0,
      withdrawn: 0,
      holding_returned: 0,
      closing: 478000,
      in_cars: 0,
      free_balance: 478000,
    };

    expect(await reportOn(id)).toEqual(expected);
    await approveIt(id);
    expect(await reportOn(id)).toEqual(expected);
  });

  it("ST3: the year 2026: both sold, profit 28,000", async () => {
    const world = await statementStory();
    const id = await draft(world.ravi, "2026-01-01", "2026-12-31");

    expect(await reportOn(id)).toEqual({
      cars: [
        line(world.ka, "KA-01", "sold", "2026-01-20", 205000, 40000),
        line(world.mh, "MH-02", "sold", "2026-02-18", 210000, -12000),
      ],
      invested: 415000,
      returns: 443000,
      profit: 28000,
      opening: 0,
      deposited: 500000,
      withdrawn: 50000,
      holding_returned: 0,
      closing: 478000,
      in_cars: 0,
      free_balance: 478000,
    });
  });

  it("ST4: a sale edited after approval leaves January; March shows -10,000", async () => {
    const world = await statementStory();
    const january = await jan(world.ravi);
    await approveIt(january);
    const before = await page(january);

    at("2026-03-10T06:00:00Z");
    await resell(world.ka, "2026-01-20", world.ravi, 30000, 50000);
    await expectPayouts(world.ka, 500000, [
      [world.ravi, 235000],
      [company, 265000],
    ]);

    expect(await page(january)).toEqual(before);
    expect(await reportOn(january)).toEqual(st1(world));

    const march = await mar(world.ravi);
    const expected: Report = {
      cars: [line(world.ka, "KA-01", "adjusted", "2026-01-20", null, -10000)],
      invested: 0,
      returns: -10000,
      profit: -10000,
      opening: 478000,
      deposited: 0,
      withdrawn: 0,
      holding_returned: 0,
      closing: 468000,
      in_cars: 0,
      free_balance: 468000,
    };
    expect(await reportOn(march)).toEqual(expected);
    at("2026-04-01T06:00:00Z");
    await approveIt(march);
    expect(await reportOn(march)).toEqual(expected);
  });

  it("ST4: a sale edited within its month nets to one figure per car", async () => {
    const world = await statementJanuary();
    at("2026-03-05T07:00:00Z");
    await resell(world.ka, "2026-01-20", world.ravi, 30000, 50000);
    await expectPayouts(world.ka, 500000, [
      [world.ravi, 235000],
      [company, 265000],
    ]);

    const data = await reportOn(await jan(world.ravi));

    expect(data.cars).toEqual([
      line(world.ka, "KA-01", "sold", "2026-01-20", 205000, 30000),
      line(world.mh, "MH-02", "in_stock", null, 200000, null),
    ]);
    expect(data).toMatchObject({ returns: 235000, profit: 30000, closing: 480000 });
  });

  it("ST11: moved to a later month: January in stock with profit 0, February sold", async () => {
    const world = await statementJanuary();
    const before = await standing(world.ravi);

    await resell(world.ka, "2026-02-05", world.ravi, 40000, 40000);

    await expectPayouts(world.ka, 500000, [
      [world.ravi, 245000],
      [company, 255000],
    ]);
    const january = await reportOn(await jan(world.ravi));
    expect(january.cars).toEqual([
      line(world.ka, "KA-01", "in_stock", null, 205000, null),
      line(world.mh, "MH-02", "in_stock", null, 200000, null),
    ]);
    expect(january).toMatchObject({
      returns: 0,
      profit: 0,
      closing: 450000,
      in_cars: 405000,
      free_balance: 45000,
    });
    const next = await reportOn(await feb(world.ravi));
    expect(next.cars).toEqual([
      line(world.ka, "KA-01", "sold", "2026-02-05", 205000, 40000),
      line(world.mh, "MH-02", "in_stock", null, 200000, null),
    ]);
    expect(next).toMatchObject({ returns: 245000, profit: 40000, opening: 450000, closing: 490000 });
    expect(await standing(world.ravi)).toEqual(before);
  });

  it("ST11: a share change in the same edit is all on the new date", async () => {
    const world = await statementJanuary();

    await resell(world.ka, "2026-02-05", world.ravi, 30000, 50000);

    expect(await netByDate(world.kaSale)).toEqual({
      "2026-02-05": r(80000),
    });
    expect(await reportOn(await jan(world.ravi))).toMatchObject({ profit: 0, closing: 450000 });
    expect(await reportOn(await feb(world.ravi))).toMatchObject({
      returns: 235000,
      profit: 30000,
      closing: 480000,
    });
  });

  it("ST11: a loss moved to an earlier month; February has no MH-02 line", async () => {
    const world = await statementStory();
    const before = await standing(world.ravi);

    await tx((t) =>
      sales.edit(t, {
        car_id: world.mh,
        sale_price: r(290000),
        sold_on: "2026-01-30",
        shares: [
          { party_id: world.ravi, amount: r(12000) },
          { party_id: company, amount: r(8000) },
        ],
      })
    );

    const january = await reportOn(await jan(world.ravi));
    expect(january.cars).toEqual([
      line(world.ka, "KA-01", "sold", "2026-01-20", 205000, 40000),
      line(world.mh, "MH-02", "sold", "2026-01-30", 210000, -12000),
    ]);
    expect(january).toMatchObject({ returns: 443000, profit: 28000, closing: 478000 });
    const next = await reportOn(await feb(world.ravi));
    expect(next).toMatchObject({ cars: [], profit: 0, opening: 478000, closing: 478000 });
    expect(await standing(world.ravi)).toEqual(before);
  });

  it("ST11: a sale moved away and back leaves every figure as it was", async () => {
    const world = await statementJanuary();
    const before = await standing(world.ravi);

    await resell(world.ka, "2026-02-05", world.ravi, 40000, 40000);
    await resell(world.ka, "2026-01-20", world.ravi, 40000, 40000);

    expect(await netByDate(world.kaSale)).toEqual({ "2026-01-20": r(80000) });
    expect(await reportOn(await jan(world.ravi))).toEqual(st1(world));
    expect(await reportOn(await feb(world.ravi))).toMatchObject({ profit: 0, returns: 0 });
    expect(await standing(world.ravi)).toEqual(before);
  });

  it("ST12: a share still dated in an approved month stops the move", async () => {
    const world = await statementJanuary();
    await approveIt(await jan(world.ravi));
    // As older code left it: a new sale date, with the share still in January.
    await db
      .collection<{ _id: string }>("car_sales")
      .updateOne({ _id: world.kaSale }, { $set: { sold_on: "2026-02-05" } });

    await expect(resell(world.ka, "2026-02-10", world.ravi, 40000, 40000)).rejects.toThrow(
      "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date."
    );
  });

  it("ST12: January approved: a sale cannot move out of it or into it", async () => {
    const world = await statementStory();
    await approveIt(await jan(world.ravi));
    const saved = () =>
      Promise.all(
        ["ledger_entries", "capital_entries", "car_sales", "car_sale_shares"].map((name) =>
          db.collection(name).find().sort({ _id: 1 }).toArray()
        )
      );
    const before = await saved();
    const refused = "Ravi's statement up to 31 Jan 2026 is approved. Pick a later date.";

    await expect(resell(world.ka, "2026-02-05", world.ravi, 40000, 40000)).rejects.toThrow(
      refused
    );
    await expect(
      tx((t) =>
        sales.edit(t, {
          car_id: world.mh,
          sale_price: r(290000),
          sold_on: "2026-01-30",
          shares: [
            { party_id: world.ravi, amount: r(12000) },
            { party_id: company, amount: r(8000) },
          ],
        })
      )
    ).rejects.toThrow(refused);
    expect(await saved()).toEqual(before);
  });

  it("ST10: December 2026 is refused on 31 Dec and approved on 1 Jan 2027", async () => {
    at("2026-12-20T06:00:00Z");
    const ravi = await investor("Ravi", 500000, "2026-01-01");
    const id = await draft(ravi, "2026-12-01", "2026-12-31");

    at("2026-12-31T06:00:00Z");
    await expect(approveIt(id)).rejects.toThrow(
      "This statement period ends on 31 Dec 2026. Approve it after that date."
    );
    at("2027-01-01T06:00:00Z");
    expect((await approveIt(id)).status).toBe("approved");
  });

  it("ST5: a contribution changed after approval leaves January at 2,00,000", async () => {
    const world = await statementJanuary();
    at("2026-02-01T06:00:00Z");
    const january = await jan(world.ravi);
    await approveIt(january);
    const row = (await db
      .collection("car_contributions")
      .findOne({ car_id: world.mh, party_id: world.ravi }))!;

    await tx((t) => cars.updateContribution(t, { id: String(row._id), amount: r(205000) }));

    expect(await reportOn(january)).toEqual(st1(world));
    // A draft made now is live.
    expect((await reportOn(await jan(world.ravi))).cars[1].invested).toBe(205000);
  });

  it("ST5: a removed contribution leaves January; a new draft has no MH-02 line", async () => {
    const world = await statementJanuary();
    at("2026-02-01T06:00:00Z");
    const january = await jan(world.ravi);
    await approveIt(january);
    const row = (await db
      .collection("car_contributions")
      .findOne({ car_id: world.mh, party_id: world.ravi }))!;

    await tx((t) => cars.removeContribution(t, String(row._id)));

    expect(await reportOn(january)).toEqual(st1(world));
    expect(await reportOn(await jan(world.ravi))).toEqual({
      ...st1(world),
      cars: [st1(world).cars[0]],
      invested: 205000,
      in_cars: 0,
      free_balance: 490000,
    });
  });

  it("ST5: a removed expense counts nowhere", async () => {
    const world = await statementJanuary();
    const expense = await pay(world.mh, world.ravi, 7000, "2026-01-30");
    await tx((t) => cars.removeExpense(t, expense));

    expect(await reportOn(await jan(world.ravi))).toEqual(st1(world));
  });

  it("ST5: approval stores the snapshot in paise", async () => {
    const world = await statementJanuary();
    const id = await jan(world.ravi);

    await approveIt(id);

    const { snapshot } = (await doc("statements", id)) as unknown as {
      snapshot: { cars: { reg_no: string }[] };
    };
    const stored = (
      car_id: string,
      reg_no: string,
      state: string,
      sold_on: string | null,
      invested: number,
      profit: number | null
    ) => ({ ...line(car_id, reg_no, state as CarLine["state"], sold_on, invested, profit) });
    expect({
      ...snapshot,
      cars: [...snapshot.cars].sort((a, b) => a.reg_no.localeCompare(b.reg_no)),
    }).toEqual({
      deposited: r(500000),
      withdrawn: r(50000),
      profit: r(40000),
      holding_returned: 0,
      in_cars: r(200000),
      cars: [
        stored(world.ka, "KA-01", "sold", "2026-01-20", r(205000), r(40000)),
        stored(world.mh, "MH-02", "in_stock", null, r(200000), null),
      ],
    });
  });

  it("ST5: approval racing a contribution freezes a whole state", async () => {
    const world = await statementJanuary();
    let before = 200000;
    for (let run = 0; run < 10; run++) {
      const id = await jan(world.ravi);

      await Promise.all([
        approveIt(id),
        tx((t) =>
          cars.addContribution(t, {
            car_id: world.mh,
            party_id: world.ravi,
            amount: r(1000),
            date: "2026-01-31",
          })
        ),
      ]);

      const data = await reportOn(id);
      // With or without this run's 1,000, and every figure agrees.
      expect([before, before + 1000]).toContain(data.in_cars);
      expect(data.cars[1].invested).toBe(data.in_cars);
      expect(data.invested).toBe(205000 + data.in_cars);
      expect(data.free_balance).toBe(490000 - data.in_cars);
      before += 1000;
    }
  });

  it("ST1: the report has only this investor's money and share", async () => {
    const world = await statementJanuary();
    const meena = await investor("Meena", 100000, "2026-01-01");
    await swift("TN-09", 60000, "2026-01-15", [[meena, 60000]]);
    await tx((t) =>
      cars.addContribution(t, {
        car_id: world.mh,
        party_id: meena,
        amount: r(25000),
        date: "2026-01-26",
      })
    );

    expect(await reportOn(await jan(world.ravi))).toEqual(st1(world));
  });

  it("ST6: an old approved statement keeps the old lines and stored totals", async () => {
    const world = await statementJanuary();
    const id = await jan(world.ravi);
    await approveIt(id);
    await db
      .collection<{ _id: string }>("statements")
      .updateOne({ _id: id }, { $unset: { snapshot: "" } });
    await late(world.ravi, 1000, "2026-01-31");

    const data = await page(id);

    expect(data.report).toBeNull();
    expect([data.opening, data.closing]).toEqual([0, 490000]);
    expect(await shown(id)).toEqual([
      ["deposit", 500000, "Initial investment"],
      ["profit_share", 40000, "KA-01"],
      ["withdrawal", -50000, null],
    ]);
  });

  it("ST6: an old confidential ledger row is never frozen", async () => {
    const world = await statementJanuary();
    await db.collection<{ _id: string }>("ledger_entries").insertOne({
      ...(goodRows.ledger_entries() as { _id: string }),
      ...{ party_id: world.ravi, type: "confidential", date: "2026-01-15" },
    });
    const id = await jan(world.ravi);

    await approveIt(id);

    expect((await linesOf(id)).map((row) => row[1]).sort()).toEqual([
      "deposit",
      "profit_share",
      "withdrawal",
    ]);
    expect(await reportOn(id)).toEqual(st1(world));
  });

  it("ST7: February of H11: holding charge returned 5,000, no car line", async () => {
    at("2026-03-05T06:00:00Z");
    await tx((t) =>
      capital.deposit(t, { amount: r(1000000), date: "2026-01-01", source: "owner_funds" })
    );
    const ravi = await investor("Ravi", 500000, "2026-01-01");
    const car = await swift("KA-01", 450000, "2026-01-01", [
      [company, 250000],
      [ravi, 200000],
    ]);
    await tx((t) => holding.set(t, { car_id: car, amount: r(5000), from: "City Showroom" }));
    await tx((t) =>
      sales.record(t, {
        car_id: car,
        sale_price: r(500000),
        sold_on: "2026-01-10",
        shares: [
          { party_id: ravi, amount: r(25000) },
          { party_id: company, amount: r(25000) },
        ],
        returns: [{ party_id: ravi, cash: r(25000), bank: r(200000) }],
      })
    );
    await expectPayouts(car, 500000, [
      [ravi, 225000],
      [company, 275000],
    ]);
    await approveIt(await jan(ravi));
    const { id: charge } = (await holding.forCar({ db }, car))!;
    await tx((t) =>
      holding.receive(t, {
        id: charge,
        received_on: "2026-02-01",
        investor_id: ravi,
        cash: null,
        bank: null,
      })
    );
    const id = await feb(ravi);
    const expected: Report = {
      cars: [],
      invested: 0,
      returns: 0,
      profit: 0,
      opening: 525000,
      deposited: 0,
      withdrawn: 0,
      holding_returned: 5000,
      closing: 530000,
      in_cars: 0,
      free_balance: 530000,
    };

    expect(await reportOn(id)).toEqual(expected);
    await approveIt(id);
    expect(await reportOn(id)).toEqual(expected);
  });

  it("ST8: no cars: no lines, closing and free 2,00,000", async () => {
    at("2026-03-05T06:00:00Z");
    const asha = await investor("Asha", 200000, "2026-01-03");
    const id = await jan(asha);
    const expected: Report = {
      cars: [],
      invested: 0,
      returns: 0,
      profit: 0,
      opening: 0,
      deposited: 200000,
      withdrawn: 0,
      holding_returned: 0,
      closing: 200000,
      in_cars: 0,
      free_balance: 200000,
    };

    expect(await reportOn(id)).toEqual(expected);
    await approveIt(id);
    expect(await reportOn(id)).toEqual(expected);
  });
});
