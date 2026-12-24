/**
 * Company capital: worked examples C1, C6-C9, B1, B2, B7-B10, B12, plus the split and sync
 * hooks for all 7 sources (rows written straight through the gateway, as their services are
 * not ported yet). Ported from supabase/tests/00014 and 00015.
 *
 * pgTAP checks dropped, and what replaces them:
 * - has_table / has_column / has_function (00014: 1, 00015: 6): db/schema.test.ts and typecheck.
 * - non-owner and anon raises (00014: 10, 00015: 4): auth/action.test.ts; actions are step 6.
 * - direct insert/update/delete refused (00014: 3): db/app-role.test.ts.
 * - "locks the car first" source-text matches (00014: 8): real parallel tests in steps 9, 11, 13.
 * - "id cannot be changed" on 4 tables (00014: 4): db/write.test.ts.
 * - C2-C5, C10, B3-B6 through create_car / record, preview and edit sale: steps 9, 11, 13 (the
 *   capital rows they cause are tested here with direct rows).
 * - B11 investor deposit and withdrawal: step 7. list_confidential_profits account and
 *   remove_confidential_profit itself: step 19 (here: check() plus a soft delete).
 * - B12 "seed row without bank amount": there is no column default; post() without `bank`.
 * - 00016 has nothing about capital beyond seeding it.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import type { CapitalLogRow } from "@/lib/types";

import { clock, runTx, type Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { toDbPaise } from "../money";
import { testDb } from "../test/db";
import {
  accounts,
  check,
  deposit,
  log,
  post,
  reverse,
  split,
  transfer,
  withdrawal,
  type DepositInput,
  type LogFilter,
  type WithdrawalInput,
} from "./service";

const { db, client } = testDb();

/** Whole rupees -> paise. */
const r = (rupees: number) => rupees * 100;
/** Whole rupees -> the stored int64. */
const m = (rupees: number) => toDbPaise(r(rupees));

const realNow = clock.now;
let time = 0;
let company = "";

/** Every transaction is one second after the last, so "as of then" balances are testable. */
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

const dep = (rupees: number, extra: Partial<DepositInput> = {}) =>
  tx((t) =>
    deposit(t, { amount: r(rupees), date: "2025-01-02", source: "owner_funds", ...extra })
  );

const take = (rupees: number, extra: Partial<WithdrawalInput> = {}) =>
  tx((t) =>
    withdrawal(t, {
      amount: r(rupees),
      date: "2025-07-01",
      reason: "other",
      note: "test",
      ...extra,
    })
  );

const move = (rupees: number, from: "cash" | "bank" = "cash") =>
  tx((t) => transfer(t, { amount: r(rupees), date: "2025-06-01", from }));

const undo = (entry_id: string) => tx((t) => reverse(t, { entry_id, note: "wrong" }));

/** [cash, bank]; the total must be their sum. */
async function expectAccounts(cash: number, bank: number) {
  expect(await accounts({ db })).toEqual({ cash, bank, total: cash + bank });
}

/** The last `n` rows, oldest first. */
const lastRows = async (n: number, filter: LogFilter = {}) =>
  (await log({ db }, { ...filter, limit: n })).reverse();
const latest = async (filter: LogFilter = {}): Promise<CapitalLogRow> =>
  (await log({ db }, { ...filter, limit: 1 }))[0];
const rowCount = () => db.collection("capital_entries").countDocuments();

// --- direct gateway rows ------------------------------------------------------

const add = (collection: string, values: Record<string, unknown>) =>
  tx(async (t) => (await insert(t, collection, values))._id);

const edit = (collection: string, id: string, values: Record<string, unknown>) =>
  tx((t) => update(t, collection, id, values));

const remove = (collection: string, id: string) =>
  tx((t) => update(t, collection, id, { deleted_at: t.now }));

const stored = async (collection: string, id: string) =>
  (await db.collection<{ _id: string }>(collection).findOne({ _id: id }))!;

const investor = (name: string) =>
  add("parties", { kind: "investor", name, phone: null, notes: null });

const car = (reg_no: string, price: number) =>
  add("cars", {
    kind: "company_owned",
    reg_no,
    make: null,
    model: null,
    year: null,
    purchase_price: m(price),
    expected_price: null,
    status: "Available",
    purchased_on: "2025-01-15",
  });

const fund = (car_id: string, party_id: string, rupees: number, extra = {}) =>
  add("car_contributions", {
    car_id,
    party_id,
    amount: m(rupees),
    date: "2025-01-15",
    ...extra,
  });

