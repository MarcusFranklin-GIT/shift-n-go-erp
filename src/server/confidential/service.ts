import "server-only";

import type { Document } from "mongodb";

import type { CapitalAccount, ConfidentialProfit } from "@/lib/types";

import { check, type Reader } from "../capital/service";
import { lock } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { UserError } from "../errors";
import { toDbPaise, toRupees } from "../money";

/**
 * Confidential profit: owner-only earnings. Only this module and the company capital total
 * read the collection. It counts in capital without a capital log row.
 * Amounts going in are integer paise; amounts coming out are rupees.
 */

export interface ProfitInput {
  amount: number;
  date: string;
  car_id?: string | null;
  note?: string | null;
  /** Default cash. */
  account?: CapitalAccount;
}

type Row = Document & { _id: string };

const profits = ({ db }: Reader) => db.collection<Row>("confidential_profits");

/** Newest date first. */
export async function list(reader: Reader): Promise<ConfidentialProfit[]> {
  const rows = await profits(reader)
    .find({ deleted_at: null }, { session: reader.session })
    .sort({ date: -1, created_at: -1 })
    .toArray();
  return rows.map((row) => ({
    id: row._id,
    car_id: row.car_id,
    amount: toRupees(row.amount),
    date: row.date,
    note: row.note,
    account: row.account,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
  }));
}

/** Sum (rupees) and number of the active entries. */
export async function totals(reader: Reader): Promise<{ total: number; count: number }> {
  const [row] = await profits(reader)
    .aggregate<{ total: number; count: number }>(
      [
        { $match: { deleted_at: null } },
        { $group: { _id: null, total: { $sum: "$amount" }, count: { $sum: 1 } } },
      ],
      { session: reader.session }
    )
    .toArray();
  return { total: toRupees(row?.total ?? 0), count: row?.count ?? 0 };
}

/** Returns the new entry's id. */
export async function record(tx: Tx, input: ProfitInput): Promise<string> {
  const { amount, date, car_id = null, account = "cash" } = input;
  if (!(amount > 0)) throw new UserError("amount must be positive");
  if (account !== "cash" && account !== "bank") {
    throw new UserError("account must be cash or bank");
  }
  if (!date) throw new UserError("date is required");

  await lock(tx, { capital: true });
  if (car_id !== null) {
    const car = await tx.db
      .collection<Row>("cars")
      .findOne({ _id: car_id }, { session: tx.session });
    if (!car) throw new UserError("car not found");
  }
  const row = await insert(tx, "confidential_profits", {
    car_id,
    amount: toDbPaise(amount),
    date,
    note: input.note?.trim() || null,
    account,
  });
  return row._id;
}

/** Blocked when the total, or the entry's own account, would go below 0. */
export async function remove(tx: Tx, id: string): Promise<void> {
  await lock(tx, { capital: true });
  const row = await profits(tx).findOne({ _id: id, deleted_at: null }, { session: tx.session });
  if (!row) throw new UserError("confidential profit not found");

  await check(tx, -row.amount, row.account === "bank" ? -row.amount : 0);
  await update(tx, "confidential_profits", id, { deleted_at: tx.now });
}
