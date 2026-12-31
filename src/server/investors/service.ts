import "server-only";

import type { Document } from "mongodb";

import type {
  CapitalAccount,
  InvestorFreeBalance,
  InvestorPosition,
  InvestorTotals,
  LedgerEntry,
  Party,
} from "@/lib/types";

import { checkAccount, split, type Reader, type Split } from "../capital/service";
import { lock } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert } from "../db/write";
import { dayText } from "../day-text";
import { UserError } from "../errors";
import { inr, toDbPaise, toRupees } from "../money";

/**
 * Investor accounts. Amounts going in are integer paise; amounts coming out are rupees.
 * Positions are derived from the ledger, contributions and expenses, never stored.
 */

/** `cash` and `bank` split the opening deposit; absent = all cash. */
export interface CreateInput extends Split {
  name: string;
  phone?: string | null;
  notes?: string | null;
  /** Paise; absent or 0 = no opening deposit. */
  initial?: number | null;
  date: string;
}

/** A deposit or a withdrawal; the amount is positive paise either way. */
export interface MovementInput extends Split {
  party_id: string;
  amount: number;
  date: string;
  note?: string | null;
}

export interface TransferInput {
  party_id: string;
  amount: number;
  date: string;
  from: CapitalAccount;
  note?: string | null;
}

/** Paise. `bank` is `free - cash`. */
export interface Accounts {
  free: number;
  cash: number;
  bank: number;
}

export type HistoryEntry = LedgerEntry & { cars: { reg_no: string | null } | null };

type Row = Document & { _id: string };

const parties = ({ db }: Reader) => db.collection<Row>("parties");

/** What Postgres said when `select ... into strict` found nothing. */
const noRows = () => new UserError("query returned no rows");

/** `amount` and `cash`, its cash part, are signed. */
async function movementRow(
  tx: Tx,
  party_id: string,
  type: "deposit" | "withdrawal" | "transfer",
  amount: number,
  cash: number,
  date: string,
  ref: string
): Promise<string> {
  const row = await insert(tx, "ledger_entries", {
    party_id,
    car_id: null,
    type,
    amount: toDbPaise(amount),
    cash_amount: toDbPaise(cash),
    date,
    ref,
  });
  return row._id;
}

/** Approved statements of the investors among `partyIds` that end on or after `day`. */
export async function approvedFrom({ db, session }: Reader, partyIds: string[], day: string) {
  const investorRows = await db
    .collection<Row>("parties")
    .find({ _id: { $in: partyIds }, kind: "investor" }, { session })
    .toArray();
  const names = new Map(investorRows.map((party) => [party._id, String(party.name)]));
  const statements = await db
    .collection("statements")
    .find(
      {
        party_id: { $in: [...names.keys()] },
        status: "approved",
        deleted_at: null,
        period_to: { $gte: day },
      },
      { session }
    )
    .toArray();
  return statements.map((row) => ({
    name: names.get(row.party_id)!,
    from: String(row.period_from),
    to: String(row.period_to),
  }));
}

/**
 * Refuses a new entry dated `day` when a statement of one of the investors is approved up to
 * that day or later. The caller locks the parties first, as approval does.
 */
export async function checkNotApproved(
  reader: Reader,
  partyIds: string[],
  day: string
): Promise<void> {
  const [latest] = (await approvedFrom(reader, partyIds, day)).sort(
    (a, b) => b.to.localeCompare(a.to) || a.name.localeCompare(b.name, "en-IN")
  );
  if (latest) {
    throw new UserError(
      `${latest.name}'s statement up to ${dayText(latest.to)} is approved. Pick a later date.`
    );
  }
}

/** Returns the new party's id. */
export async function create(tx: Tx, input: CreateInput): Promise<string> {
  const name = input.name?.trim();
  if (!name) throw new UserError("investor name is required");

  // No lock: nobody else can see the new party before this transaction commits.
  const { _id } = await insert(tx, "parties", {
    kind: "investor",
    name,
    phone: input.phone ?? null,
    notes: input.notes ?? null,
  });
  const initial = input.initial ?? 0;
  if (initial > 0) {
    const cash = initial - split(initial, input);
    await movementRow(tx, _id, "deposit", initial, cash, input.date, "initial_deposit");
  }
  return _id;
}

/** Check the amount, lock the party, then check that it is a live investor. */
async function checkMovement(tx: Tx, { party_id, amount }: MovementInput, plural: string) {
  if (!(amount > 0)) throw new UserError("amount must be positive");
  await lock(tx, { parties: [party_id] });
  const party = await parties(tx).findOne(
    { _id: party_id, deleted_at: null },
    { session: tx.session }
  );
  if (!party) throw noRows();
  if (party.kind !== "investor") throw new UserError(`${plural} are for investors only`);
  return party;
}

