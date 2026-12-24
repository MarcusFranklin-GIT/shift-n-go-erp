import "server-only";

import type { Document } from "mongodb";

import { todayIST } from "@/lib/date";
import type { CompanyItemsSummary, ReceivablePayable, RPDirection } from "@/lib/types";

import type { Reader, Split } from "../capital/service";
import type { Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { UserError } from "../errors";
import { toDbPaise, toRupees } from "../money";

/**
 * Money owed to or by the company, entered by hand. Amounts going in are integer paise;
 * amounts coming out are rupees. The write gateway moves company capital when an entry is
 * settled, reopened or deleted. A change to a row that is not there does nothing.
 * A car's holding charge is listed here but changed only by `../holding-charges`.
 */

export interface EntryInput {
  direction: RPDirection;
  counterparty: string;
  description?: string | null;
  amount: number;
  due_on?: string | null;
}

type Row = Document & { _id: string };

const TABLE = "receivables_payables";

const rows = ({ db }: Reader) => db.collection<Row>(TABLE);

const rupeesOrNull = (paise: number | null) => (paise == null ? null : toRupees(paise));
const paiseOrNull = (paise: number | null) => (paise == null ? null : toDbPaise(paise));

/** The row, or null; throws for a car's holding charge. */
async function manual(tx: Tx, id: string): Promise<Row | null> {
  const row = await rows(tx).findOne({ _id: id }, { session: tx.session });
  if (row?.car_id) {
    throw new UserError("This is a car's holding charge. Change it on the car's page.");
  }
  return row;
}

function fields(input: EntryInput) {
  if (input.direction !== "receivable" && input.direction !== "payable") {
    throw new UserError("direction must be receivable or payable");
  }
  const counterparty = input.counterparty?.trim();
  if (!counterparty) throw new UserError("Enter a name.");
  if (!(input.amount > 0)) throw new UserError("amount must be positive");
  return {
    direction: input.direction,
    counterparty,
    description: input.description?.trim() || null,
    amount: toDbPaise(input.amount),
    due_on: input.due_on || null,
  };
}

/** Open entries first, then by due date with undated ones last. */
export async function list(reader: Reader): Promise<ReceivablePayable[]> {
  const found = await rows(reader)
    .find({ deleted_at: null }, { session: reader.session })
    .toArray();
  const due = (row: Row) => (row.due_on as string | null) ?? "9999-99-99";
  found.sort(
    (a, b) => Number(a.settled) - Number(b.settled) || due(a).localeCompare(due(b))
  );
  return found.map((row) => ({
    id: row._id,
    direction: row.direction,
    counterparty: row.counterparty,
    description: row.description,
    amount: toRupees(row.amount),
    due_on: row.due_on,
    settled: row.settled,
    settled_on: row.settled_on,
    cash_amount: rupeesOrNull(row.cash_amount),
    bank_amount: rupeesOrNull(row.bank_amount),
    car_id: row.car_id ?? null,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
  }));
}

/** What is still open in each direction. */
export async function openTotals(
  reader: Reader
): Promise<Pick<CompanyItemsSummary, "receivables_open" | "payables_open">> {
  const sums = await rows(reader)
    .aggregate<{ _id: RPDirection; total: number }>(
      [
        { $match: { settled: false, deleted_at: null } },
        { $group: { _id: "$direction", total: { $sum: "$amount" } } },
      ],
      { session: reader.session }
    )
    .toArray();
  const open = (direction: RPDirection) =>
    toRupees(sums.find((sum) => sum._id === direction)?.total ?? 0);
  return { receivables_open: open("receivable"), payables_open: open("payable") };
}

/** Returns the new entry's id. */
export async function create(tx: Tx, input: EntryInput): Promise<string> {
  const row = await insert(tx, TABLE, {
    ...fields(input),
    settled: false,
    settled_on: null,
    cash_amount: null,
    bank_amount: null,
  });
  return row._id;
}

/** `cash` and `bank` are sent for a settled entry only; both null = all cash. */
export async function edit(tx: Tx, id: string, input: EntryInput & Split): Promise<void> {
  const { cash, bank } = input;
  await manual(tx, id);
  await update(tx, TABLE, id, {
    ...fields(input),
    ...(cash !== undefined && { cash_amount: paiseOrNull(cash) }),
    ...(bank !== undefined && { bank_amount: paiseOrNull(bank) }),
  });
}

/** Settled today. An entry that is already settled is left as it is. */
export async function settle(tx: Tx, id: string, parts: Split): Promise<void> {
  const row = await manual(tx, id);
  if (!row || row.settled) return;
  await update(tx, TABLE, id, {
    settled: true,
    settled_on: todayIST(tx.now),
    cash_amount: paiseOrNull(parts.cash ?? null),
    bank_amount: paiseOrNull(parts.bank ?? null),
  });
}

export async function reopen(tx: Tx, id: string): Promise<void> {
  await manual(tx, id);
  await update(tx, TABLE, id, { settled: false, settled_on: null });
}

export async function remove(tx: Tx, id: string): Promise<void> {
  await manual(tx, id);
  await update(tx, TABLE, id, { deleted_at: tx.now });
}
