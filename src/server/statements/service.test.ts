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

import * as capital from "../capital/service";
import * as cars from "../cars/service";
import { clock, runTx, type Tx } from "../db/tx";
import { insert } from "../db/write";
import * as investors from "../investors/service";
import { toDbPaise } from "../money";
import * as sales from "../sales/service";
import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import { approve, create, listPage, report, statementPage } from "./service";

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

    // Allowed today (a known gap): the approved statement must not change.
    await deposit(ravi, 1000, "2025-01-25");
    await deposit(ravi, 2000, "2024-12-01");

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
      "This statement period ends on 31 Dec 2026. Approve it on or after that date."
    );
    expect(await doc("statements", id)).toMatchObject({
      status: "draft",
      approved_at: null,
      opening_total_capital: null,
      closing_total_capital: null,
    });
    expect(await count("statement_lines")).toBe(0);
  });

  it("W16: today is the date in India, and a period ending today is allowed", async () => {
    const ravi = await investor("Ravi", 500000);
    const id = await draft(ravi, "2026-01-01", "2026-12-31");

    at("2026-12-30T18:00:00Z"); // 30 December, 23:30 in India
    await expect(approveIt(id)).rejects.toThrow("This statement period ends on 31 Dec 2026.");

    at("2026-12-30T19:00:00Z"); // 31 December, 00:30 in India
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
    for (let run = 0; run < 10; run++) {
      const id = await draft(ravi, "2025-01-01", "2025-01-31");

      await Promise.all([approveIt(id), withdraw(ravi, 1000, "2025-01-31")]);

      const statement = (await doc("statements", id)) as unknown as {
        opening_total_capital: number;
        closing_total_capital: number;
      };
      const frozen = (await linesOf(id)).reduce((sum, line) => sum + line[2], 0);
      expect(statement.closing_total_capital).toBe(statement.opening_total_capital + frozen);
      // With or without this run's withdrawal, never anything between.
      expect([r(500000 - run * 1000), r(500000 - (run + 1) * 1000)]).toContain(
        statement.closing_total_capital
      );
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
    await deposit(ravi, 1000, "2025-01-25");

    const data = await listPage({ db });

    expect(data.rows).toEqual([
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
    expect(data.investors).toEqual(await investors.positions({ db }));
  });

  it("list: empty with no statements", async () => {
    expect(await listPage({ db })).toEqual({ rows: [], investors: [] });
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
