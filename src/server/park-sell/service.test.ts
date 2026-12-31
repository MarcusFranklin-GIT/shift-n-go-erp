/**
 * Park & Sell: worked examples W10 and C6 (their Park & Sell parts), ported from
 * supabase/tests/00003, PS1-PS5, PS7, PS8 and PS10 (docs/plans/ps-owner-payout.md).
 * PS12, PS13 and the car details: docs/plans/park-sell-car-details.md.
 * A sale's payouts are the owner's money and our share; together they are the sold price.
 *
 * pgTAP checks dropped, and what replaces them:
 * - RLS enabled and owner policy: auth/action.test.ts (every action is an ownerAction).
 * - audit trigger: the audit test below.
 * - record_ps_sale / cancel_ps_sale exist: the tests below call record and cancel.
 */
import type { Document } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { accounts, deposit, log, withdrawal } from "../capital/service";
import { clock, runTx, type Tx } from "../db/tx";
import { testDb } from "../test/db";
import { goodRows, paise } from "../test/rows";
import {
  cancelSale,
  create,
  income,
  list,
  recordSale,
  setStatus,
  update,
  type PsCarInput,
} from "./service";

const { db, client } = testDb();

/** Whole rupees -> paise. */
const r = (rupees: number) => rupees * 100;

const realNow = clock.now;
let time = 0;

