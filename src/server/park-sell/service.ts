import "server-only";

import type { Document } from "mongodb";

import { yearError } from "@/lib/car";
import { todayIST } from "@/lib/date";
import { cleanRegNo, regNoError } from "@/lib/reg-no";
import type { PsCar, PsCarStatus } from "@/lib/types";

import type { Reader, Split } from "../capital/service";
import type { Tx } from "../db/tx";
import { insert, update as write } from "../db/write";
import { UserError } from "../errors";
import { inr, toDbPaise, toRupees } from "../money";

/**
 * Park & Sell: other people's cars, not stock and not an investment. Income = final price -
 * owner's money, only when Sold; the write gateway keeps company capital in step with it.
 * Amounts going in are integer paise; amounts coming out are rupees. Two writers of one car
 * conflict on its row, so the second is retried on fresh data.
 */

export interface PsCarInput {
  owner_name: string;
  owner_phone?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  reg_no?: string | null;
}

/** A status the owner sets directly; Sold comes only from `recordSale`. */
export type ListingStatus = Exclude<PsCarStatus, "Sold">;

/** `cash` and `bank` split our share, which with `owner_paid` makes `final_price`. */
export interface PsSaleInput extends Split {
  id: string;
  final_price: number;
  owner_paid: number;
  our_share: number;
}

type Row = Document & { _id: string };

const cars = ({ db }: Reader) => db.collection<Row>("ps_cars");

const find = (tx: Tx, id: string) =>
  cars(tx).findOne({ _id: id, deleted_at: null }, { session: tx.session });

/** Newest first. */
export async function list(reader: Reader): Promise<PsCar[]> {
  const rows = await cars(reader)
    .find({ deleted_at: null }, { session: reader.session })
    .sort({ created_at: -1 })
    .toArray();
  return rows.map((row) => ({
    id: row._id,
    owner_name: row.owner_name,
    owner_phone: row.owner_phone,
    make: row.make ?? null,
    model: row.model ?? null,
    year: row.year ?? null,
    reg_no: row.reg_no ?? null,
    status: row.status,
    final_price: row.final_price === null ? null : toRupees(row.final_price),
    owner_paid: row.owner_paid === null ? null : toRupees(row.owner_paid),
    sold_on: row.sold_on,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
  }));
}

/** Income of all Sold cars, rupees. */
export async function income({ db, session }: Reader): Promise<number> {
  const [row] = await db
    .collection("ps_cars")
    .aggregate<{ total: number }>(
      [
        { $match: { status: "Sold", deleted_at: null } },
        {
          $group: {
            _id: null,
            total: { $sum: { $subtract: ["$final_price", "$owner_paid"] } },
          },
        },
      ],
      { session }
    )
    .toArray();
  return toRupees(row?.total ?? 0);
}

/** Without `detailsRequired` the car details may all be blank, but not only some of them. */
function fields(input: PsCarInput, detailsRequired: boolean) {
  const owner_name = input.owner_name.trim();
  if (!owner_name) throw new UserError("Enter the owner's name.");
  const make = input.make?.trim() || null;
  const model = input.model?.trim() || null;
  const year = input.year ?? null;
  const reg_no = cleanRegNo(input.reg_no ?? "") || null;
  if (detailsRequired || make || model || year !== null || reg_no) {
    if (!make) throw new UserError("Enter the make.");
    if (!model) throw new UserError("Enter the model.");
    if (year === null) throw new UserError("Enter the year.");
  }
  const invalid = yearError(String(year ?? "")) ?? regNoError(reg_no ?? "");
  if (invalid) throw new UserError(invalid);
  return { owner_name, owner_phone: input.owner_phone?.trim() || null, make, model, year, reg_no };
}

/** Returns the new car's id. */
export async function create(tx: Tx, input: PsCarInput): Promise<string> {
  const row = await insert(tx, "ps_cars", {
    ...fields(input, true),
    status: "Available",
    final_price: null,
    owner_paid: null,
    sold_on: null,
  });
  return row._id;
}

export async function update(tx: Tx, id: string, input: PsCarInput): Promise<void> {
  const car = await find(tx, id);
  if (!car) throw new UserError("car not found");
  // A listing stored without details may stay without them.
  await write(tx, "ps_cars", id, fields(input, Boolean(car.make)));
}

/** Does nothing when the car is no longer in the status the screen showed. */
export async function setStatus(
  tx: Tx,
  { id, from, status }: { id: string; from: ListingStatus; status: ListingStatus }
): Promise<void> {
  const car = await find(tx, id);
  if (car?.status !== from) return;
  await write(tx, "ps_cars", id, { status });
}

/** Dated today in India. */
export async function recordSale(tx: Tx, input: PsSaleInput): Promise<void> {
  const { id, final_price, owner_paid, our_share, cash, bank } = input;
  if (!(final_price > 0)) throw new UserError("final_price must be positive");
  if (!(owner_paid > 0)) throw new UserError("The owner's money must be above zero.");
  if (owner_paid > final_price || !(our_share >= 0)) {
    throw new UserError("The owner's money cannot be more than the sold price.");
  }
  if (owner_paid + our_share !== final_price) {
    throw new UserError(
      `Owner's money ${inr(owner_paid)} + our share ${inr(our_share)} ` +
        `must equal the sold price ${inr(final_price)}.`
    );
  }
  const car = await find(tx, id);
  if (car?.status !== "Available" && car?.status !== "Reserved") {
    throw new UserError("car not found or not in a sellable status");
  }
  await write(
    tx,
    "ps_cars",
    id,
    {
      status: "Sold",
      final_price: toDbPaise(final_price),
      owner_paid: toDbPaise(owner_paid),
      sold_on: todayIST(tx.now),
      cash_amount: cash == null ? null : toDbPaise(cash),
      bank_amount: bank == null ? null : toDbPaise(bank),
    },
    { bySale: true }
  );
}

export async function cancelSale(tx: Tx, id: string): Promise<void> {
  const car = await find(tx, id);
  if (car?.status !== "Sold") throw new UserError("car not found or not currently sold");
  await write(
    tx,
    "ps_cars",
    id,
    { status: "Available", final_price: null, owner_paid: null, sold_on: null },
    { bySale: true }
  );
}
