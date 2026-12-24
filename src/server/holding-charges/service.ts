import "server-only";

import type { Document } from "mongodb";

import { todayIST } from "@/lib/date";
import type { HoldingCharge } from "@/lib/types";

import type { Reader, Split } from "../capital/service";
import * as cars from "../cars/service";
import { lock } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { dayText } from "../day-text";
import { UserError } from "../errors";
import * as investors from "../investors/service";
import { inr, toDbPaise, toRupees } from "../money";
import * as sales from "../sales/service";

/**
 * Refundable holding charges: a receivable with a `car_id`. It is part of the car's price,
 * so it comes back as capital, to the company or to an investor in the car, never as profit.
 * Amounts going in are integer paise; amounts coming out are rupees.
 * Every writer locks the car first, then the investor; the write gateway locks capital.
 */

export interface SetInput {
  car_id: string;
  amount: number;
  /** Who it comes back from; blank = "Seller". */
  from?: string | null;
}

/** `cash` and `bank` split the amount; absent = all cash. */
export interface ReceiveInput extends Split {
  id: string;
  received_on: string;
  /** Null = the company. */
  investor_id: string | null;
}

type Row = Document & { _id: string };

const TABLE = "receivables_payables";
const REFUND = "holding_charge_return";
const RECEIVED = "This holding charge is already received.";

const paiseOrNull = (paise: number | null | undefined) =>
  paise == null ? null : toDbPaise(paise);

const ofCar = ({ db, session }: Reader, car_id: string) =>
  db.collection<Row>(TABLE).findOne({ car_id, deleted_at: null }, { session });

/** The live holding charge with this id; a manual entry is not one. */
async function charge({ db, session }: Reader, id: string): Promise<Row> {
  const row = await db
    .collection<Row>(TABLE)
    .findOne({ _id: id, car_id: { $type: "string" }, deleted_at: null }, { session });
  if (!row) throw new UserError("holding charge not found");
  return row;
}

const liveSale = ({ db, session }: Reader, car_id: string) =>
  db.collection<Row>("car_sales").findOne({ car_id, deleted_at: null }, { session });

const party = ({ db, session }: Reader, id: string) =>
  db.collection<Row>("parties").findOne({ _id: id }, { session });

/** Adds the car's charge, or changes the pending one. */
export async function set(tx: Tx, input: SetInput): Promise<void> {
  const { car_id, amount } = input;
  await lock(tx, { car: car_id });
  const car = await cars.live(tx, "cars", car_id);
  if (!(amount > 0 && amount < car.purchase_price)) {
    throw new UserError(
      `The holding charge must be more than ₹0 and less than the price of ${inr(car.purchase_price)}.`
    );
  }
  const row = await ofCar(tx, car_id);
  if (row?.settled) throw new UserError(`${RECEIVED} Reopen it first.`);

  const name = [car.reg_no, car.make, car.model].filter((part) => part != null).join(" ");
  const fields = {
    counterparty: input.from?.trim() || "Seller",
    description: `Holding charge ${name}`.trim(),
    amount: toDbPaise(amount),
  };
  if (row) {
    await update(tx, TABLE, row._id, fields);
    return;
  }
  await insert(tx, TABLE, {
    ...fields,
    direction: "receivable",
    car_id,
    due_on: null,
    settled: false,
    settled_on: null,
    cash_amount: null,
    bank_amount: null,
  });
}

/** Removes the car's pending charge; nothing to do when it has none. */
export async function remove(tx: Tx, car_id: string): Promise<void> {
  await lock(tx, { car: car_id });
  const row = await ofCar(tx, car_id);
  if (!row) return;
  if (row.settled) throw new UserError(`${RECEIVED} Reopen it first.`);
  await update(tx, TABLE, row._id, { deleted_at: tx.now });
}

/** The checks on an investor receiver, after the car and the investor are locked. */
async function checkInvestor(tx: Tx, carId: string, investorId: string, day: string) {
  const inCar = (await cars.capitalRows(tx, carId)).find(
    (row) => row.party._id === investorId && row.party.kind === "investor"
  );
  if (!inCar) {
    const name = (await party(tx, investorId))?.name ?? "This investor";
    throw new UserError(`${name} has no money in this car.`);
  }

  const [approved] = (await sales.approvedFrom(tx, [investorId], day)).sort((a, b) =>
    b.to.localeCompare(a.to)
  );
  if (approved) {
    throw new UserError(
      `${approved.name}'s statement up to ${dayText(approved.to)} is approved. Pick a later date.`
    );
  }

  // By car, so another investor or a removed and re-added charge cannot slip in before it.
  const reversal = await tx.db
    .collection("ledger_entries")
    .find(
      { car_id: carId, type: REFUND, amount: { $lt: 0 }, deleted_at: null },
      { session: tx.session }
    )
    .sort({ date: -1 })
    .limit(1)
    .next();
  if (reversal && day < reversal.date) {
    throw new UserError(
      `The earlier receipt was reopened on ${dayText(reversal.date)}. Pick that date or later.`
    );
  }
}

