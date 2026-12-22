import "server-only";

import type { Document } from "mongodb";

import { todayIST } from "@/lib/date";
import { ledgerNote } from "@/lib/ledger";
import type { InvestorPosition, InvestorReport, Party, Statement } from "@/lib/types";

import type { Reader } from "../capital/service";
import { lock } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { UserError } from "../errors";
import * as investors from "../investors/service";
import { toDbPaise, toRupees } from "../money";

/** Investor statements and reports. Amounts coming out are rupees. */

export interface PeriodInput {
  party_id: string;
  period_from: string;
  period_to: string;
}

/** One row of the statements list; `closing` of a draft is worked out from the ledger. */
export type StatementRow = Statement & { investor: string; closing: number | null };

export interface ListData {
  /** Newest first. */
  rows: StatementRow[];
  investors: InvestorPosition[];
}

export interface StatementDetailRow {
  id: string;
  date: string;
  type: string;
  amount: number;
  note: string | null;
}

export interface StatementPageData {
  statement: Statement;
  party: Party;
  rows: StatementDetailRow[];
  opening: number;
  closing: number;
}

type Row = Document & { _id: string };

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** `2026-12-31` -> `31 Dec 2026`, as Postgres prints `DD Mon YYYY`. */
const dayText = (day: string) => {
  const [year, month, date] = day.split("-");
  return `${date} ${MONTHS[Number(month) - 1]} ${year}`;
};

/** Ledger order: rows of one transaction share `created_at`. */
const LEDGER_ORDER = { date: 1, created_at: 1, line_no: 1 } as const;

const toStatement = (row: Row): Statement => ({
  id: row._id,
  party_id: row.party_id,
  period_from: row.period_from,
  period_to: row.period_to,
  status: row.status,
  file_path: row.file_path,
  approved_at: row.approved_at?.toISOString() ?? null,
  opening_total_capital:
    row.opening_total_capital == null ? null : toRupees(row.opening_total_capital),
  closing_total_capital:
    row.closing_total_capital == null ? null : toRupees(row.closing_total_capital),
  created_at: row.created_at.toISOString(),
  deleted_at: null,
});

const findStatement = ({ db, session }: Reader, id: string) =>
  db.collection<Row>("statements").findOne({ _id: id, deleted_at: null }, { session });

/** The party's live ledger rows that match, in ledger order, each with its car. */
const ledgerRows = ({ db, session }: Reader, party_id: string, match: Document) =>
  db
    .collection<Row>("ledger_entries")
    .aggregate<Row>(
      [
        { $match: { party_id, deleted_at: null, ...match } },
        { $sort: LEDGER_ORDER },
        { $lookup: { from: "cars", localField: "car_id", foreignField: "_id", as: "car" } },
      ],
      { session }
    )
    .toArray();

const sum = (rows: Row[], ...types: string[]): number =>
  rows.reduce(
    (total, row) => (types.length === 0 || types.includes(row.type) ? total + row.amount : total),
    0
  );

/** Returns the new draft's id. */
export async function create(tx: Tx, input: PeriodInput): Promise<string> {
  const { party_id, period_from, period_to } = input;
  if (period_to < period_from) throw new UserError("period_to must be >= period_from");
  if (!(await investors.investor(tx, party_id))) throw new UserError("investor not found");

  const { _id } = await insert(tx, "statements", {
    party_id,
    period_from,
    period_to,
    status: "draft",
    file_path: null,
    approved_at: null,
    opening_total_capital: null,
    closing_total_capital: null,
  });
  return _id;
}

/** Freezes the lines and totals of a draft whose period has ended. */
export async function approve(tx: Tx, statementId: string): Promise<Statement> {
  const statement = await findStatement(tx, statementId);
  if (!statement || statement.status !== "draft") {
    throw new UserError("statement not found or already approved");
  }
  const { party_id, period_from, period_to } = statement;
  // An approved period is frozen, so it must not include days still to come.
  if (period_to > todayIST(tx.now)) {
    throw new UserError(
      `This statement period ends on ${dayText(period_to)}. Approve it on or after that date.`
    );
  }
  // Writers of this investor's ledger lock it too, so none can slip in between.
  await lock(tx, { parties: [party_id] });

  const opening = sum(await ledgerRows(tx, party_id, { date: { $lt: period_from } }));
  const rows = await ledgerRows(tx, party_id, { date: { $gte: period_from, $lte: period_to } });
  // Inserted in ledger order: the gateway numbers the lines in `line_no`.
  for (const row of rows) {
    await insert(tx, "statement_lines", {
      statement_id: statementId,
      date: row.date,
      type: row.type,
      car_id: row.car_id,
      description: row.car[0]?.reg_no ?? row.ref,
      amount: toDbPaise(row.amount),
    });
  }

  const approved = await update(tx, "statements", statementId, {
    status: "approved",
    approved_at: tx.now,
    opening_total_capital: toDbPaise(opening),
    closing_total_capital: toDbPaise(opening + sum(rows)),
  });
  return toStatement(approved!);
}