/** Returns the new ledger row's id. */
export async function deposit(tx: Tx, input: MovementInput): Promise<string> {
  await checkMovement(tx, input, "deposits");
  const { party_id, amount, date, note } = input;
  await checkNotApproved(tx, [party_id], date);
  const cash = amount - split(amount, input);
  return movementRow(tx, party_id, "deposit", amount, cash, date, note ?? "deposit");
}

/**
 * Free balance in paise: the whole ledger minus the money in unsold cars. A writer that
 * acts on it must lock the party first.
 */
export async function freeBalance(reader: Reader, partyId: string): Promise<number> {
  const ledger = await ledgerSums(reader, [partyId]);
  const inCars = await carSums(reader, [partyId]);
  return (ledger.get(partyId)?.all ?? 0) - (inCars.get(partyId) ?? 0);
}

/**
 * Signed cash per party, paise: the cash of the ledger, minus the cash put into cars (not
 * into a removed unsold car), plus the cash that sales returned.
 */
async function cashSums(reader: Reader, ids: string[]): Promise<Map<string, number>> {
  const { db, session } = reader;
  const removed = await db
    .collection<Row>("cars")
    .find(
      { deleted_at: { $ne: null }, status: { $ne: "Sold" } },
      { session, projection: { _id: 1 } }
    )
    .toArray();
  const gone = removed.map((car) => car._id);

  const totals = new Map<string, number>();
  for (const [id, row] of await ledgerSums(reader, ids)) totals.set(id, row.cash);

  const add = async (collection: string, pipeline: Document[], sign: 1 | -1) => {
    const rows = await db
      .collection(collection)
      .aggregate<{ _id: string; total: number }>(pipeline, { session })
      .toArray();
    for (const row of rows) totals.set(row._id, (totals.get(row._id) ?? 0) + sign * row.total);
  };
  const spent = (party: string): Document[] => [
    { $match: { [party]: { $in: ids }, car_id: { $nin: gone }, deleted_at: null } },
    { $group: { _id: `$${party}`, total: { $sum: "$cash_amount" } } },
  ];
  const mine = { "investor_returns.party_id": { $in: ids } };

  await add("car_contributions", spent("party_id"), -1);
  await add("car_expenses", spent("paid_by_party_id"), -1);
  await add(
    "car_sales",
    [
      { $match: { deleted_at: null, ...mine } },
      { $unwind: "$investor_returns" },
      { $match: mine },
      {
        $group: {
          _id: "$investor_returns.party_id",
          total: { $sum: "$investor_returns.cash" },
        },
      },
    ],
    1
  );
  return totals;
}

/** One investor's free, cash and bank balances. A writer must lock the party first. */
export async function accounts(reader: Reader, partyId: string): Promise<Accounts> {
  const free = await freeBalance(reader, partyId);
  const cash = (await cashSums(reader, [partyId])).get(partyId) ?? 0;
  return { free, cash, bank: free - cash };
}

/**
 * Run after a write, with the balances read before it: throws when cash or bank is below 0
 * and lower than it was. A sale may leave both short while the free balance is below 0.
 */
export async function checkAccounts(
  tx: Tx,
  party: Document & { _id: string },
  before: Accounts,
  { sale = false }: { sale?: boolean } = {}
): Promise<void> {
  const after = await accounts(tx, party._id);
  if (sale && after.free < 0) return;
  for (const [account, where] of [
    ["cash", "Not enough cash"],
    ["bank", "Not enough in bank"],
  ] as const) {
    if (after[account] < 0 && after[account] < before[account]) {
      throw new UserError(
        `${where} for ${party.name}: available ${inr(before[account])}, this needs ${inr(before[account] - after[account])}.`
      );
    }
  }
}

/**
 * One party's ledger total and money in unsold cars, paise, for the sale preview: without
 * the rows of sale `ref` and without the money in `car`.
 */
export async function holdings(
  reader: Reader,
  partyId: string,
  except: { ref?: string; car?: string }
): Promise<{ total: number; inCars: number }> {
  const ledger = await ledgerSums(reader, [partyId], except.ref);
  const inCars = await carSums(reader, [partyId], except.car);
  return { total: ledger.get(partyId)?.all ?? 0, inCars: inCars.get(partyId) ?? 0 };
}