export async function receive(tx: Tx, input: ReceiveInput): Promise<void> {
  const { id, received_on, investor_id } = input;
  const row = await charge(tx, id);
  await lock(tx, { car: row.car_id });
  if (row.settled) throw new UserError(RECEIVED);

  const sale = await liveSale(tx, row.car_id);
  if (!sale) throw new UserError("Sell the car first.");
  if (received_on > todayIST(tx.now)) throw new UserError("The date cannot be in the future.");
  if (received_on < sale.sold_on) {
    throw new UserError(`The date cannot be before the sale on ${dayText(sale.sold_on)}.`);
  }
  if (investor_id !== null) {
    await lock(tx, { parties: [investor_id] });
    await checkInvestor(tx, row.car_id, investor_id, received_on);
  }

  // The write gateway checks the split and moves company capital when no investor received.
  const saved = await update(tx, TABLE, id, {
    settled: true,
    settled_on: received_on,
    received_by_party_id: investor_id,
    cash_amount: paiseOrNull(input.cash),
    bank_amount: paiseOrNull(input.bank),
  });
  if (investor_id === null) return;
  await insert(tx, "ledger_entries", {
    party_id: investor_id,
    car_id: row.car_id,
    type: REFUND,
    amount: toDbPaise(row.amount),
    cash_amount: toDbPaise(saved!.cash_amount),
    date: received_on,
    ref: id,
  });
}

/** Takes the money back from the accounts it went into, and makes the entry pending. */
export async function reopen(tx: Tx, id: string): Promise<void> {
  const row = await charge(tx, id);
  await lock(tx, { car: row.car_id });
  if (!row.settled) throw new UserError("This holding charge is not received yet.");

  const pending = { settled: false, settled_on: null, received_by_party_id: null };
  const investorId: string | null = row.received_by_party_id ?? null;
  if (investorId === null) {
    // The write gateway posts the reversal dated today and checks total, cash and bank.
    await update(tx, TABLE, id, pending);
    return;
  }

  await lock(tx, { parties: [investorId] });
  const today = todayIST(tx.now);
  const [approved] = await sales.approvedFrom(tx, [investorId], today);
  if (approved) {
    throw new UserError(
      `${approved.name}'s statement up to ${dayText(approved.to)} is approved. Reopen this tomorrow.`
    );
  }
  const investor = (await party(tx, investorId))!;
  const before = await investors.accounts(tx, investorId);
  if (row.amount > before.free) {
    throw new UserError(`${investor.name} has only ₹${toRupees(before.free).toFixed(2)} free`);
  }
  await insert(tx, "ledger_entries", {
    party_id: investorId,
    car_id: row.car_id,
    type: REFUND,
    amount: toDbPaise(-row.amount),
    cash_amount: toDbPaise(0 - row.cash_amount),
    date: today,
    ref: id,
  });
  await investors.checkAccounts(tx, investor, before);
  await update(tx, TABLE, id, pending);
}

async function toCharge(reader: Reader, row: Row): Promise<HoldingCharge> {
  const { db, session } = reader;
  // One after the other: a transaction does not allow Promise.all.
  const car = await db.collection<Row>("cars").findOne({ _id: row.car_id }, { session });
  const sale = await liveSale(reader, row.car_id);
  const company = String((await cars.company(reader)).name);
  const receiver = row.received_by_party_id
    ? String((await party(reader, row.received_by_party_id))?.name)
    : company;
  const receivers =
    !row.settled && sale
      ? (await cars.capitalRows(reader, row.car_id))
          .filter(({ party }) => party.kind === "investor")
          .map(({ party }) => ({ party_id: party._id, party_name: String(party.name) }))
      : [];

  return {
    id: row._id,
    car_id: row.car_id,
    reg_no: car?.reg_no ?? null,
    amount: toRupees(row.amount),
    counterparty: row.counterparty,
    sold_on: sale?.sold_on ?? null,
    received_on: row.settled_on,
    received_by: row.settled ? receiver : null,
    company,
    receivers,
  };
}

/** Every car's charge: pending ones first, oldest first. */
export async function list(reader: Reader): Promise<HoldingCharge[]> {
  const rows = await reader.db
    .collection<Row>(TABLE)
    .find({ car_id: { $type: "string" }, deleted_at: null }, { session: reader.session })
    .sort({ settled: 1, created_at: 1 })
    .toArray();
  const charges: HoldingCharge[] = [];
  for (const row of rows) charges.push(await toCharge(reader, row));
  return charges;
}

export async function forCar(reader: Reader, car_id: string): Promise<HoldingCharge | null> {
  const row = await ofCar(reader, car_id);
  return row ? toCharge(reader, row) : null;
}