/** Paise the party has in cars that were not sold by `day`. */
async function inCarsOn({ db, session }: Reader, partyId: string, day: string): Promise<number> {
  let total = 0;
  // One after the other: a transaction does not allow Promise.all.
  for (const [collection, party] of [
    ["car_contributions", "party_id"],
    ["car_expenses", "paid_by_party_id"],
  ]) {
    const [row] = await db
      .collection(collection)
      .aggregate<{ total: number }>(
        [
          { $match: { [party]: partyId, deleted_at: null } },
          { $lookup: { from: "cars", localField: "car_id", foreignField: "_id", as: "car" } },
          { $match: { car: { $elemMatch: { deleted_at: null } } } },
          {
            $lookup: {
              from: "car_sales",
              localField: "car_id",
              foreignField: "car_id",
              pipeline: [{ $match: { deleted_at: null, sold_on: { $lte: day } } }],
              as: "sales",
            },
          },
          { $match: { sales: { $size: 0 } } },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ],
        { session }
      )
      .toArray();
    total += row?.total ?? 0;
  }
  return total;
}

export async function report(reader: Reader, input: PeriodInput): Promise<InvestorReport> {
  const { party_id, period_from, period_to } = input;
  const party = await investors.investor(reader, party_id);
  // What Postgres said when `select ... into strict` found nothing.
  if (!party) throw new UserError("query returned no rows");

  const opening = sum(await ledgerRows(reader, party_id, { date: { $lt: period_from } }));
  const rows = await ledgerRows(reader, party_id, {
    date: { $gte: period_from, $lte: period_to },
  });
  const deposited = sum(rows, "deposit", "capital_in");
  const withdrawn = sum(rows, "withdrawal", "payout");
  const profit = sum(rows, "profit_share");
  const loss = sum(rows, "loss_share", "loss_absorbed");
  const closing = opening + deposited + withdrawn + profit + loss;
  const inCars = await inCarsOn(reader, party_id, period_to);

  const results = new Map<string, InvestorReport["car_results"][number]>();
  for (const { type, amount, car } of rows) {
    if (!car[0] || !["profit_share", "loss_share", "loss_absorbed"].includes(type)) continue;
    const { reg_no, make, model } = car[0];
    const key = JSON.stringify([reg_no, make, model, type]);
    const paise = (results.get(key)?.amount ?? 0) + amount;
    results.set(key, { reg_no, make, model, type, amount: paise });
  }

  return {
    party_name: party.name,
    period_from,
    period_to,
    opening_total_capital: toRupees(opening),
    deposited: toRupees(deposited),
    withdrawn: toRupees(Math.abs(withdrawn)),
    profit: toRupees(profit),
    loss: toRupees(Math.abs(loss)),
    closing_total_capital: toRupees(closing),
    in_cars: toRupees(inCars),
    free_balance: toRupees(closing - inCars),
    car_results: [...results.values()]
      .sort((a, b) => String(a.reg_no).localeCompare(String(b.reg_no)))
      .map((row) => ({ ...row, amount: toRupees(row.amount) })),
  };
}

export async function listPage(reader: Reader): Promise<ListData> {
  const { db, session } = reader;
  const statements = await db
    .collection<Row>("statements")
    .aggregate<Row>(
      [
        { $match: { deleted_at: null } },
        { $sort: { created_at: -1 } },
        { $lookup: { from: "parties", localField: "party_id", foreignField: "_id", as: "party" } },
      ],
      { session }
    )
    .toArray();

  const rows: StatementRow[] = [];
  for (const row of statements) {
    const statement = toStatement(row);
    // Drafts have no stored totals yet; the approve step has to name them.
    const closing =
      statement.status === "draft"
        ? (await report(reader, statement)).closing_total_capital
        : statement.closing_total_capital;
    rows.push({ ...statement, investor: row.party[0]?.name ?? "—", closing });
  }
  return { rows, investors: await investors.positions(reader) };
}

/** Null for an unknown or removed statement. */
export async function statementPage(
  reader: Reader,
  statementId: string
): Promise<StatementPageData | null> {
  const { db, session } = reader;
  const found = await findStatement(reader, statementId);
  if (!found) return null;
  const statement = toStatement(found);
  const { party_id, period_from, period_to } = statement;

  // A removed investor's statement stays readable.
  const row = await db.collection<Row>("parties").findOne({ _id: party_id }, { session });
  if (!row) return null;
  const party: Party = {
    id: row._id,
    kind: row.kind,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    created_at: row.created_at.toISOString(),
    deleted_at: row.deleted_at?.toISOString() ?? null,
  };

  if (statement.status === "approved") {
    // Approved statements render only from the snapshot.
    const lines = await db
      .collection<Row>("statement_lines")
      .find({ statement_id: statementId }, { session })
      .sort(LEDGER_ORDER)
      .toArray();
    return {
      statement,
      party,
      rows: lines.map((line) => ({
        id: line._id,
        date: line.date,
        type: line.type,
        amount: toRupees(line.amount),
        note: ledgerNote(line.description),
      })),
      opening: statement.opening_total_capital ?? 0,
      closing: statement.closing_total_capital ?? 0,
    };
  }

  const entries = await ledgerRows(reader, party_id, {
    type: { $ne: "confidential" },
    date: { $gte: period_from, $lte: period_to },
  });
  const totals = await report(reader, statement);
  return {
    statement,
    party,
    rows: entries.map((entry) => ({
      id: entry._id,
      date: entry.date,
      type: entry.type,
      amount: toRupees(entry.amount),
      note: entry.car[0]?.reg_no ?? ledgerNote(entry.ref),
    })),
    opening: totals.opening_total_capital,
    closing: totals.closing_total_capital,
  };
}
