import "server-only";

import { randomUUID } from "node:crypto";
import { Long, type Document } from "mongodb";

import { fillSplit, syncCapital } from "../capital/hooks";
import { UserError } from "../errors";
import { COLLECTIONS, DAY_PATTERN } from "./schema";
import type { Tx } from "./tx";

/**
 * The write gateway, in place of the Postgres triggers: services write only through
 * `insert` and `update`, which run the hooks in the caller's transaction.
 * Nothing is deleted; removal is `update(..., { deleted_at: tx.now })`.
 */

type Row = Document & { _id: string };

/** The tables that had an audit trigger. */
const AUDITED = new Set([
  "app_owner",
  "parties",
  "cars",
  "car_contributions",
  "car_expenses",
  "car_sales",
  "ledger_entries",
  "statements",
  "capital_entries",
  "ps_cars",
  "commissions",
  "office_expense_templates",
  "office_expenses",
  "receivables_payables",
  "confidential_profits",
]);

/** Rows that may not change while their car is Sold, and the word the error uses. */
const SOLD_LOCKED: Record<string, string> = {
  car_contributions: "contributions",
  car_expenses: "expenses",
};

/** The pattern alone lets 2026-02-30 through. */
export function isCalendarDate(value: string): boolean {
  if (!new RegExp(DAY_PATTERN).test(value) || value.startsWith("0000")) return false;
  return new Date(`${value}T00:00:00Z`).getUTCDate() === Number(value.slice(8));
}

function spec(name: string) {
  const found = COLLECTIONS[name];
  if (!found?.validator || name === "audit_log" || name === "locks") {
    throw new Error(`${name} is not written through the gateway`);
  }
  return { access: found.access, fields: found.validator.$jsonSchema.properties as Document };
}

function checkDates(fields: Document, values: Document) {
  for (const [field, value] of Object.entries(values)) {
    if (fields[field]?.pattern !== DAY_PATTERN || typeof value !== "string") continue;
    if (!isCalendarDate(value)) {
      throw new UserError(`date/time field value out of range: "${value}"`);
    }
  }
}

async function blockIfCarSold({ db, session }: Tx, name: string, carId: string) {
  const what = SOLD_LOCKED[name];
  if (!what) return;
  const car = await db.collection<Row>("cars").findOne({ _id: carId }, { session });
  if (car?.status === "Sold") throw new UserError(`cannot modify ${what} on a sold car`);
}

/** Price and Sold status of a car belong to the sale functions. */
function protectCarFields(before: Row, patch: Document) {
  if ("purchase_price" in patch && String(patch.purchase_price) !== String(before.purchase_price)) {
    throw new UserError("purchase_price cannot be changed after creation");
  }
  if ("status" in patch && (before.status === "Sold") !== (patch.status === "Sold")) {
    throw new UserError("sold status can only be changed by sale functions");
  }
}

async function audit(tx: Tx, table: string, before: Row | null, after: Row) {
  if (!AUDITED.has(table)) return;
  // lock_v only serialises writers; it is not part of the record.
  const data = (row: Row) => {
    const copy: Document = { ...row };
    delete copy.lock_v;
    return copy;
  };
  await tx.db.collection<Row>("audit_log").insertOne(
    {
      _id: randomUUID(),
      table_name: table,
      row_id: after._id,
      action: before ? "UPDATE" : "INSERT",
      old_data: before ? data(before) : null,
      new_data: data(after),
      changed_by: tx.userId,
      changed_at: tx.now,
    },
    { session: tx.session }
  );
}

/** As the driver returns a row by default: int64 as a number. */
function plain(row: Row): Row {
  return Object.fromEntries(
    Object.entries(row).map(([key, value]) => [key, value instanceof Long ? value.toNumber() : value])
  ) as Row;
}

const withoutUndefined = (values: Document): Document =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

/** Insert one row. `_id`, the timestamps and `line_no` (where the collection has one) are filled in. */
export async function insert(tx: Tx, name: string, values: Document): Promise<Row> {
  const { fields } = spec(name);
  const row: Document = { _id: randomUUID() };
  if (fields.created_at) row.created_at = tx.now;
  if (fields.updated_at) row.updated_at = tx.now;
  if (fields.deleted_at) row.deleted_at = null;
  if (fields.line_no) row.line_no = tx.nextLine();
  Object.assign(row, withoutUndefined(values));

  checkDates(fields, row);
  await blockIfCarSold(tx, name, row.car_id);
  Object.assign(row, await fillSplit(tx, name, plain(row as Row), null));
  // A copy: the driver adds nothing to it, and the caller's object stays as it was.
  await tx.db.collection<Row>(name).insertOne({ ...row } as Row, { session: tx.session });
  await audit(tx, name, null, row as Row);
  const saved = plain(row as Row);
  await syncCapital(tx, name, saved, null);
  return saved;
}

/**
 * Set fields of one row; null when there is no such row. `bySale` is for the sale and
 * Park & Sell services only: it lets them change a car's Sold status and price.
 */
export async function update(
  tx: Tx,
  name: string,
  id: string,
  values: Document,
  { bySale = false }: { bySale?: boolean } = {}
): Promise<Row | null> {
  const { access, fields } = spec(name);
  if (access !== "write") throw new Error(`${name} is insert only`);

  const patch = withoutUndefined(values);
  if ("id" in patch || ("_id" in patch && patch._id !== id)) {
    throw new UserError("id cannot be changed");
  }
  delete patch._id;
  if (fields.updated_at) patch.updated_at = tx.now;
  checkDates(fields, patch);

  const rows = tx.db.collection<Row>(name);
  const options = { session: tx.session, promoteLongs: false };
  const before = await rows.findOne({ _id: id }, options);
  if (!before) return null;

  await blockIfCarSold(tx, name, patch.car_id ?? before.car_id);
  if (name === "cars" && !bySale) protectCarFields(before, patch);
  const old = plain(before);
  Object.assign(patch, await fillSplit(tx, name, plain({ ...before, ...patch }), old));

  const after = await rows.findOneAndUpdate(
    { _id: id },
    { $set: patch },
    { ...options, returnDocument: "after" }
  );
  if (!after) return null;
  await audit(tx, name, before, after);
  const saved = plain(after);
  await syncCapital(tx, name, saved, old);
  return saved;
}