const spend = (car_id: string, party: string, category: string, rupees: number, extra = {}) =>
  add("car_expenses", {
    car_id,
    paid_by_party_id: party,
    category,
    amount: m(rupees),
    date: "2025-01-16",
    note: null,
    ...extra,
  });

const commission = (rupees: number, description = "HDFC file 12", extra = {}) =>
  add("commissions", {
    kind: "loan",
    car_id: null,
    description,
    amount: m(rupees),
    received_on: "2025-06-10",
    ...extra,
  });

const officeExpense = (rupees: number, due_on = "2025-06-05") =>
  add("office_expenses", {
    template_id: null,
    name: "Office rent",
    amount: m(rupees),
    due_on,
    paid: false,
    paid_on: null,
  });

const due = (direction: "receivable" | "payable", counterparty: string, rupees: number) =>
  add("receivables_payables", {
    direction,
    counterparty,
    description: null,
    amount: m(rupees),
    due_on: null,
    settled: false,
    settled_on: null,
  });

const psCar = () =>
  add("ps_cars", {
    owner_name: "Suresh",
    owner_phone: null,
    // Agreed price differs from what the owner gets: only owner_paid drives the log.
    owner_price: m(390000),
    expected_price: m(450000),
    status: "Available",
    final_price: null,
    owner_paid: null,
    sold_on: null,
  });

const confidential = (rupees: number, account: string) =>
  add("confidential_profits", {
    car_id: null,
    amount: m(rupees),
    date: "2025-08-01",
    note: null,
    account,
  });

/** What the confidential service does on removal: check, then soft delete. */
const removeConfidential = (id: string, rupees: number, bankRupees: number) =>
  tx(async (t) => {
    await check(t, -r(rupees), -r(bankRupees));
    await update(t, "confidential_profits", id, { deleted_at: t.now });
  });

// --- manual entries -----------------------------------------------------------

describe("deposits, withdrawals and reversals", () => {
  it("C1: capital starts at 0; a 10,00,000 deposit is logged with its balance", async () => {
    await expectAccounts(0, 0);
    expect(await log({ db })).toEqual([]);

    const id = await dep(1000000, { note: "  opening cash " });
    await expectAccounts(1000000, 0);
    const rows = await log({ db });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id,
      seq: 1,
      entry_date: "2025-01-02",
      direction: "in",
      category: "deposit",
      reason: "owner_funds",
      amount: 1000000,
      cash_amount: 1000000,
      bank_amount: 0,
      balance_after: 1000000,
      cash_after: 1000000,
      bank_after: 0,
      source_label: "Deposit: owner funds",
      link_path: "/capital",
      note: "opening cash",
      counterparty: null,
      corrects_entry_id: null,
      corrects_label: null,
      is_reversed: false,
      total_count: 1,
    });
    expect(new Date(rows[0].created_at).toISOString()).toBe(rows[0].created_at);
  });

  it("C8: a salary withdrawal is reversed once; over-withdrawal is blocked", async () => {
    await dep(1000000);
    const id = await take(40000, { reason: "salary", paid_to: "Arun", note: null });
    await expectAccounts(960000, 0);

    time = Date.parse("2025-02-28T19:00:00Z"); // 1 March in India
    const back = await undo(id);
    await expectAccounts(1000000, 0);
    const [out, reversal] = await lastRows(2);
    expect(out).toMatchObject({
      id,
      category: "withdrawal",
      reason: "salary",
      amount: -40000,
      balance_after: 960000,
      counterparty: "Arun",
      source_label: "Withdrawal: salary",
      is_reversed: true,
    });
    expect(reversal).toMatchObject({
      id: back,
      category: "reversal",
      reason: null,
      amount: 40000,
      balance_after: 1000000,
      corrects_entry_id: id,
      corrects_label: "Withdrawal: salary",
      counterparty: "Arun",
      link_path: "/capital",
      note: "wrong",
      entry_date: "2025-03-01",
    });

    await expect(undo(id)).rejects.toThrow("entry already reversed");
    await expect(take(1000001)).rejects.toThrow(
      "Not enough company capital: available ₹10,00,000, this needs ₹10,00,001."
    );
    expect(await rowCount()).toBe(3);
  });

  it("C8: only manual entries can be reversed", async () => {
    await dep(1000);
    await commission(10000);
    const row = await latest();
    await expect(undo(row.id)).rejects.toThrow(
      "only manual deposits, withdrawals and transfers can be reversed"
    );
    await expect(undo("00000000-0000-0000-0000-000000000000")).rejects.toThrow(
      "capital entry not found"
    );
  });

  it("C8: required fields, in the old wording; nothing is logged", async () => {
    await expect(dep(0)).rejects.toThrow("amount must be positive");
    await expect(dep(1, { date: "" })).rejects.toThrow("date is required");
    await expect(dep(1, { source: "loan" as never })).rejects.toThrow("source is required");
    await expect(dep(1, { source: "other", note: "  " })).rejects.toThrow("note is required");
    await expect(take(0)).rejects.toThrow("amount must be positive");
    await expect(take(1, { date: "" })).rejects.toThrow("date is required");
    await expect(take(1, { reason: "rent" as never })).rejects.toThrow("reason is required");
    await expect(take(1, { reason: "salary", paid_to: " " })).rejects.toThrow(
      "paid to is required for salary"
    );
    await expect(take(1, { note: null })).rejects.toThrow("note is required");
    await expect(move(0)).rejects.toThrow("amount must be positive");
    await expect(move(1, "upi" as never)).rejects.toThrow("account must be cash or bank");
    expect(await rowCount()).toBe(0);
  });
});

