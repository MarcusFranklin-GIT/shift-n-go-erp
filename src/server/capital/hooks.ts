import "server-only";

import type { Document } from "mongodb";

import type { Tx } from "../db/tx";
import { UserError } from "../errors";
import { toDbPaise } from "../money";
import { post, split, type PostInput } from "./service";

/**
 * What the write gateway runs for the rows that move company money, in place of the
 * `capital_split` and `capital_sync` triggers. Rows here are as the driver returns them
 * by default: int64 as a number.
 */

type Source = PostInput["source_table"];

async function isCompany({ db, session }: Tx, partyId: string) {
  const party = await db
    .collection<{ _id: string; kind: string }>("parties")
    .findOne({ _id: partyId }, { session });
  return party?.kind === "company";
}

/**
 * The money a row splits into cash and bank (unsigned), or null when it has none. Car rows
 * split for every party; only the company's reaches the capital log (`SIGNED`).
 */
const COUNTED: Record<string, (tx: Tx, row: Document) => Promise<number | null> | number | null> =
  {
    car_contributions: (_, row) => row.amount,
    car_expenses: (_, row) => row.amount,
    commissions: (_, row) => row.amount,
    office_expenses: (_, row) => (row.paid ? row.amount : null),
    receivables_payables: (_, row) => (row.settled ? row.amount : null),
    ps_cars: (_, row) =>
      row.status === "Sold" && row.final_price != null && row.owner_paid != null
        ? row.final_price - row.owner_paid
        : null,
  };

/** Whether this is a car row of an investor. */
async function isInvestorCarRow(tx: Tx, table: string, row: Document) {
  if (table !== "car_contributions" && table !== "car_expenses") return false;
  return !(await isCompany(tx, row.party_id ?? row.paid_by_party_id));
}

/**
 * The split fields to store with a new or changed row, or null for a table without them.
 * No split given = all cash. An all-cash split follows a changed amount. An investor's car row
 * stored without a split counts as all bank, and stays so when it is updated.
 */
export async function fillSplit(
  tx: Tx,
  table: string,
  row: Document,
  before: Document | null
): Promise<Document | null> {
  const counted = COUNTED[table];
  if (!counted) return null;

  const amount = await counted(tx, row);
  if (amount == null) return { cash_amount: null, bank_amount: null };

  const cash = row.cash_amount ?? null;
  const bank = row.bank_amount ?? null;
  const allCash = { cash_amount: toDbPaise(amount), bank_amount: toDbPaise(0) };
  if (cash === null && bank === null) {
    const stored = before && before.cash_amount == null && before.bank_amount == null;
    return stored && (await isInvestorCarRow(tx, table, row))
      ? { cash_amount: toDbPaise(0), bank_amount: toDbPaise(amount) }
      : allCash;
  }

  if (
    before &&
    cash === before.cash_amount &&
    bank === before.bank_amount &&
    (before.bank_amount ?? 0) === 0 &&
    amount !== (await counted(tx, before))
  ) {
    return allCash;
  }

  const bankPart = split(amount, { cash, bank });
  return { cash_amount: toDbPaise(amount - bankPart), bank_amount: toDbPaise(bankPart) };
}

/** As Postgres `concat_ws`: nulls are skipped, and "Car" only when there is no such car. */
async function carName({ db, session }: Tx, carId: string): Promise<string> {
  const car = await db.collection<{ _id: string }>("cars").findOne({ _id: carId }, { session });
  if (!car) return "Car";
  const { reg_no, make, model } = car as Document;
  return [reg_no, make, model].filter((part) => part != null).join(" ");
}

const withText = (prefix: string, value: string | null) =>
  value?.trim() ? `${prefix}${value.trim()}` : "";

/** Signed company money of a live row; 0 when it has none. */
const SIGNED: Record<string, (tx: Tx, row: Document) => Promise<number> | number> = {
  car_contributions: async (tx, row) => ((await isCompany(tx, row.party_id)) ? -row.amount : 0),
  car_expenses: async (tx, row) =>
    (await isCompany(tx, row.paid_by_party_id)) ? -row.amount : 0,
  commissions: (_, row) => row.amount,
  office_expenses: (_, row) => (row.paid ? -row.amount : 0),
  // An investor who received a holding charge holds the money, not the company.
  receivables_payables: (_, row) =>
    !row.settled || row.received_by_party_id
      ? 0
      : row.direction === "receivable"
        ? row.amount
        : -row.amount,
  ps_cars: (_, row) =>
    row.status === "Sold" && row.owner_paid != null ? row.final_price - row.owner_paid : 0,
};

