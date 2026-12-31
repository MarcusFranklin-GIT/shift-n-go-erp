import "server-only";

import type { ClientSession, Db, Document } from "mongodb";

import { todayIST } from "@/lib/date";
import type {
  CapitalAccount,
  CapitalCategory,
  CapitalLogRow,
  CompanyCapitalAccounts,
} from "@/lib/types";

import { lock, nextCapitalSeq } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert } from "../db/write";
import { UserError } from "../errors";
import { inr, toDbPaise, toRupees } from "../money";

/**
 * Company capital: the append-only log of company money.
 * Amounts going in are integer paise; amounts coming out of `accounts` and `log` are rupees.
 * The write gateway fills the Cash/Bank split of the source rows and keeps the log in step
 * with them through `./hooks`.
 */

/** A `Tx` is one; outside a transaction pass only `db`. */
export type Reader = { db: Db; session?: ClientSession };

/** Typed Cash and Bank parts, paise. Both absent = all cash. */
export interface Split {
  cash?: number | null;
  bank?: number | null;
}

/** What one source row should have in the log: signed paise, `bank` being part of `amount`. */
export interface PostInput {
  source_table:
    | "car_contributions"
    | "car_expenses"
    | "car_sales"
    | "commissions"
    | "ps_cars"
    | "receivables_payables"
    | "office_expenses";
  source_id: string;
  amount: number;
  bank?: number;
  category: CapitalCategory;
  /** Null = today in India. */
  date: string | null;
  label: string;
  link: string;
  counterparty: string | null;
  /** The source changed date: see `post`. */
  move?: boolean;
}

export interface DepositInput extends Split {
  amount: number;
  date: string;
  source: "owner_funds" | "bank_loan" | "other";
  note?: string | null;
  received_from?: string | null;
}

export interface WithdrawalInput extends Split {
  amount: number;
  date: string;
  reason: "salary" | "other";
  paid_to?: string | null;
  note?: string | null;
}

export interface TransferInput {
  amount: number;
  date: string;
  from: CapitalAccount;
  note?: string | null;
}

export interface ReverseInput {
  entry_id: string;
  note?: string | null;
}

export interface LogFilter {
  categories?: CapitalCategory[] | null;
  from?: string | null;
  to?: string | null;
  account?: CapitalAccount | null;
  /** Default 25. */
  limit?: number;
  offset?: number;
}

type Row = Document & { _id: string };

const entries = ({ db }: Reader) => db.collection<Row>("capital_entries");

/** The bank part of `amount`; throws when a typed split is negative or does not add up. */
export function split(amount: number, parts: Split): number {
  if (parts.cash == null && parts.bank == null) return 0;
  const cash = parts.cash ?? 0;
  const bank = parts.bank ?? 0;
  if (cash < 0 || bank < 0) throw new UserError("Cash and bank cannot be negative.");
  if (cash + bank !== amount) {
    throw new UserError(`Cash ${inr(cash)} + bank ${inr(bank)} must equal ${inr(amount)}.`);
  }
  return bank;
}

/** Log plus active confidential profit, paise. */
export async function totals({ db, session }: Reader): Promise<{ total: number; bank: number }> {
  const sum = async (collection: string, match: Document, bank: Document | string) => {
    const [row] = await db
      .collection(collection)
      .aggregate<{ total: number; bank: number }>(
        [
          { $match: match },
          { $group: { _id: null, total: { $sum: "$amount" }, bank: { $sum: bank } } },
        ],
        { session }
      )
      .toArray();
    return row ?? { total: 0, bank: 0 };
  };
  // One after the other: a transaction allows neither Promise.all nor $unionWith.
  const logged = await sum("capital_entries", {}, "$bank_amount");
  const hidden = await sum(
    "confidential_profits",
    { deleted_at: null },
    { $cond: [{ $eq: ["$account", "bank"] }, "$amount", 0] }
  );
  return { total: logged.total + hidden.total, bank: logged.bank + hidden.bank };
}