describe("cash and bank", () => {
  it("B1: a deposit split 4,00,000 cash + 6,00,000 bank", async () => {
    await dep(1000000, { cash: r(400000), bank: r(600000) });
    await expectAccounts(400000, 600000);
    expect(await latest()).toMatchObject({
      category: "deposit",
      amount: 1000000,
      cash_amount: 400000,
      bank_amount: 600000,
      cash_after: 400000,
      bank_after: 600000,
      balance_after: 1000000,
    });
  });

  it("B2: a split that does not add up, or has a negative part, logs nothing", async () => {
    await dep(1000000, { cash: r(400000), bank: r(600000) });
    await expect(dep(100000, { cash: r(50000), bank: r(40000) })).rejects.toThrow(
      "Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000."
    );
    await expect(dep(100000, { cash: r(-10000), bank: r(110000) })).rejects.toThrow(
      "Cash and bank cannot be negative."
    );
    expect(await rowCount()).toBe(1);
    await expectAccounts(400000, 600000);
  });

  it("B2: split() returns the bank part, and shows paise only when there are some", () => {
    expect(split(r(100), {})).toBe(0);
    expect(split(r(100), { cash: null, bank: null })).toBe(0);
    expect(split(r(100), { bank: r(100) })).toBe(r(100));
    expect(split(r(100), { cash: r(60), bank: r(40) })).toBe(r(40));
    expect(() => split(r(100000) + 50, { cash: r(50000), bank: r(50000) })).toThrow(
      "Cash ₹50,000 + bank ₹50,000 must equal ₹1,00,000.50."
    );
  });

  it("B8: transfer, per-account blocks, settle and reversal", async () => {
    // B7's closing balances
    await dep(873000, { cash: r(563000), bank: r(310000) });
    const id = await move(560000);
    await expectAccounts(3000, 870000);
    expect(await latest()).toMatchObject({
      id,
      category: "transfer",
      direction: "transfer",
      amount: 0,
      cash_amount: -560000,
      bank_amount: 560000,
      cash_after: 3000,
      bank_after: 870000,
      balance_after: 873000,
      source_label: "Transfer: cash to bank",
      link_path: "/capital",
      note: null,
    });
    expect((await latest({ account: "cash" })).id).toBe(id);
    expect((await latest({ account: "bank" })).id).toBe(id);

    const payable = await due("payable", "Tyre shop", 12000);
    const settle = { settled: true, settled_on: "2025-06-02" };
    await expect(edit("receivables_payables", payable, settle)).rejects.toThrow(
      "Not enough cash: available ₹3,000, this needs ₹12,000."
    );
    expect(await stored("receivables_payables", payable)).toMatchObject({ settled: false });

    await edit("receivables_payables", payable, {
      ...settle,
      cash_amount: m(3000),
      bank_amount: m(9000),
    });
    await expectAccounts(0, 861000);
    await expect(move(1)).rejects.toThrow("Not enough cash: available ₹0, this needs ₹1.");

    await undo(id);
    await expectAccounts(560000, 301000);
    expect(await latest()).toMatchObject({
      category: "reversal",
      amount: 0,
      cash_amount: 560000,
      bank_amount: -560000,
      corrects_entry_id: id,
    });

    await expect(take(900000, { cash: 0, bank: r(900000) })).rejects.toThrow(
      "Not enough company capital: available ₹8,61,000, this needs ₹9,00,000."
    );
  });

  it("B8: a transfer from an empty bank is blocked", async () => {
    await dep(100);
    await expect(move(1, "bank")).rejects.toThrow(
      "Not enough in bank: available ₹0, this needs ₹1."
    );
  });

  it("B9: a reversal is blocked by one account until that account can pay it", async () => {
    await dep(861000, { cash: r(560000), bank: r(301000) });
    const deposited = await dep(100000, { cash: r(30000), bank: r(70000) });
    await expectAccounts(590000, 371000);
    const salary = await take(350000, {
      reason: "salary",
      paid_to: "Arun",
      cash: 0,
      bank: r(350000),
    });
    await expectAccounts(590000, 21000);

    await expect(undo(deposited)).rejects.toThrow(
      "Not enough in bank: available ₹21,000, this needs ₹70,000."
    );
    await undo(salary);
    await undo(deposited);
    await expectAccounts(560000, 301000);
  });

  it("B10: confidential profit counts in its account, with no log row", async () => {
    await dep(861000, { cash: r(560000), bank: r(301000) });
    const bankEntry = await confidential(25000, "bank");
    await expectAccounts(560000, 326000);
    expect(await rowCount()).toBe(1);

    await take(320000, { cash: 0, bank: r(320000) });
    expect(await latest()).toMatchObject({
      amount: -320000,
      cash_amount: 0,
      bank_amount: -320000,
      cash_after: 560000,
      bank_after: 6000,
      balance_after: 566000,
    });
    await expect(removeConfidential(bankEntry, 25000, 25000)).rejects.toThrow(
      "Not enough in bank: available ₹6,000, this needs ₹25,000."
    );
    await expectAccounts(560000, 6000);

    const cashEntry = await confidential(10000, "cash");
    await expectAccounts(570000, 6000);
    await removeConfidential(cashEntry, 10000, 0);
    await expectAccounts(560000, 6000);
  });

  it("B11: a confidential account other than cash or bank is refused", async () => {
    await expect(confidential(100, "upi")).rejects.toThrow();
    expect(await db.collection("confidential_profits").countDocuments()).toBe(0);
  });

  it("B12: no split means all cash, and an all-cash split follows the amount", async () => {
    await dep(1000);
    expect(await latest()).toMatchObject({ cash_amount: 1000, bank_amount: 0 });

    await tx((t) =>
      post(t, {
        source_table: "commissions",
        source_id: "00000000-0000-0000-0000-000000000001",
        amount: r(500),
        category: "commission",
        date: "2025-10-02",
        label: "seed",
        link: "/commissions",
        counterparty: null,
      })
    );
    expect(await latest()).toMatchObject({ cash_amount: 500, bank_amount: 0 });
    await expectAccounts(1500, 0);

    const id = await commission(10000, "ICICI file 2");
    await edit("commissions", id, { amount: m(5000) });
    expect(await stored("commissions", id)).toMatchObject({
      cash_amount: r(5000),
      bank_amount: 0,
    });
    await expectAccounts(6500, 0);
  });
});

