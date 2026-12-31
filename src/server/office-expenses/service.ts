import "server-only";

import type { Db, Document, MongoClient } from "mongodb";

import { todayIST } from "@/lib/date";
import type { OfficeExpense, OfficeExpenseTemplate } from "@/lib/types";

import type { Reader } from "../capital/service";
import { getClient } from "../db/client";
import { lock } from "../db/locks";
import { clock, runTx, type Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { toDbPaise, toRupees } from "../money";

/**
 * Office expenses and their monthly templates. Amounts going in are integer paise; amounts
 * coming out are rupees. The capital log follows the rows through the write gateway.
 */

export interface ExpenseInput {
  name: string;
  amount: number;
  due_on: string;
  /** Both optional: not sent = the stored text stays; blank = cleared. */
  paid_to?: string | null;
  description?: string | null;
}

export interface SplitInput {
  /** Paise of the amount. Both null = all cash; not sent = the stored split stays. */
  cash?: number | null;
  bank?: number | null;
}

export interface TemplateInput {
  name: string;
  amount: number;
  day_of_month: number;
}

type Row = Document & { _id: string };

const expenses = ({ db }: Reader) => db.collection<Row>("office_expenses");
const templates = ({ db }: Reader) => db.collection<Row>("office_expense_templates");

/** Undefined stays undefined, so the write leaves that field alone. */
const paise = (value: number | null | undefined) =>
  value === undefined ? undefined : value === null ? null : toDbPaise(value);

const optionalText = (value: string | null | undefined) =>
  value === undefined ? undefined : value?.trim() || null;

/** Locks capital first, so the row is read on data no other money writer is changing. */
async function current(tx: Tx, id: string) {
  await lock(tx, { capital: true });
  return expenses(tx).findOne({ _id: id }, { session: tx.session });
}

/** Returns the new row's id. A new expense is unpaid. */
export async function create(
  tx: Tx,
  { template_id = null, ...input }: ExpenseInput & { template_id?: string | null }
): Promise<string> {
  await lock(tx, { capital: true });
  const row = await insert(tx, "office_expenses", {
    ...input,
    paid_to: optionalText(input.paid_to),
    description: optionalText(input.description),
    amount: toDbPaise(input.amount),
    template_id,
    paid: false,
    paid_on: null,
  });
  return row._id;
}

/** The split counts only on a paid row. */
export async function edit(
  tx: Tx,
  { id, cash, bank, ...input }: ExpenseInput & SplitInput & { id: string }
): Promise<void> {
  const row = await current(tx, id);
  if (!row) return;
  await update(tx, "office_expenses", id, {
    ...input,
    paid_to: optionalText(input.paid_to),
    description: optionalText(input.description),
    amount: toDbPaise(input.amount),
    ...(row.paid && { cash_amount: paise(cash), bank_amount: paise(bank) }),
  });
}

/** Paid today (India). Does nothing to a row that is already paid. */
export async function markPaid(
  tx: Tx,
  { id, cash, bank }: SplitInput & { id: string }
): Promise<void> {
  const row = await current(tx, id);
  if (!row || row.paid) return;
  await update(tx, "office_expenses", id, {
    paid: true,
    paid_on: todayIST(tx.now),
    cash_amount: paise(cash),
    bank_amount: paise(bank),
  });
}

export async function markUnpaid(tx: Tx, id: string): Promise<void> {
  const row = await current(tx, id);
  if (!row?.paid) return;
  await update(tx, "office_expenses", id, { paid: false, paid_on: null });
}

/** Returns the new template's id. */
export async function createTemplate(tx: Tx, input: TemplateInput): Promise<string> {
  const row = await insert(tx, "office_expense_templates", {
    ...input,
    amount: toDbPaise(input.amount),
    active: true,
  });
  return row._id;
}

export async function editTemplate(tx: Tx, { id, ...input }: TemplateInput & { id: string }) {
  await update(tx, "office_expense_templates", id, { ...input, amount: toDbPaise(input.amount) });
}

export async function setTemplateActive(tx: Tx, id: string, active: boolean) {
  await update(tx, "office_expense_templates", id, { active });
}

export async function removeTemplate(tx: Tx, id: string) {
  await update(tx, "office_expense_templates", id, { deleted_at: tx.now, active: false });
}

/** The rows this month still needs: one per active template that has none. */
async function missing({ db, session }: Reader, now: Date) {
  const month = todayIST(now).slice(0, 7);
  const [year, number] = month.split("-").map(Number);
  // Day 0 of the next month is the last day of this one.
  const lastDay = new Date(Date.UTC(year, number, 0)).getUTCDate();

  // One after the other: a transaction allows no Promise.all.
  const active = await templates({ db })
    .find({ active: true, deleted_at: null }, { session })
    .toArray();
  if (active.length === 0) return [];
  const made = await expenses({ db })
    .find(
      {
        template_id: { $in: active.map((t) => t._id) },
        due_on: { $gte: `${month}-01`, $lte: `${month}-${lastDay}` },
        deleted_at: null,
      },
      { session }
    )
    .toArray();
  const done = new Set(made.map((row) => row.template_id));

  return active
    .filter((t) => !done.has(t._id))
    .map((t) => ({
      template_id: t._id,
      name: t.name as string,
      amount: t.amount as number,
      due_on: `${month}-${String(Math.min(t.day_of_month, lastDay)).padStart(2, "0")}`,
    }));
}

/**
 * Create this month's unpaid reminders; returns how many. Safe on every page load: it opens
 * a transaction only when a row is missing, and reads again under the lock.
 */
export async function generateDue(
  ctx: { db: Db; userId: string },
  client: MongoClient = getClient()
): Promise<number> {
  if ((await missing(ctx, clock.now())).length === 0) return 0;
  return runTx({ ...ctx, client }, async (tx) => {
    await lock(tx, { capital: true });
    const due = await missing(tx, tx.now);
    for (const row of due) await create(tx, row);
    return due.length;
  });
}

const stamp = (value: Date | null) => value?.toISOString() ?? null;

function toExpense({ _id, ...row }: Row): OfficeExpense {
  delete row.updated_at;
  const rupees = (value: number | null) => (value == null ? null : toRupees(value));
  return {
    ...row,
    id: _id,
    paid_to: row.paid_to ?? null,
    description: row.description ?? null,
    amount: toRupees(row.amount),
    cash_amount: rupees(row.cash_amount),
    bank_amount: rupees(row.bank_amount),
    created_at: stamp(row.created_at),
    deleted_at: stamp(row.deleted_at),
  } as OfficeExpense;
}

function toTemplate({ _id, ...row }: Row): OfficeExpenseTemplate {
  delete row.updated_at;
  return {
    ...row,
    id: _id,
    amount: toRupees(row.amount),
    created_at: stamp(row.created_at),
    deleted_at: stamp(row.deleted_at),
  } as OfficeExpenseTemplate;
}

/** The screen: live expenses (latest due first), templates by name, unpaid and paid totals. */
export async function list({ db }: Reader) {
  const [rows, models] = await Promise.all([
    expenses({ db }).find({ deleted_at: null }).sort({ due_on: -1 }).toArray(),
    templates({ db })
      .find({ deleted_at: null })
      .collation({ locale: "en" })
      .sort({ name: 1 })
      .toArray(),
  ]);
  const total = (paid: boolean) =>
    toRupees(rows.reduce((sum, row) => (row.paid === paid ? sum + row.amount : sum), 0));

  return {
    expenses: rows.map(toExpense),
    templates: models.map(toTemplate),
    unpaid: total(false),
    paid: total(true),
  };
}