/** Lock capital; throw if the signed change would take the total, cash or bank below 0. */
export async function check(tx: Tx, delta: number, bankDelta = 0): Promise<void> {
  await lock(tx, { capital: true });
  const { total, bank } = await totals(tx);
  const cashDelta = delta - bankDelta;

  if (delta < 0 && total + delta < 0) {
    throw new UserError(
      `Not enough company capital: available ${inr(total)}, this needs ${inr(-delta)}.`
    );
  }
  if (cashDelta < 0 && total - bank + cashDelta < 0) {
    throw new UserError(
      `Not enough cash: available ${inr(total - bank)}, this needs ${inr(-cashDelta)}.`
    );
  }
  if (bankDelta < 0 && bank + bankDelta < 0) {
    throw new UserError(
      `Not enough in bank: available ${inr(bank)}, this needs ${inr(-bankDelta)}.`
    );
  }
}

interface Entry {
  entry_date: string;
  amount: number;
  bank: number;
  category: CapitalCategory;
  reason?: string | null;
  counterparty?: string | null;
  source_table?: PostInput["source_table"] | null;
  source_id?: string | null;
  source_label: string;
  link_path: string | null;
  corrects_entry_id?: string | null;
  note?: string | null;
}

/** The only writer of the log; the caller has locked capital and checked the balances. */
async function append(tx: Tx, entry: Entry): Promise<string> {
  const { amount, bank } = entry;
  const row = await insert(tx, "capital_entries", {
    seq: await nextCapitalSeq(tx),
    entry_date: entry.entry_date,
    amount: toDbPaise(amount),
    bank_amount: toDbPaise(bank),
    cash_amount: toDbPaise(amount - bank),
    direction: amount > 0 ? "in" : amount < 0 ? "out" : "transfer",
    category: entry.category,
    reason: entry.reason ?? null,
    counterparty: entry.counterparty ?? null,
    source_table: entry.source_table ?? null,
    source_id: entry.source_id ?? null,
    source_label: entry.source_label,
    link_path: entry.link_path,
    corrects_entry_id: entry.corrects_entry_id ?? null,
    note: entry.note ?? null,
    created_by: tx.userId,
  });
  return row._id;
}

/**
 * Bring the logged net of one source row to `input`: reversal row and/or new row.
 * `move` is for a source whose date changed: the net of each date is reversed on that date.
 */
export async function post(tx: Tx, input: PostInput): Promise<void> {
  const { source_table, source_id, amount, bank = 0, move = false } = input;
  await lock(tx, { capital: true });

  const logged = await entries(tx)
    .find({ source_table, source_id }, { session: tx.session })
    .sort({ seq: -1 })
    .toArray();
  const current = logged.reduce((sum, row) => sum + row.amount, 0);
  const currentBank = logged.reduce((sum, row) => sum + row.bank_amount, 0);
  if (!move && amount === current && bank === currentBank) return;

  // Only the change overall is checked, so a move that nets to zero is never blocked.
  await check(tx, amount - current, bank - currentBank);
  const entry_date = input.date ?? todayIST(tx.now);
  const originals = logged.filter((row) => row.category !== "reversal");

  const reverseNet = async (net: number, netBank: number, date: string, original: Row) => {
    // A row cannot hold cash and bank of opposite signs: then one row for each.
    const mixed =
      net !== 0 && (Math.sign(netBank) === -Math.sign(net) || Math.abs(netBank) > Math.abs(net));
    const parts = mixed ? [[net - netBank, 0], [netBank, netBank]] : [[net, netBank]];
    for (const [part, partBank] of parts) {
      if (part === 0 && partBank === 0) continue;
      await append(tx, {
        entry_date: date,
        amount: -part,
        bank: -partBank,
        category: "reversal",
        counterparty: original.counterparty,
        source_table,
        source_id,
        source_label: original.source_label,
        link_path: original.link_path,
        corrects_entry_id: original._id,
      });
    }
  };

  let original: Row | undefined;
  if (move) {
    original = originals[0];
    for (const date of new Set<string>(logged.map((row) => row.entry_date))) {
      const rows = logged.filter((row) => row.entry_date === date);
      await reverseNet(
        rows.reduce((sum, row) => sum + row.amount, 0),
        rows.reduce((sum, row) => sum + row.bank_amount, 0),
        date,
        originals.find((row) => row.entry_date === date) ?? original!
      );
    }
  } else if (current !== 0 || currentBank !== 0) {
    original = originals[0];
    await reverseNet(current, currentBank, entry_date, original);
  }
  if (amount !== 0) {
    await append(tx, {
      entry_date,
      amount,
      bank,
      category: input.category,
      counterparty: input.counterparty,
      source_table,
      source_id,
      source_label: input.label,
      link_path: input.link,
      corrects_entry_id: original?._id,
    });
  }
}