describe("company items", () => {
  it("C6: commission, Park & Sell, receivable, payable and rent are logged", async () => {
    await dep(985000); // C5's closing balance

    await commission(10000);
    await expectAccounts(995000, 0);
    expect(await latest()).toMatchObject({
      category: "commission",
      entry_date: "2025-06-10",
      source_label: "Loan commission: HDFC file 12",
      link_path: "/commissions",
    });

    const ps = await psCar();
    expect(await rowCount()).toBe(2); // unsold: nothing
    await edit("ps_cars", ps, {
      status: "Sold",
      final_price: m(430000),
      owner_paid: m(400000),
      sold_on: "2025-06-10",
    });
    await expectAccounts(1025000, 0);
    const sold = await latest();
    expect(sold).toMatchObject({
      category: "park_sell",
      amount: 30000,
      source_label: "Park & Sell: Suresh's car",
      link_path: "/park-sell",
      counterparty: "Suresh",
    });
    expect(await stored("ps_cars", ps)).toMatchObject({
      cash_amount: r(30000),
      bank_amount: 0,
    });

    time = Date.parse("2025-06-10T19:00:00Z"); // 11 June in India
    await edit("ps_cars", ps, {
      status: "Available",
      final_price: null,
      owner_paid: null,
      sold_on: null,
    });
    await expectAccounts(995000, 0);
    expect(await latest()).toMatchObject({
      category: "reversal",
      corrects_entry_id: sold.id,
      entry_date: "2025-06-11",
    });
    expect(await stored("ps_cars", ps)).toMatchObject({ cash_amount: null, bank_amount: null });

    await add("receivables_payables", {
      direction: "receivable",
      counterparty: "Suresh",
      description: null,
      amount: m(20000),
      due_on: null,
      settled: true,
      settled_on: "2025-06-11",
    });
    const payable = await due("payable", "Tyre shop", 12000);
    await edit("receivables_payables", payable, { settled: true, settled_on: "2025-06-12" });
    const rent = await officeExpense(25000);
    await edit("office_expenses", rent, { paid: true, paid_on: "2025-06-13" });
    await expectAccounts(978000, 0);
    await edit("office_expenses", rent, { amount: m(27000) });
    await expectAccounts(976000, 0);

    const rows = await lastRows(8);
    expect(rows.map((x) => [x.category, x.amount, x.balance_after])).toEqual([
      ["commission", 10000, 995000],
      ["park_sell", 30000, 1025000],
      ["reversal", -30000, 995000],
      ["receivable", 20000, 1015000],
      ["payable", -12000, 1003000],
      ["office_expense", -25000, 978000],
      ["reversal", 25000, 1003000],
      ["office_expense", -27000, 976000],
    ]);
    expect(rows.map((x) => x.source_label).slice(3)).toEqual([
      "Received from Suresh",
      "Paid to Tyre shop",
      "Office rent (due 2025-06-05)",
      "Office rent (due 2025-06-05)",
      "Office rent (due 2025-06-05)",
    ]);
    expect(rows[7].corrects_entry_id).toBe(rows[5].id);
    expect(rows[7].total_count).toBe(9);
  });

  it("C7: anything that would take capital below 0 is blocked and rolled back", async () => {
    await dep(985000);
    const fee = await commission(10000);
    await take(945000); // leave 50,000

    const rent = await officeExpense(60000, "2025-07-05");
    await expect(
      edit("office_expenses", rent, { paid: true, paid_on: "2025-07-05" })
    ).rejects.toThrow("Not enough company capital: available ₹50,000, this needs ₹60,000.");
    expect(await stored("office_expenses", rent)).toMatchObject({ paid: false, paid_on: null });

    const id = await car("KA-07", 100000);
    await expect(fund(id, company, 100000)).rejects.toThrow(
      "Not enough company capital: available ₹50,000, this needs ₹1,00,000."
    );
    expect(await db.collection("car_contributions").countDocuments()).toBe(0);

    await take(47000); // leave 3,000
    await expect(edit("commissions", fee, { amount: m(5000) })).rejects.toThrow(
      "Not enough company capital: available ₹3,000, this needs ₹5,000."
    );
    await expect(remove("commissions", fee)).rejects.toThrow(
      "Not enough company capital: available ₹3,000, this needs ₹10,000."
    );
    expect(await stored("commissions", fee)).toMatchObject({
      amount: r(10000),
      deleted_at: null,
    });
    await expectAccounts(3000, 0);
    expect(await rowCount()).toBe(4);
  });

  it("C6: removing a commission reverses it on the received date; a text edit logs nothing", async () => {
    const id = await commission(10000);
    await edit("commissions", id, { description: "HDFC file 13" });
    expect(await rowCount()).toBe(1);
    await remove("commissions", id);
    expect(await latest()).toMatchObject({
      category: "reversal",
      amount: -10000,
      entry_date: "2025-06-10",
    });
    await expectAccounts(0, 0);
  });

  it("B7: split-only edits repost; an amount edit needs a new split", async () => {
    await dep(890000, { cash: r(570000), bank: r(320000) }); // B6's closing balances

    const fee = await commission(10000, "HDFC file 15");
    await expectAccounts(580000, 320000);
    await edit("commissions", fee, { cash_amount: m(0), bank_amount: m(10000) });
    await expectAccounts(570000, 330000);
    expect(
      (await lastRows(2)).map((x) => [x.category, x.amount, x.cash_amount, x.bank_amount])
    ).toEqual([
      ["reversal", -10000, -10000, 0],
      ["commission", 10000, 0, 10000],
    ]);

    const rent = await officeExpense(25000, "2025-05-05");
    expect(await stored("office_expenses", rent)).toMatchObject({
      cash_amount: null,
      bank_amount: null,
    });
    await edit("office_expenses", rent, {
      paid: true,
      paid_on: "2025-05-05",
      cash_amount: m(5000),
      bank_amount: m(20000),
    });
    await expectAccounts(565000, 310000);

    await expect(edit("office_expenses", rent, { amount: m(27000) })).rejects.toThrow(
      "Cash ₹5,000 + bank ₹20,000 must equal ₹27,000."
    );
    await edit("office_expenses", rent, {
      amount: m(27000),
      cash_amount: m(7000),
      bank_amount: m(20000),
    });
    await expectAccounts(563000, 310000);
  });
});

