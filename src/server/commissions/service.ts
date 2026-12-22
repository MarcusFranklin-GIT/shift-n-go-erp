import "server-only";

import type { Document } from "mongodb";

import { AMOUNT_ERROR } from "@/lib/paise";
import type { Commission, CommissionKind } from "@/lib/types";

import type { Reader } from "../capital/service";
import type { Tx } from "../db/tx";
import { insert, update as write } from "../db/write";
import { UserError } from "../errors";
import { toDbPaise, toRupees } from "../money";

/**
 * Commissions: company-only income. Amounts going in are integer paise; amounts coming out
 * are rupees. The write gateway keeps company capital in step and blocks a change that
 * would take it below 0.
 */

export interface CommissionInput {
  kind: CommissionKind;
  description?: string | null;
  amount: number;
  /** Paise. Both null = all cash; not sent = all cash on add, the stored split on edit. */
  cash?: number | null;
  bank?: number | null;
  received_on: string;
}

type Row = Document & { _id: string };

/** Undefined stays undefined, so the write leaves that field alone. */
const paiseOrNull = (paise: number | null | undefined) =>
  paise === undefined ? undefined : paise === null ? null : toDbPaise(paise);

function fields(input: CommissionInput) {
  if (!(input.amount > 0)) throw new UserError(AMOUNT_ERROR);
  return {
    kind: input.kind,
    description: input.description?.trim() || null,
    amount: toDbPaise(input.amount),
    cash_amount: paiseOrNull(input.cash),
    bank_amount: paiseOrNull(input.bank),
    received_on: input.received_on,
  };
}

/** Returns the new row's id. */
export async function create(tx: Tx, input: CommissionInput): Promise<string> {
  const row = await insert(tx, "commissions", { car_id: null, ...fields(input) });
  return row._id;
}

export async function update(tx: Tx, id: string, input: CommissionInput): Promise<void> {
  await write(tx, "commissions", id, fields(input));
}

export async function remove(tx: Tx, id: string): Promise<void> {
  await write(tx, "commissions", id, { deleted_at: tx.now });
}

/** Live commissions, latest received first, and their total. */
export async function list({
  db,
  session,
}: Reader): Promise<{ commissions: Commission[]; total: number }> {
  const rows = await db
    .collection<Row>("commissions")
    .find({ deleted_at: null }, { session })
    .sort({ received_on: -1, created_at: -1 })
    .toArray();
  const orNull = (paise: number | null) => (paise == null ? null : toRupees(paise));

  return {
    commissions: rows.map((row) => ({
      id: row._id,
      kind: row.kind,
      car_id: row.car_id,
      description: row.description,
      amount: toRupees(row.amount),
      cash_amount: orNull(row.cash_amount),
      bank_amount: orNull(row.bank_amount),
      received_on: row.received_on,
      created_at: row.created_at.toISOString(),
      deleted_at: null,
    })),
    total: toRupees(rows.reduce((sum, row) => sum + row.amount, 0)),
  };
}