/** Cash, bank and total, confidential profit included. */
export async function accounts(reader: Reader): Promise<CompanyCapitalAccounts> {
  const { total, bank } = await totals(reader);
  return { cash: toRupees(total - bank), bank: toRupees(bank), total: toRupees(total) };
}

export function checkAccount(account: string) {
  if (account !== "cash" && account !== "bank") {
    throw new UserError("account must be cash or bank");
  }
}

/** Newest first; balances run over the whole log, not only the filtered rows. */
export async function log(reader: Reader, filter: LogFilter = {}): Promise<CapitalLogRow[]> {
  const { categories, from, to, account, limit = 25, offset = 0 } = filter;
  if (account != null) checkAccount(account);
  if (limit <= 0) return [];
  const { db, session } = reader;

  const match: Document = {};
  if (categories) match.category = { $in: categories };
  if (from || to) match.entry_date = { ...(from && { $gte: from }), ...(to && { $lte: to }) };
  if (account) match[`${account}_amount`] = { $ne: 0 };

  const running = (field: string) => ({
    $sum: field,
    window: { documents: ["unbounded", "current"] },
  });
  const rows = await entries(reader)
    .aggregate<Row>(
      [
        {
          $setWindowFields: {
            sortBy: { seq: 1 },
            output: {
              running_cash: running("$cash_amount"),
              running_bank: running("$bank_amount"),
            },
          },
        },
        { $match: match },
        { $setWindowFields: { output: { total_count: { $count: {} } } } },
        { $sort: { seq: -1 } },
        { $skip: offset },
        { $limit: limit },
        {
          $lookup: {
            from: "capital_entries",
            localField: "corrects_entry_id",
            foreignField: "_id",
            as: "corrected",
          },
        },
        {
          $lookup: {
            from: "capital_entries",
            localField: "_id",
            foreignField: "corrects_entry_id",
            pipeline: [{ $match: { category: "reversal" } }, { $limit: 1 }],
            as: "reversals",
          },
        },
      ],
      { session }
    )
    .toArray();

  // A balance is the capital at that moment, so it counts confidential profit active then.
  const hidden = await db.collection("confidential_profits").find({}, { session }).toArray();

  return rows.map((row) => {
    let cash = row.running_cash as number;
    let bank = row.running_bank as number;
    for (const profit of hidden) {
      if (profit.created_at > row.created_at) continue;
      if (profit.deleted_at && profit.deleted_at <= row.created_at) continue;
      if (profit.account === "bank") bank += profit.amount;
      else cash += profit.amount;
    }
    return {
      id: row._id,
      seq: row.seq,
      entry_date: row.entry_date,
      created_at: row.created_at.toISOString(),
      direction: row.direction,
      category: row.category,
      reason: row.reason,
      amount: toRupees(row.amount),
      source_label: row.source_label,
      counterparty: row.counterparty,
      link_path: row.link_path,
      note: row.note,
      corrects_entry_id: row.corrects_entry_id,
      corrects_label: row.corrected[0]?.source_label ?? null,
      is_reversed: row.reversals.length > 0,
      balance_after: toRupees(cash + bank),
      cash_amount: toRupees(row.cash_amount),
      bank_amount: toRupees(row.bank_amount),
      cash_after: toRupees(cash),
      bank_after: toRupees(bank),
      total_count: row.total_count,
    };
  });
}