// --- car rows (their services come in steps 9, 11 and 13) ----------------------

/** An investor's money in the car plus their ledger rows for it, in paise. */
async function investorPayout(car_id: string, party_id: string) {
  const sum = async (collection: string, filter: object) =>
    (await db.collection(collection).find({ car_id, deleted_at: null, ...filter }).toArray())
      .map((row) => row.amount as number)
      .reduce((a, b) => a + b, 0);
  return (
    (await sum("car_contributions", { party_id })) +
    (await sum("car_expenses", { paid_by_party_id: party_id })) +
    (await sum("ledger_entries", { party_id }))
  );
}

/** What the company got back: the net of the sale's capital rows, in paise. */
async function companyPayout(sale_id: string) {
  const rows = await db
    .collection("capital_entries")
    .find({ source_table: "car_sales", source_id: sale_id })
    .toArray();
  return rows.reduce((total, row) => total + (row.amount as number), 0);
}

const share = (t: Tx, car_id: string, party_id: string, rupees: number, ref: string) =>
  insert(t, "ledger_entries", {
    party_id,
    car_id,
    type: rupees < 0 ? "loss_share" : "profit_share",
    amount: m(rupees),
    date: "2025-02-01",
    ref,
  });

/** The rows a sale writes, in the sale service's order: the sale first, then the ledger. */
const sell = (
  car_id: string,
  price: number,
  shares: [string, number][],
  returned: [number, number] | null = null
) =>
  tx(async (t) => {
    const sale = await insert(t, "car_sales", {
      car_id,
      sale_price: m(price),
      sold_on: "2025-02-01",
      buyer: "Kumar",
      version: 1,
      return_cash: returned && m(returned[0]),
      return_bank: returned && m(returned[1]),
      entry_date: null,
    });
    await update(t, "cars", car_id, { status: "Sold" }, { bySale: true });
    for (const [party, rupees] of shares) await share(t, car_id, party, rupees, sale._id);
    return sale._id;
  });

