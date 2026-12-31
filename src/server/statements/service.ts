import "server-only";

import type { Document } from "mongodb";

import { carTitle } from "@/lib/car";
import { todayIST } from "@/lib/date";
import { ledgerNote } from "@/lib/ledger";
import type {
  InvestorReport,
  InvestorStatementCar,
  InvestorStatementReport,
  Party,
  Statement,
} from "@/lib/types";

import type { Reader } from "../capital/service";
import { lock } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { dayText } from "../day-text";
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
  /** Null only for a statement approved without a snapshot: show `rows` instead. */
  report: InvestorStatementReport | null;
}

/** A statement's figures in paise, the car lines' amounts included. */
interface Figures {
  opening: number;
  closing: number;
  deposited: number;
  /** Positive. */
  withdrawn: number;
  profit: number;
  holding_returned: number;
  in_cars: number;
  cars: InvestorStatementCar[];
}

type Row = Document & { _id: string };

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

const SHARE_TYPES = ["profit_share", "loss_share", "loss_absorbed"];

/**
 * The party's live ledger rows that match, in ledger order, each with its car. Transfers
 * between cash and bank and old `confidential` rows are never part of a statement.
 */
const ledgerRows = ({ db, session }: Reader, party_id: string, match: Document) =>
  db
    .collection<Row>("ledger_entries")
    .aggregate<Row>(
      [
        {
          $match: {
            party_id,
            deleted_at: null,
            $and: [match, { type: { $nin: ["transfer", "confidential"] } }],
          },
        },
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

/**
 * One line per car the party has to show in the period: sold in it, sold earlier with a share
 * changed in it, or in stock at its end. Removed contributions and expenses count nowhere.
 */
async function carLines(
  { db, session }: Reader,
  party_id: string,
  from: string,
  to: string
): Promise<InvestorStatementCar[]> {
  const money = new Map<string, { all: number; byEnd: number }>();
  // One after the other: a transaction does not allow Promise.all.
  for (const [collection, party] of [
    ["car_contributions", "party_id"],
    ["car_expenses", "paid_by_party_id"],
  ]) {
    const rows = await db
      .collection(collection)
      .find({ [party]: party_id, deleted_at: null }, { session })
      .toArray();
    for (const { car_id, amount, date } of rows) {
      const sums = money.get(car_id) ?? { all: 0, byEnd: 0 };
      sums.all += amount;
      if (date <= to) sums.byEnd += amount;
      money.set(car_id, sums);
    }
  }

  // `earlier` is the net counted before the period: a moved sale leaves rows that net to 0.
  const shares = new Map<string, { earlier: number; inPeriod: boolean; net: number }>();
  const shareRows = await db
    .collection<Row>("ledger_entries")
    .find(
      { party_id, deleted_at: null, type: { $in: SHARE_TYPES }, car_id: { $ne: null } },
      { session }
    )
    .toArray();
  for (const { car_id, amount, date } of shareRows) {
    const share = shares.get(car_id) ?? { earlier: 0, inPeriod: false, net: 0 };
    if (date < from) share.earlier += amount;
    else if (date <= to) {
      share.inPeriod = true;
      share.net += amount;
    }
    shares.set(car_id, share);
  }

  const ids = [...new Set([...money.keys(), ...shares.keys()])];
  const cars = await db
    .collection<Row>("cars")
    .find({ _id: { $in: ids } }, { session })
    .toArray();
  const sales = await db
    .collection<Row>("car_sales")
    .find({ car_id: { $in: ids }, deleted_at: null }, { session })
    .toArray();
  const soldOn = new Map(sales.map((sale) => [String(sale.car_id), String(sale.sold_on)]));

  const lines: InvestorStatementCar[] = [];
  for (const car of cars) {
    // A removed car's money counts nowhere; its ledger shares still do.
    const paid = (car.deleted_at === null ? money.get(car._id) : null) ?? { all: 0, byEnd: 0 };
    const share = shares.get(car._id) ?? { earlier: 0, inPeriod: false, net: 0 };
    const sold = soldOn.get(car._id);
    const add = (
      state: InvestorStatementCar["state"],
      invested: number | null,
      profit: number | null
    ) =>
      lines.push({
        car_id: car._id,
        name: carTitle({ year: car.year, make: car.make, model: car.model, reg_no: car.reg_no }),
        reg_no: car.reg_no ?? null,
        state,
        sold_on: state === "in_stock" ? null : sold!,
        invested,
        profit,
      });

    if (sold !== undefined && sold < from) {
      if (share.net !== 0) add("adjusted", null, share.net);
    } else if (sold !== undefined && sold <= to) {
      if (paid.all === 0 && !share.inPeriod && !share.earlier) continue;
      // Null = the share was counted in an earlier period.
      add("sold", paid.all, share.inPeriod || !share.earlier ? share.net : null);
    } else if (paid.byEnd !== 0 || share.net !== 0) {
      add("in_stock", paid.byEnd, share.net || null);
    }
  }
  return lines.sort((a, b) => String(a.reg_no).localeCompare(String(b.reg_no)));
}

/** A statement worked out from the live data, and the ledger rows of its period. */
async function liveFigures(reader: Reader, party_id: string, from: string, to: string) {
  const opening = sum(await ledgerRows(reader, party_id, { date: { $lt: from } }));
  const rows = await ledgerRows(reader, party_id, { date: { $gte: from, $lte: to } });
  const cars = await carLines(reader, party_id, from, to);
  const figures: Figures = {
    opening,
    closing: opening + sum(rows),
    deposited: sum(rows, "deposit", "capital_in"),
    withdrawn: Math.abs(sum(rows, "withdrawal", "payout")),
    profit: sum(rows, ...SHARE_TYPES),
    holding_returned: sum(rows, "holding_charge_return"),
    in_cars: cars.reduce((t, car) => t + (car.state === "in_stock" ? car.invested! : 0), 0),
    cars,
  };
  return { figures, rows };
}

function toReport(figures: Figures): InvestorStatementReport {
  const sold = figures.cars.filter((car) => car.state === "sold");
  const invested = (cars: InvestorStatementCar[]) =>
    cars.reduce((total, car) => total + (car.invested ?? 0), 0);
  const rupees = (paise: number | null) => (paise === null ? null : toRupees(paise));
  return {
    cars: figures.cars.map((car) => ({
      ...car,
      invested: rupees(car.invested),
      profit: rupees(car.profit),
    })),
    invested: toRupees(invested(figures.cars)),
    // Money back from the sold cars, plus the changes to cars sold earlier.
    returns: toRupees(invested(sold) + figures.profit),
    profit: toRupees(figures.profit),
    opening: toRupees(figures.opening),
    deposited: toRupees(figures.deposited),
    withdrawn: toRupees(figures.withdrawn),
    holding_returned: toRupees(figures.holding_returned),
    closing: toRupees(figures.closing),
    in_cars: toRupees(figures.in_cars),
    free_balance: toRupees(figures.closing - figures.in_cars),
  };
}

function toSnapshot(figures: Figures): Document {
  const paise = (value: number | null) => (value === null ? null : toDbPaise(value));
  return {
    deposited: toDbPaise(figures.deposited),
    withdrawn: toDbPaise(figures.withdrawn),
    profit: toDbPaise(figures.profit),
    holding_returned: toDbPaise(figures.holding_returned),
    in_cars: toDbPaise(figures.in_cars),
    cars: figures.cars.map((car) => ({
      ...car,
      invested: paise(car.invested),
      profit: paise(car.profit),
    })),
  };
}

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

/** Freezes the lines, totals and snapshot of a draft whose period has ended. */
export async function approve(tx: Tx, statementId: string): Promise<Statement> {
  const statement = await findStatement(tx, statementId);
  if (!statement || statement.status !== "draft") {
    throw new UserError("statement not found or already approved");
  }
  const { party_id, period_from, period_to } = statement;
  // An approved period is frozen, so it must not include days still to come.
  if (period_to >= todayIST(tx.now)) {
    throw new UserError(
      `This statement period ends on ${dayText(period_to)}. Approve it after that date.`
    );
  }
  // Writers of this investor's ledger lock it too, so none can slip in between.
  await lock(tx, { parties: [party_id] });

  const { figures, rows } = await liveFigures(tx, party_id, period_from, period_to);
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
    opening_total_capital: toDbPaise(figures.opening),
    closing_total_capital: toDbPaise(figures.closing),
    snapshot: toSnapshot(figures),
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
  // Returned capital: part of the closing total, in none of the figures above.
  const returned = sum(rows, "holding_charge_return");
  const closing = opening + deposited + withdrawn + profit + loss + returned;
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

/** One investor's statements, newest first. */
export async function list(reader: Reader, party_id: string): Promise<StatementRow[]> {
  const { db, session } = reader;
  const statements = await db
    .collection<Row>("statements")
    .find({ party_id, deleted_at: null }, { session })
    .sort({ created_at: -1 })
    .toArray();
  const investor = await db.collection<Row>("parties").findOne({ _id: party_id }, { session });

  const rows: StatementRow[] = [];
  for (const row of statements) {
    const statement = toStatement(row);
    // Drafts have no stored totals yet; the approve step has to name them.
    const closing =
      statement.status === "draft"
        ? toRupees(sum(await ledgerRows(reader, party_id, { date: { $lte: row.period_to } })))
        : statement.closing_total_capital;
    rows.push({ ...statement, investor: investor?.name ?? "—", closing });
  }
  return rows;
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
    // Approved statements render only from what was frozen.
    const lines = await db
      .collection<Row>("statement_lines")
      .find({ statement_id: statementId }, { session })
      .sort(LEDGER_ORDER)
      .toArray();
    const opening = statement.opening_total_capital ?? 0;
    const closing = statement.closing_total_capital ?? 0;
    const frozen: Figures | null = found.snapshot
      ? {
          ...(found.snapshot as Omit<Figures, "opening" | "closing">),
          opening: found.opening_total_capital,
          closing: found.closing_total_capital,
        }
      : null;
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
      opening,
      closing,
      report: frozen && toReport(frozen),
    };
  }

  const { figures, rows: entries } = await liveFigures(reader, party_id, period_from, period_to);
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
    opening: toRupees(figures.opening),
    closing: toRupees(figures.closing),
    report: toReport(figures),
  };
}