/** Returns the new ledger row's id. */
export async function withdraw(tx: Tx, input: MovementInput): Promise<string> {
  const party = await checkMovement(tx, input, "withdrawals");
  const { party_id, amount, date, note } = input;
  await checkNotApproved(tx, [party_id], date);

  // Every ledger type counts here, as in the SQL withdrawal.
  const before = await accounts(tx, party_id);
  if (amount > before.free) {
    throw new UserError(
      `withdrawal exceeds free balance (free: ${toRupees(before.free).toFixed(2)})`
    );
  }
  const cash = amount - split(amount, input);
  const id = await movementRow(
    tx,
    party_id,
    "withdrawal",
    -amount,
    -cash,
    date,
    note ?? "withdrawal"
  );
  await checkAccounts(tx, party, before);
  return id;
}

/** Moves money between an investor's cash and bank. Returns the new ledger row's id. */
export async function transfer(tx: Tx, input: TransferInput): Promise<string> {
  const { party_id, amount, date, from, note } = input;
  checkAccount(from);
  const party = await checkMovement(tx, input, "transfers");
  const before = await accounts(tx, party_id);
  const cash = from === "cash" ? -amount : amount;
  const id = await movementRow(tx, party_id, "transfer", 0, cash, date, note ?? "transfer");
  await checkAccounts(tx, party, before);
  return id;
}

interface LedgerSums {
  _id: string;
  all: number;
  deposited: number;
  withdrawn: number;
  profit: number;
  loss: number;
  returned: number;
  cash: number;
}

/** Signed paise per party. */
async function ledgerSums({ db, session }: Reader, ids: string[], exceptRef?: string) {
  const of = (...types: string[]) => ({
    $sum: { $cond: [{ $in: ["$type", types] }, "$amount", 0] },
  });
  const rows = await db
    .collection("ledger_entries")
    .aggregate<LedgerSums>(
      [
        {
          $match: {
            party_id: { $in: ids },
            deleted_at: null,
            ...(exceptRef && { ref: { $ne: exceptRef } }),
          },
        },
        {
          $group: {
            _id: "$party_id",
            all: { $sum: "$amount" },
            deposited: of("deposit", "capital_in"),
            withdrawn: of("withdrawal", "payout"),
            profit: of("profit_share"),
            loss: of("loss_share", "loss_absorbed"),
            returned: of("holding_charge_return"),
            cash: { $sum: "$cash_amount" },
          },
        },
      ],
      { session }
    )
    .toArray();
  return new Map(rows.map((row) => [row._id, row]));
}

/** Paise per party in cars not yet sold: contributions plus expenses paid. */
async function carSums({ db, session }: Reader, ids: string[], exceptCar?: string) {
  const unsold = await db
    .collection<Row>("cars")
    .find({ deleted_at: null, status: { $ne: "Sold" } }, { session, projection: { _id: 1 } })
    .toArray();
  const cars = unsold.map((car) => car._id).filter((id) => id !== exceptCar);

  const totals = new Map<string, number>();
  const add = async (collection: string, party: string) => {
    const rows = await db
      .collection(collection)
      .aggregate<{ _id: string; total: number }>(
        [
          { $match: { [party]: { $in: ids }, car_id: { $in: cars }, deleted_at: null } },
          { $group: { _id: `$${party}`, total: { $sum: "$amount" } } },
        ],
        { session }
      )
      .toArray();
    for (const row of rows) totals.set(row._id, (totals.get(row._id) ?? 0) + row.total);
  };
  // One after the other: a transaction does not allow Promise.all.
  await add("car_contributions", "party_id");
  await add("car_expenses", "paid_by_party_id");
  return totals;
}

/**
 * One party's profit shares, loss shares and money in unsold cars, signed paise as stored:
 * a loss is negative. Nothing is clamped.
 */
export async function sums(
  reader: Reader,
  partyId: string
): Promise<{ profit: number; loss: number; inCars: number }> {
  const ledger = await ledgerSums(reader, [partyId]);
  const inCars = await carSums(reader, [partyId]);
  const row = ledger.get(partyId);
  return { profit: row?.profit ?? 0, loss: row?.loss ?? 0, inCars: inCars.get(partyId) ?? 0 };
}

/** An investor's profit and loss as shown: paise, neither below 0. */
function shown(row: LedgerSums | undefined): { profit: number; loss: number } {
  return {
    profit: Math.max(row?.profit ?? 0, 0),
    loss: Math.abs(Math.min(row?.loss ?? 0, 0)),
  };
}