beforeAll(() => {
  clock.now = () => new Date((time += 1000));
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(() => {
  time = Date.parse("2025-06-01T06:00:00Z");
});

const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);

const swift = { make: "Maruti", model: "Swift", year: 2018 };
const noDetails = { make: null, model: null, year: null, reg_no: null };

const car = (extra: Partial<PsCarInput> = {}) =>
  tx((t) => create(t, { owner_name: "Suresh", ...swift, ...extra }));
const edit = (id: string, extra: Partial<PsCarInput> = {}) =>
  tx((t) => update(t, id, { owner_name: "Suresh", ...extra }));

/** A listing stored before car details: no make, model, year or number. */
async function oldListing() {
  const row: Document = { ...goodRows.ps_cars(), owner_name: "Suresh" };
  await db.collection<Document & { _id: string }>("ps_cars").insertOne(row as Document & { _id: string });
  return row._id as string;
}

const written = async () => ({
  cars: await db.collection("ps_cars").find().toArray(),
  audit: await db.collection("audit_log").find().toArray(),
});

/** Rupees; our share is the rest unless a test types it. Cash and bank are paise. */
const sell = (
  id: string,
  price: number,
  paid = 400000,
  { share = price - paid, ...parts }: { share?: number; cash?: number; bank?: number } = {}
) =>
  tx((t) =>
    recordSale(t, {
      id,
      final_price: r(price),
      owner_paid: r(paid),
      our_share: r(share),
      ...parts,
    })
  );

const cancel = (id: string) => tx((t) => cancelSale(t, id));

const total = async () => (await accounts({ db })).total;
const logRows = () => log({ db });
const only = async () => (await list({ db }))[0];
const byId = async (id: string) => (await list({ db })).find((c) => c.id === id)!;
const stored = async (id: string) =>
  (await db.collection<Document & { _id: string }>("ps_cars").findOne({ _id: id }))!;

/** A listing has no price: nothing expected or agreed, stored or listed. */
function expectNoPrices(row: object) {
  expect(row).not.toHaveProperty("owner_price");
  expect(row).not.toHaveProperty("expected_price");
}

/** Both payouts of one sale to the paisa, and that they sum to the sold price. */
async function expectPayouts(id: string, price: number, paid: number, share: number) {
  const row = (await db.collection<{ _id: string }>("ps_cars").findOne({ _id: id })) as unknown as {
    final_price: number;
    owner_paid: number;
  };
  const logged = await db.collection("capital_entries").find({ source_id: id }).toArray();
  const ours = logged.reduce((sum, entry) => sum + entry.amount, 0);

  expect(row.owner_paid, "owner's money").toBe(r(paid));
  expect(ours, "our share").toBe(r(share));
  expect(row.final_price, "sold price").toBe(r(price));
  expect(row.owner_paid + ours, "payouts sum to the sale price").toBe(r(price));
}

describe("listing", () => {
  it("adds an Available car with no money moved, newest first", async () => {
    await car({ owner_phone: " 98450 " });
    await car({ owner_name: " Anil ", owner_phone: "  " });
    const rows = await list({ db });
    expect(rows.map((c) => c.owner_name)).toEqual(["Anil", "Suresh"]);
    expect(rows[1]).toMatchObject({
      owner_phone: "98450",
      status: "Available",
      final_price: null,
      owner_paid: null,
      sold_on: null,
      deleted_at: null,
    });
    expect(rows[0].owner_phone).toBeNull();
    rows.forEach(expectNoPrices);
    expect(await logRows()).toEqual([]);
  });

  it("rejects a blank name", async () => {
    await expect(car({ owner_name: "  " })).rejects.toThrow("Enter the owner's name.");
    expect(await list({ db })).toEqual([]);
  });

  it("edits a car", async () => {
    const id = await car();
    await tx((t) => update(t, id, { owner_name: "Ravi", ...swift }));
    expect(await only()).toMatchObject({ owner_name: "Ravi", owner_phone: null });
    expectNoPrices(await stored(id));
  });

  it("moves between Available, Reserved and Unavailable; a stale status does nothing", async () => {
    const id = await car();
    await tx((t) => setStatus(t, { id, from: "Available", status: "Reserved" }));
    expect((await only()).status).toBe("Reserved");
    await tx((t) => setStatus(t, { id, from: "Available", status: "Unavailable" }));
    expect((await only()).status).toBe("Reserved");
  });

  it("writes an audit row for every change", async () => {
    const id = await car();
    await sell(id, 430000);
    const audit = await db.collection("audit_log").find({ table_name: "ps_cars" }).toArray();
    expect(audit.map((a) => a.action).sort()).toEqual(["INSERT", "UPDATE"]);
  });
});

describe("sale", () => {
  it("W10 the income 30,000 counts only when Sold", async () => {
    const id = await car();
    expect(await income({ db })).toBe(0);
    expect(await total()).toBe(0);

    await sell(id, 430000);
    expect(await only()).toMatchObject({
      status: "Sold",
      final_price: 430000,
      owner_paid: 400000,
      sold_on: "2025-06-01",
    });
    await expectPayouts(id, 430000, 400000, 30000);
    expect(await income({ db })).toBe(30000);
    expect(await total()).toBe(30000);
  });

  it("C6 P&S sold +30,000, then sale cancelled reversal -30,000", async () => {
    const id = await car();
    await sell(id, 430000);
    await expectPayouts(id, 430000, 400000, 30000);
    await cancel(id);

    expect(await only()).toMatchObject({
      status: "Available",
      final_price: null,
      owner_paid: null,
      sold_on: null,
    });
    expect(await income({ db })).toBe(0);
    expect(await total()).toBe(0);
    const [reversal, sale] = await logRows();
    expect(sale).toMatchObject({
      category: "park_sell",
      amount: 30000,
      source_label: "Park & Sell: Suresh's car",
      link_path: "/park-sell",
      counterparty: "Suresh",
      entry_date: "2025-06-01",
    });
    expect(reversal).toMatchObject({
      category: "reversal",
      amount: -30000,
      corrects_entry_id: sale.id,
    });
  });

  it("sells a Reserved car; dates the sale and its reversal in India time", async () => {
    const id = await car();
    await tx((t) => setStatus(t, { id, from: "Available", status: "Reserved" }));
    time = Date.parse("2025-02-28T19:00:00Z");
    await sell(id, 430000);
    expect((await only()).sold_on).toBe("2025-03-01");
    time = Date.parse("2025-03-31T19:00:00Z");
    await cancel(id);
    expect((await logRows())[0].entry_date).toBe("2025-04-01");
  });

  it("splits the income between cash and bank", async () => {
    const id = await car();
    await sell(id, 430000, 400000, { cash: r(10000), bank: r(20000) });
    await expectPayouts(id, 430000, 400000, 30000);
    expect(await accounts({ db })).toEqual({ cash: 10000, bank: 20000, total: 30000 });
    await cancel(id);
    expect(await accounts({ db })).toEqual({ cash: 0, bank: 0, total: 0 });
  });

  it("rejects a split that does not add up to the income", async () => {
    const id = await car();
    await expect(sell(id, 430000, 400000, { cash: r(10000), bank: r(10000) })).rejects.toThrow(
      "Cash ₹10,000 + bank ₹10,000 must equal ₹30,000."
    );
    expect((await only()).status).toBe("Available");
  });

  it("blocks cancelling when the income is already spent", async () => {
    const id = await car();
    await sell(id, 430000);
    await tx((t) =>
      withdrawal(t, { amount: r(30000), date: "2025-06-01", reason: "other", note: "spent" })
    );
    await expect(cancel(id)).rejects.toThrow(
      "Not enough company capital: available ₹0, this needs ₹30,000."
    );
    expect((await only()).status).toBe("Sold");
  });

  it("rejects a bad price, an unsellable car and cancelling an unsold one", async () => {
    const id = await car();
    await expect(sell(id, 0)).rejects.toThrow("final_price must be positive");
    await expect(cancel(id)).rejects.toThrow("car not found or not currently sold");
    await tx((t) => setStatus(t, { id, from: "Available", status: "Unavailable" }));
    await expect(sell(id, 430000)).rejects.toThrow("car not found or not in a sellable status");
    await expect(sell("nope", 430000)).rejects.toThrow(
      "car not found or not in a sellable status"
    );
  });

  it("checks the amounts in order, before looking for the car", async () => {
    await expect(sell("nope", 0, 0)).rejects.toThrow("final_price must be positive");
    await expect(sell("nope", 940000, 0, { share: -1 })).rejects.toThrow(
      "The owner's money must be above zero."
    );
    await expect(sell("nope", 940000, 950000, { share: 0 })).rejects.toThrow(
      "The owner's money cannot be more than the sold price."
    );
    await expect(sell("nope", 940000, 920000, { share: 30000 })).rejects.toThrow(
      "must equal the sold price"
    );
  });

  it("two sales of one car at once: only one is recorded", async () => {
    const id = await car();
    const results = await Promise.allSettled([sell(id, 430000), sell(id, 440000)]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    expect(await logRows()).toHaveLength(1);
  });
});

describe("sale: owner's money and our share", () => {
  it("PS1-PS5", async () => {
    await tx((t) =>
      deposit(t, {
        amount: r(100000),
        date: "2025-01-02",
        source: "owner_funds",
        cash: r(60000),
        bank: r(40000),
      })
    );
    const balances = async (cash: number, bank: number) =>
      expect(await accounts({ db })).toEqual({ cash, bank, total: cash + bank });

    // PS1
    const first = await car();
    await sell(first, 1000000, 950000);
    await expectPayouts(first, 1000000, 950000, 50000);
    await balances(110000, 40000);
    await cancel(first);
    expect((await logRows())[0]).toMatchObject({ category: "reversal", amount: -50000 });
    expect(await byId(first)).toMatchObject({
      status: "Available",
      owner_paid: null,
      final_price: null,
    });
    await balances(60000, 40000);

    // PS2
    await expect(
      sell(first, 940000, 920000, { cash: r(5000), bank: r(10000) })
    ).rejects.toThrow("Cash ₹5,000 + bank ₹10,000 must equal ₹20,000.");
    await sell(first, 940000, 920000, { cash: r(5000), bank: r(15000) });
    await expectPayouts(first, 940000, 920000, 20000);
    await balances(65000, 55000);
    expect(await income({ db })).toBe(20000);

    // PS3: the parts must make the sold price, to the paisa
    const second = await car();
    await expect(sell(second, 940000, 920000, { share: 30000 })).rejects.toThrow(
      "Owner's money ₹9,20,000 + our share ₹30,000 must equal the sold price ₹9,40,000."
    );
    expect((await byId(second)).status).toBe("Available");
    await sell(second, 940000.5, 920000.25, { share: 20000.25 });
    await expectPayouts(second, 940000.5, 920000.25, 20000.25);
    expect(await total()).toBe(140000.25);
    await cancel(second);
    await balances(65000, 55000);

    // PS4: our share 0
    const rows = (await logRows()).length;
    await expect(sell(second, 950000, 950000, { cash: r(1), bank: 0 })).rejects.toThrow(
      "Cash ₹1 + bank ₹0 must equal ₹0."
    );
    await sell(second, 950000, 950000);
    expect(await byId(second)).toMatchObject({
      status: "Sold",
      final_price: 950000,
      owner_paid: 950000,
    });
    // The car's earlier sale and reversal net to zero, so the payout helper still holds.
    await expectPayouts(second, 950000, 950000, 0);
    expect(await logRows()).toHaveLength(rows);
    await balances(65000, 55000);
    await cancel(second);
    expect(await logRows()).toHaveLength(rows);

    // PS5
    await expect(sell(second, 940000, 950000)).rejects.toThrow(
      "The owner's money cannot be more than the sold price."
    );
    await expect(sell(second, 940000, 0)).rejects.toThrow(
      "The owner's money must be above zero."
    );
    expect((await byId(second)).status).toBe("Available");
    await balances(65000, 55000);
    expect(await total()).toBe(120000);
  });

  it("PS7: an old listing keeps its saved prices; income and capital ignore them", async () => {
    const saved = { owner_price: 500000 * 100, expected_price: 550000 * 100 };
    const row: Document = {
      ...goodRows.ps_cars(),
      owner_name: "Suresh",
      owner_price: paise(saved.owner_price),
      expected_price: paise(saved.expected_price),
    };
    await db.collection<Document & { _id: string }>("ps_cars").insertOne(row as Document & { _id: string });
    const id: string = row._id;
    const unchanged = async () => expect(await stored(id)).toMatchObject(saved);

    await tx((t) => update(t, id, { owner_name: "Suresh", owner_phone: "98450" }));
    await unchanged();
    await tx((t) => setStatus(t, { id, from: "Available", status: "Reserved" }));
    await unchanged();
    await sell(id, 430000);
    await unchanged();
    await expectPayouts(id, 430000, 400000, 30000);
    const before = await logRows();
    await tx((t) => update(t, id, { owner_name: "Suresh" }));
    await unchanged();
    expect(await income({ db })).toBe(30000);
    expect(await total()).toBe(30000);
    expect(await logRows()).toEqual(before);
    expectNoPrices(await only());

    await cancel(id);
    await unchanged();
    expect(await income({ db })).toBe(0);
    expect(await total()).toBe(0);
  });

  it("PS8: a new listing stores no expected or agreed price", async () => {
    const id = await car();
    expectNoPrices(await stored(id));
    expectNoPrices(await only());
  });

  it("PS10 a listing needs the owner's name, make, model and year, and no price", async () => {
    const id = await car();
    expectNoPrices(await only());
    await sell(id, 940000, 920000);
    await expectPayouts(id, 940000, 920000, 20000);
    expect(await income({ db })).toBe(20000);
    expect(await total()).toBe(20000);

    await cancel(id);
    expect(await only()).toMatchObject({
      status: "Available",
      final_price: null,
      owner_paid: null,
      sold_on: null,
    });
    expect(await total()).toBe(0);
  });
});

describe("sale: car details", () => {
  it("PS12 the details are the same after the sale and after it is cancelled", async () => {
    const details = { make: "Hyundai", model: "Creta", year: 2019, reg_no: "KA01AB1234" };
    const id = await car(details);
    expect(await only()).toMatchObject(details);

    await sell(id, 940000, 920000);
    await expectPayouts(id, 940000, 920000, 20000);
    expect(await income({ db })).toBe(20000);
    expect(await only()).toMatchObject({ status: "Sold", ...details });

    await cancel(id);
    expect(await only()).toMatchObject({ status: "Available", ...details });
    expect(await income({ db })).toBe(0);
  });

  it("PS13 an old listing is edited, reserved, sold and cancelled without details", async () => {
    const id = await oldListing();
    await edit(id, { owner_phone: "98450" });
    await tx((t) => setStatus(t, { id, from: "Available", status: "Reserved" }));
    expect((await only()).status).toBe("Reserved");

    await sell(id, 430000);
    await expectPayouts(id, 430000, 400000, 30000);
    expect(await income({ db })).toBe(30000);

    await cancel(id);
    expect(await only()).toMatchObject({ status: "Available", owner_phone: "98450", ...noDetails });
    expect(await income({ db })).toBe(0);
    expect(await total()).toBe(0);
  });
});

describe("car details", () => {
  it("stores trimmed values and the cleaned number", async () => {
    const id = await car({
      make: " Hyundai ",
      model: " Creta ",
      year: 2019,
      reg_no: "ka-01 ab 1234",
    });
    const details = { make: "Hyundai", model: "Creta", year: 2019, reg_no: "KA01AB1234" };
    expect(await stored(id)).toMatchObject(details);
    expect(await only()).toMatchObject(details);
  });

  it.each([undefined, null, "  "])("stores a registration number of %j as null", async (reg_no) => {
    const id = await car({ reg_no });
    expect(await stored(id)).toMatchObject({ ...swift, reg_no: null });
  });

  const refused: [string, Partial<PsCarInput>, string][] = [
    ["no make", { make: "  " }, "Enter the make."],
    ["no model", { model: null }, "Enter the model."],
    ["no year", { year: null }, "Enter the year."],
    ["a bad plate", { reg_no: "KA01" }, "Enter it like KA01AB1234 (use 0007 for 7)"],
    ["year 19", { year: 19 }, "Enter a 4-digit year"],
    ["year 20199", { year: 20199 }, "Enter a 4-digit year"],
  ];

  it.each(refused)("refuses a new listing with %s, writing nothing", async (_, extra, message) => {
    await expect(car(extra)).rejects.toThrow(message);
    expect(await written()).toEqual({ cars: [], audit: [] });
  });

  it("saves an old listing with all four details blank", async () => {
    const id = await oldListing();
    await edit(id, { make: " ", model: "", year: null, reg_no: "" });
    expect(await only()).toMatchObject({ owner_name: "Suresh", ...noDetails });
  });

  const partial: [string, Partial<PsCarInput>, string][] = [
    ["only a make", { make: "Maruti" }, "Enter the model."],
    ["only a model", { model: "Swift" }, "Enter the make."],
    ["only a year", { year: 2018 }, "Enter the make."],
    ["only a number", { reg_no: "KA01AB1234" }, "Enter the make."],
    ["no year", { make: "Maruti", model: "Swift" }, "Enter the year."],
  ];

  it.each(partial)("refuses an old listing given %s", async (_, extra, message) => {
    const id = await oldListing();
    const before = await written();
    await expect(edit(id, extra)).rejects.toThrow(message);
    expect(await written()).toEqual(before);
  });

  it("adds full details to an old listing", async () => {
    const id = await oldListing();
    await edit(id, { ...swift, reg_no: "ka 01 ab 1234" });
    expect(await only()).toMatchObject({ ...swift, reg_no: "KA01AB1234" });
  });

  const cleared: [string, Partial<PsCarInput>, string][] = [
    ["a make", { model: "Swift", year: 2018 }, "Enter the make."],
    ["a model", { make: "Maruti", year: 2018 }, "Enter the model."],
    ["a year", { make: "Maruti", model: "Swift" }, "Enter the year."],
    ["any details", {}, "Enter the make."],
  ];

  it.each(cleared)("cannot save a detailed listing without %s", async (_, extra, message) => {
    const id = await car();
    const before = await written();
    await expect(edit(id, extra)).rejects.toThrow(message);
    expect(await written()).toEqual(before);
  });

  it("allows the same registration number on two listings", async () => {
    await car({ reg_no: "KA01AB1234" });
    await car({ owner_name: "Anil", reg_no: "KA01AB1234" });
    expect((await list({ db })).map((c) => c.reg_no)).toEqual(["KA01AB1234", "KA01AB1234"]);
  });

  it("lists nulls for an old listing", async () => {
    await oldListing();
    expect(await only()).toMatchObject(noDetails);
  });
});