describe("car rows", () => {
  let ravi = "";
  beforeEach(async () => {
    ravi = await investor("Ravi");
    await dep(1000000, { cash: r(400000), bank: r(600000) });
  });

  /** KA-01: company 2,00,000 (B3's split) + Ravi 2,00,000; repairs 15,000; Ravi RTO 5,000. */
  async function ka01() {
    const id = await car("KA-01", 400000);
    const own = await fund(id, company, 200000, { cash_amount: m(50000), bank_amount: m(150000) });
    const his = await fund(id, ravi, 200000, { cash_amount: m(120000), bank_amount: m(80000) });
    const repairs = await spend(id, company, "repairs", 15000);
    const rto = await spend(id, ravi, "rto", 5000);
    return { id, own, his, repairs, rto };
  }

  it("B3: company funding and expenses are logged; investor money is not", async () => {
    const ka = await ka01();
    await expectAccounts(335000, 450000);
    expect(await rowCount()).toBe(3);
    const rows = await lastRows(2);
    expect(rows[0]).toMatchObject({
      category: "car_purchase",
      amount: -200000,
      cash_amount: -50000,
      bank_amount: -150000,
      source_label: "KA-01: company funding",
      link_path: `/cars/${ka.id}`,
      entry_date: "2025-01-15",
    });
    expect(rows[1]).toMatchObject({
      category: "car_expense",
      amount: -15000,
      source_label: "KA-01: repairs",
    });
    // Investor money keeps its split too; no split given = all cash.
    expect(await stored("car_contributions", ka.his)).toMatchObject({
      cash_amount: r(120000),
      bank_amount: r(80000),
    });
    expect(await stored("car_expenses", ka.rto)).toMatchObject({
      cash_amount: r(5000),
      bank_amount: 0,
    });
    expect((await log({ db }, { account: "bank" })).map((x) => x.category)).toEqual([
      "car_purchase",
      "deposit",
    ]);
  });

  it("B3: editing and removing company car money reverses it", async () => {
    const ka = await ka01();
    await edit("car_expenses", ka.repairs, { amount: m(20000) });
    await expectAccounts(330000, 450000);
    await remove("car_expenses", ka.repairs);
    await remove("car_contributions", ka.own);
    await expectAccounts(400000, 600000);
  });

  it("B4, B5: the sale returns 2,55,000, and an edit reposts it on the entry date", async () => {
    const ka = await ka01();
    const sale = await sell(
      ka.id,
      500000,
      [
        [ravi, 40000],
        [company, 40000],
      ],
      [55000, 200000]
    );
    await expectAccounts(390000, 650000);
    const first = await latest();
    expect(first).toMatchObject({
      category: "car_sale_return",
      amount: 255000,
      cash_amount: 55000,
      bank_amount: 200000,
      entry_date: "2025-02-01",
      source_label: "KA-01 sold to Kumar (sale v1)",
      link_path: `/cars/${ka.id}`,
      counterparty: "Kumar",
    });
    expect(await investorPayout(ka.id, ravi)).toBe(r(245000));
    expect(await companyPayout(sale)).toBe(r(255000));
    expect((await investorPayout(ka.id, ravi)) + (await companyPayout(sale))).toBe(r(500000));

    // C4: Ravi 30,000 / company 50,000, all cash, dated 25 February
    await tx(async (t) => {
      await share(t, ka.id, ravi, -40000, sale);
      await share(t, ka.id, company, -40000, sale);
      await share(t, ka.id, ravi, 30000, sale);
      await share(t, ka.id, company, 50000, sale);
      await update(t, "car_sales", sale, {
        version: 2,
        entry_date: "2025-02-25",
        return_cash: m(265000),
        return_bank: m(0),
      });
    });
    await expectAccounts(600000, 450000);
    const [reversal, again] = await lastRows(2);
    expect(reversal).toMatchObject({
      category: "reversal",
      amount: -255000,
      cash_amount: -55000,
      bank_amount: -200000,
      entry_date: "2025-02-25",
      corrects_entry_id: first.id,
    });
    expect(again).toMatchObject({
      category: "car_sale_return",
      amount: 265000,
      entry_date: "2025-02-25",
      source_label: "KA-01 sold to Kumar (sale v2)",
      corrects_entry_id: first.id,
    });
    expect(await investorPayout(ka.id, ravi)).toBe(r(235000));
    expect(await companyPayout(sale)).toBe(r(265000));
    expect((await investorPayout(ka.id, ravi)) + (await companyPayout(sale))).toBe(r(500000));
  });

  it("B6: a loss the company pays into, and an investor-only sale that logs nothing", async () => {
    const mh = await car("MH-02", 200000);
    await fund(mh, company, 100000, { cash_amount: m(0), bank_amount: m(100000) });
    await fund(mh, ravi, 100000);
    const loss = await sell(mh, 50000, [[company, -150000]], [20000, 30000]);
    await expectAccounts(380000, 470000);
    expect(await latest()).toMatchObject({
      category: "car_sale_return",
      amount: -50000,
      cash_amount: -20000,
      bank_amount: -30000,
    });
    expect(await investorPayout(mh, ravi)).toBe(r(100000));
    expect(await companyPayout(loss)).toBe(r(-50000));
    expect((await investorPayout(mh, ravi)) + (await companyPayout(loss))).toBe(r(50000));

    const rj = await car("RJ-01", 100000);
    await fund(rj, ravi, 100000);
    const before = await rowCount();
    const only = await sell(rj, 120000, [[ravi, 20000]]);
    expect(await rowCount()).toBe(before);
    expect(await investorPayout(rj, ravi)).toBe(r(120000));
    expect(await companyPayout(only)).toBe(0);
  });

  it("B5: a bank part larger than the return is refused and nothing is saved", async () => {
    const ka = await ka01();
    await expect(sell(ka.id, 500000, [[company, 80000]], [0, 300000])).rejects.toThrow(
      "Sale return changed: edit the sale and set cash and bank again."
    );
    expect(await db.collection("car_sales").countDocuments()).toBe(0);
    expect(await db.collection("ledger_entries").countDocuments()).toBe(0);
    expect(await rowCount()).toBe(3);
  });
});