async function positionsOf(reader: Reader, investors: Row[]): Promise<InvestorPosition[]> {
  const ids = investors.map((party) => party._id);
  const ledger = await ledgerSums(reader, ids);
  const inCars = await carSums(reader, ids);
  const cashes = await cashSums(reader, ids);

  return investors.map((party) => {
    const sums = ledger.get(party._id);
    const deposited = sums?.deposited ?? 0;
    const withdrawn = sums?.withdrawn ?? 0;
    const profit = sums?.profit ?? 0;
    const loss = sums?.loss ?? 0;
    const returned = sums?.returned ?? 0;
    // Signed: withdrawals and losses are stored negative, and a sale edit reverses shares.
    const total = deposited + withdrawn + profit + loss + returned;
    const tied = inCars.get(party._id) ?? 0;
    const cash = cashes.get(party._id) ?? 0;
    return {
      party_id: party._id,
      party_name: party.name,
      deposited: toRupees(deposited),
      withdrawn: toRupees(Math.abs(withdrawn)),
      profit: toRupees(shown(sums).profit),
      loss: toRupees(shown(sums).loss),
      holding_charge_returned: toRupees(returned),
      total_capital: toRupees(total),
      in_cars: toRupees(tied),
      free_balance: toRupees(total - tied),
      net_value: toRupees(total),
      cash: toRupees(cash),
      bank: toRupees(total - tied - cash),
    };
  });
}

const liveInvestor = { kind: "investor", deleted_at: null };

const findInvestor = (reader: Reader, partyId: string) =>
  parties(reader).findOne({ _id: partyId, ...liveInvestor }, { session: reader.session });

/** The party row of an investor; null for the company, a removed or an unknown id. */
export async function investor(reader: Reader, partyId: string): Promise<Party | null> {
  const row = await findInvestor(reader, partyId);
  if (!row) return null;
  return {
    id: row._id,
    kind: row.kind,
    name: row.name,
    phone: row.phone,
    notes: row.notes,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
  };
}

export async function position(reader: Reader, partyId: string): Promise<InvestorPosition> {
  const row = await findInvestor(reader, partyId);
  if (!row) throw noRows();
  return (await positionsOf(reader, [row]))[0];
}

/** Every investor, by name. */
export async function positions(reader: Reader): Promise<InvestorPosition[]> {
  const rows = await parties(reader).find(liveInvestor, { session: reader.session }).toArray();
  // Not a database sort: that one puts "a" after "Z".
  rows.sort((a, b) => a.name.localeCompare(b.name, "en-IN"));
  return positionsOf(reader, rows);
}

/** Over all live investors, added in paise; profit and loss as each position shows them. */
export async function totals(reader: Reader): Promise<InvestorTotals> {
  const rows = await parties(reader).find(liveInvestor, { session: reader.session }).toArray();
  const ledger = await ledgerSums(
    reader,
    rows.map((party) => party._id)
  );

  let deposited = 0;
  let profit = 0;
  let loss = 0;
  for (const row of ledger.values()) {
    deposited += row.deposited;
    profit += shown(row).profit;
    loss += shown(row).loss;
  }
  return {
    deposited: toRupees(deposited),
    profit: toRupees(profit),
    loss: toRupees(loss),
    net_return: toRupees(profit - loss),
  };
}

/** Investors with a free balance above 0, by name: the car funding dropdown. */
export async function freeBalances(reader: Reader): Promise<InvestorFreeBalance[]> {
  return (await positions(reader))
    .filter((row) => row.free_balance > 0)
    .map(({ party_id, party_name, free_balance, cash, bank }) => ({
      party_id,
      party_name,
      free_balance,
      cash,
      bank,
    }));
}

/** One investor's ledger, newest first, without confidential rows. */
export async function history(reader: Reader, partyId: string): Promise<HistoryEntry[]> {
  const { db, session } = reader;
  const rows = await db
    .collection<Row>("ledger_entries")
    .aggregate<Row>(
      [
        { $match: { party_id: partyId, type: { $ne: "confidential" }, deleted_at: null } },
        { $sort: { date: -1, created_at: -1, line_no: -1 } },
        { $lookup: { from: "cars", localField: "car_id", foreignField: "_id", as: "car" } },
      ],
      { session }
    )
    .toArray();

  // Cash and bank are known for money moved by hand and for returned holding charges; rows
  // without a split are all bank.
  const parts = (row: Row) => {
    const cash: number = row.cash_amount ?? 0;
    if (["deposit", "withdrawal", "holding_charge_return"].includes(row.type)) {
      return { cash_amount: toRupees(cash), bank_amount: toRupees(row.amount - cash) };
    }
    if (row.type === "transfer") {
      return { cash_amount: toRupees(cash), bank_amount: toRupees(-cash) };
    }
    return { cash_amount: null, bank_amount: null };
  };

  return rows.map((row) => ({
    id: row._id,
    party_id: row.party_id,
    car_id: row.car_id,
    type: row.type,
    amount: toRupees(row.amount),
    ...parts(row),
    date: row.date,
    ref: row.ref,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
    cars: row.car[0] ? { reg_no: row.car[0].reg_no } : null,
  }));
}