const trimmed = (value: string | null | undefined) => value?.trim() || null;

function checkAmountAndDate(amount: number, date: string) {
  if (!(amount > 0)) throw new UserError("amount must be positive");
  if (!date) throw new UserError("date is required");
}

/** These four return the new entry's id. */
export async function deposit(tx: Tx, input: DepositInput): Promise<string> {
  const { amount, date, source } = input;
  checkAmountAndDate(amount, date);
  if (!["owner_funds", "bank_loan", "other"].includes(source)) {
    throw new UserError("source is required");
  }
  const note = trimmed(input.note);
  if (source === "other" && !note) throw new UserError("note is required");

  const bank = split(amount, input);
  await check(tx, amount, bank);
  return append(tx, {
    entry_date: date,
    amount,
    bank,
    category: "deposit",
    reason: source,
    counterparty: trimmed(input.received_from),
    source_label: `Deposit: ${source.replace("_", " ")}`,
    link_path: "/capital",
    note,
  });
}

export async function withdrawal(tx: Tx, input: WithdrawalInput): Promise<string> {
  const { amount, date, reason } = input;
  checkAmountAndDate(amount, date);
  if (reason !== "salary" && reason !== "other") throw new UserError("reason is required");
  const paidTo = trimmed(input.paid_to);
  const note = trimmed(input.note);
  if (reason === "salary" && !paidTo) throw new UserError("paid to is required for salary");
  if (reason === "other" && !note) throw new UserError("note is required");

  const bank = split(amount, input);
  await check(tx, -amount, -bank);
  return append(tx, {
    entry_date: date,
    amount: -amount,
    bank: -bank,
    category: "withdrawal",
    reason,
    counterparty: paidTo,
    source_label: `Withdrawal: ${reason}`,
    link_path: "/capital",
    note,
  });
}

export async function transfer(tx: Tx, input: TransferInput): Promise<string> {
  const { amount, date, from } = input;
  checkAmountAndDate(amount, date);
  checkAccount(from);

  const bank = from === "cash" ? amount : -amount;
  await check(tx, 0, bank);
  return append(tx, {
    entry_date: date,
    amount: 0,
    bank,
    category: "transfer",
    source_label: from === "cash" ? "Transfer: cash to bank" : "Transfer: bank to cash",
    link_path: "/capital",
    note: trimmed(input.note),
  });
}

export async function reverse(tx: Tx, input: ReverseInput): Promise<string> {
  await lock(tx, { capital: true });
  const options = { session: tx.session };
  const original = await entries(tx).findOne({ _id: input.entry_id }, options);
  if (!original) throw new UserError("capital entry not found");
  if (!["deposit", "withdrawal", "transfer"].includes(original.category)) {
    throw new UserError("only manual deposits, withdrawals and transfers can be reversed");
  }
  const done = await entries(tx).findOne(
    { corrects_entry_id: original._id, category: "reversal" },
    options
  );
  if (done) throw new UserError("entry already reversed");

  await check(tx, -original.amount, -original.bank_amount);
  return append(tx, {
    entry_date: todayIST(tx.now),
    amount: -original.amount,
    bank: -original.bank_amount,
    category: "reversal",
    counterparty: original.counterparty,
    source_label: original.source_label,
    link_path: "/capital",
    corrects_entry_id: original._id,
    note: trimmed(input.note),
  });
}