// --- the log ------------------------------------------------------------------

describe("log", () => {
  it("C6: filters by category, date and page; balances still run over the whole log", async () => {
    await dep(100000); // 2 January
    await commission(10000); // 10 June
    await take(5000); // 1 July

    const all = await log({ db });
    expect(all.map((x) => [x.seq, x.balance_after])).toEqual([
      [3, 105000],
      [2, 110000],
      [1, 100000],
    ]);
    const one = await log({ db }, { categories: ["commission"] });
    expect(one).toHaveLength(1);
    expect(one[0]).toMatchObject({ balance_after: 110000, total_count: 1 });
    const ranged = await log({ db }, { from: "2025-06-10", to: "2025-06-10" });
    expect(ranged.map((x) => x.amount)).toEqual([10000]);
    const page = await log({ db }, { limit: 2, offset: 2 });
    expect(page.map((x) => [x.seq, x.total_count])).toEqual([[1, 3]]);
    await expect(log({ db }, { account: "upi" as never })).rejects.toThrow(
      "account must be cash or bank"
    );
  });

  it("C9: confidential profit is in the total and in later balances, not in the log", async () => {
    await dep(100000);
    const hidden = await confidential(25000, "cash");
    await expectAccounts(125000, 0);
    expect(await rowCount()).toBe(1);
    expect((await latest()).balance_after).toBe(100000);

    await take(120000);
    expect(await latest()).toMatchObject({ amount: -120000, balance_after: 5000 });
    await expect(removeConfidential(hidden, 25000, 0)).rejects.toThrow(
      "Not enough company capital: available ₹5,000, this needs ₹25,000."
    );
    await expectAccounts(5000, 0);
  });

  it("C9: a removed confidential profit still counts in balances from its time", async () => {
    const hidden = await confidential(25000, "cash");
    await dep(1000);
    await removeConfidential(hidden, 25000, 0);
    await dep(2000);
    expect((await log({ db })).map((x) => x.balance_after)).toEqual([3000, 26000]);
  });

  it("C7: a blocked write uses no sequence number", async () => {
    await dep(100);
    await expect(take(101)).rejects.toThrow("Not enough company capital");
    await dep(100);
    expect((await log({ db })).map((x) => x.seq)).toEqual([2, 1]);
  });
});