type Described = Pick<PostInput, "category" | "date" | "label" | "link" | "counterparty">;

const DESCRIBE: Record<string, (tx: Tx, row: Document) => Promise<Described> | Described> = {
  car_contributions: async (tx, row) => ({
    category: "car_purchase",
    date: row.date,
    label: `${await carName(tx, row.car_id)}: company funding`,
    link: `/cars/${row.car_id}`,
    counterparty: null,
  }),
  car_expenses: async (tx, row) => ({
    category: "car_expense",
    date: row.date,
    label: `${await carName(tx, row.car_id)}: ${row.category}`,
    link: `/cars/${row.car_id}`,
    counterparty: null,
  }),
  commissions: (_, row) => ({
    category: "commission",
    date: row.received_on,
    label:
      (row.kind === "loan"
        ? "Loan commission"
        : row.kind === "car_deal_buyer"
          ? "Buyer commission"
          : "Seller commission") + withText(": ", row.description),
    link: "/commissions",
    counterparty: null,
  }),
  ps_cars: (_, row) => ({
    category: "park_sell",
    date: row.sold_on,
    label: `Park & Sell: ${row.owner_name}'s car`,
    link: "/park-sell",
    counterparty: row.owner_name,
  }),
  receivables_payables: (_, row) => ({
    category: row.direction,
    date: row.settled_on,
    label:
      (row.direction === "receivable" ? "Received from " : "Paid to ") +
      row.counterparty +
      withText(": ", row.description),
    link: "/receivables-payables",
    counterparty: row.counterparty,
  }),
  office_expenses: (_, row) => ({
    category: "office_expense",
    date: row.paid_on,
    label: `${row.name} (due ${row.due_on})`,
    link: "/expenses",
    counterparty: null,
  }),
};

/** The sale's ledger rows are written after the sale row, so this runs just before commit. */
async function syncSale(tx: Tx, saleId: string, move = false) {
  const { db, session } = tx;
  const sale = await db
    .collection<{ _id: string }>("car_sales")
    .findOne({ _id: saleId }, { session });
  if (!sale) return;
  const { car_id, buyer, version, sold_on, entry_date, return_bank, deleted_at } =
    sale as Document;

  let amount = 0;
  let bank = 0;
  if (!deleted_at) {
    const company = (
      await db.collection("parties").find({ kind: "company" }, { session }).toArray()
    ).map((party) => party._id);
    const sum = async (collection: string, match: Document) => {
      const rows = await db
        .collection(collection)
        .find({ ...match, deleted_at: null }, { session })
        .toArray();
      return rows.reduce((total, row) => total + row.amount, 0);
    };
    amount =
      (await sum("car_contributions", { car_id, party_id: { $in: company } })) +
      (await sum("car_expenses", { car_id, paid_by_party_id: { $in: company } })) +
      (await sum("ledger_entries", { ref: saleId, party_id: { $in: company } }));

    if ((return_bank ?? 0) > Math.abs(amount)) {
      throw new UserError("Sale return changed: edit the sale and set cash and bank again.");
    }
    bank = Math.sign(amount) * (return_bank ?? 0);
  }

  await post(tx, {
    source_table: "car_sales",
    source_id: saleId,
    amount,
    bank,
    category: "car_sale_return",
    date: entry_date ?? sold_on,
    label: `${await carName(tx, car_id)} sold${withText(" to ", buyer)} (sale v${version})`,
    link: `/cars/${car_id}`,
    counterparty: buyer,
    move,
  });
}

/** For a sale whose date changed: replaces what `syncCapital` queued for this sale. */
export function moveSaleCapital(tx: Tx, saleId: string): void {
  tx.beforeCommit(`capital:${saleId}`, () => syncSale(tx, saleId, true));
}

/** Keep the log in step with a row just written. */
export async function syncCapital(
  tx: Tx,
  table: string,
  row: Document & { _id: string },
  before: Document | null
): Promise<void> {
  if (table === "car_sales") {
    tx.beforeCommit(`capital:${row._id}`, () => syncSale(tx, row._id));
    return;
  }
  const signed = SIGNED[table];
  if (!signed) return;

  const money = async (state: Document) => {
    const amount = state.deleted_at ? 0 : await signed(tx, state);
    return { amount, bank: Math.sign(amount) * (state.bank_amount ?? 0) };
  };
  const now = await money(row);
  if (before) {
    const was = await money(before);
    // A date or label edit posts nothing.
    if (was.amount === now.amount && was.bank === now.bank) return;
  }

  await post(tx, {
    source_table: table as Source,
    source_id: row._id,
    ...now,
    ...(await DESCRIBE[table](tx, row)),
  });
}