// --- parallel writers ---------------------------------------------------------

const ROUNDS = 15;

/** Exactly one of two parallel writes succeeds; returns the other's message. */
async function onlyOne(a: () => Promise<unknown>, b: () => Promise<unknown>) {
  const results = await Promise.allSettled([a(), b()]);
  const failed = results.filter((x) => x.status === "rejected");
  expect(failed).toHaveLength(1);
  return (failed[0].reason as Error).message;
}

describe("parallel writers", () => {
  it("C7: two withdrawals of 60,000 from 1,00,000 never both pass", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await dep(100000);
      expect(await onlyOne(() => take(60000), () => take(60000))).toBe(
        "Not enough company capital: available ₹40,000, this needs ₹60,000."
      );
      await expectAccounts(40000, 0);
      await take(40000);
    }
    const seqs = (await log({ db }, { limit: 100 })).map((x) => x.seq);
    expect(seqs).toEqual(Array.from({ length: ROUNDS * 3 }, (_, i) => ROUNDS * 3 - i));
  });

  it("C7: a withdrawal against a rent payment never takes capital below 0", async () => {
    for (let i = 0; i < ROUNDS; i++) {
      await dep(100000);
      const rent = await officeExpense(60000);
      await onlyOne(
        () => take(60000),
        () => edit("office_expenses", rent, { paid: true, paid_on: "2025-06-05" })
      );
      await expectAccounts(40000, 0);
      await take(40000);
    }
  });

  it("B8: two transfers from the same cash never both pass", async () => {
    await dep(100000);
    for (let i = 0; i < ROUNDS; i++) {
      expect(await onlyOne(() => move(60000), () => move(60000))).toBe(
        "Not enough cash: available ₹40,000, this needs ₹60,000."
      );
      await move(60000, "bank");
    }
    await expectAccounts(100000, 0);
  });

  it("C8: two reversals of one entry never both pass", async () => {
    await dep(1000000);
    for (let i = 0; i < ROUNDS; i++) {
      const id = await take(1000);
      expect(await onlyOne(() => undo(id), () => undo(id))).toBe("entry already reversed");
      await expectAccounts(1000000, 0);
    }
  });
});
