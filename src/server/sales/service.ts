import "server-only";

import type { Document } from "mongodb";

import { todayIST } from "@/lib/date";
import type { SalePreview, SalePreviewParty } from "@/lib/types";

import { split, type Reader, type Split } from "../capital/service";
import * as cars from "../cars/service";
import { lock } from "../db/locks";
import { clock, type Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { dayText } from "../day-text";
import { UserError } from "../errors";
import * as investors from "../investors/service";
import { toDbPaise, toRupees } from "../money";

/** Car sales. Amounts going in are integer paise; amounts coming out are rupees. */

export interface ShareInput {
  party_id: string;
  /** Paise of the profit or loss, unsigned. */
  amount: number;
}

export interface PreviewInput {
  car_id: string;
  sale_price: number;
  /** Absent or [] on a company-only car = all to the company. */
  shares?: ShareInput[];
}

/** `cash` and `bank` split what the company gets back or pays. */
export interface RecordInput extends PreviewInput, Split {
  sold_on: string;
  buyer?: string | null;
}

type Row = Document & { _id: string };

/** As Postgres prints a numeric(14,2). */
const text = (paise: number) => toRupees(paise).toFixed(2);

/** A `SalePreview` in paise. */
interface Numbers {
  cost: number;
  result: number;
  company_return: number;
  parties: (Pick<SalePreviewParty, "party_id" | "party_name" | "party_kind"> & {
    capital_in_car: number;
    share: number;
    new_total_capital: number | null;
    new_free_balance: number | null;
  })[];
  errors: string[];
  warnings: string[];
}

async function calculate(reader: Reader, input: PreviewInput): Promise<Numbers> {
  const { db, session } = reader;
  const { car_id, sale_price } = input;
  const car = await cars.live(reader, "cars", car_id);
  const company = await cars.company(reader);
  // A car that already has a sale is being edited: ignore that sale's ledger rows.
  const sale = await db
    .collection<Row>("car_sales")
    .findOne({ car_id, deleted_at: null }, { session });

  const inCar = new Map(
    (await cars.capitalRows(reader, car_id)).map(({ party, contributions, expenses }) => [
      party._id,
      { name: party.name, kind: party.kind, cap: contributions + expenses },
    ])
  );
  const cost = [...inCar.values()].reduce((sum, row) => sum + row.cap, 0);
  const result = sale_price - cost;
  const absResult = Math.abs(result);
  const word = result >= 0 ? "profit" : "loss";

  let shares = input.shares ?? [];
  if (car.kind === "company_owned" && shares.length === 0 && absResult > 0) {
    shares = [{ party_id: company._id, amount: absResult }];
  }
  // On an edit, a party left out of the shares takes 0 and is still checked,
  // because removing the old share can push its capital below zero.
  if (sale) {
    const left = [...inCar.keys()]
      .filter((id) => !shares.some((share) => share.party_id === id))
      .sort();
    shares = [...shares, ...left.map((party_id) => ({ party_id, amount: 0 }))];
  }

  const parties: Numbers["parties"] = [];
  const errors: string[] = [];
  const warnings: string[] = [];

  // Each row is checked alone, so a repeated party would pass limits its total breaks.
  const repeated = shares.find(
    ({ party_id }, index) => shares.findIndex((share) => share.party_id === party_id) < index
  );
  if (repeated) {
    const party =
      inCar.get(repeated.party_id) ??
      (await db.collection<Row>("parties").findOne({ _id: repeated.party_id }, { session }));
    errors.push(`${party?.name ?? repeated.party_id} is listed more than once in the shares`);
  }

  // An edit to break-even still has to be checked.
  if (absResult > 0 || sale) {
    let sum = 0;
    for (const { party_id, amount: share } of shares) {
      const held = inCar.get(party_id);
      if (!held) {
        const party = await db
          .collection<Row>("parties")
          .findOne({ _id: party_id }, { session });
        errors.push(`${party?.name ?? party_id} has no capital in this car`);
        continue;
      }
      if (share < 0) errors.push("share amounts cannot be negative");
      if (share > absResult) {
        errors.push(`cannot be more than the total ${word} ₹${text(absResult)}`);
      }
      sum += share;

      const { name, kind, cap } = held;
      let total: number | null = null;
      let free: number | null = null;
      if (kind === "investor") {
        const now = await investors.holdings(reader, party_id, {
          ref: sale?._id,
          car: car_id,
        });
        total = result >= 0 ? now.total + share : now.total - share;
        free = total - now.inCars;

        if (total < 0) {
          const below = `${name}'s total capital would go below zero (−₹${text(-total)}).`;
          errors.push(
            result >= 0
              ? `${below} ${name} has already withdrawn money this change would take back.`
              : `${below} The most ${name} can take is ₹${text(now.total)}. Give the rest to the company.`
          );
        } else if (free < 0) {
          warnings.push(
            `${name}'s free balance will be −₹${text(-free)}. ${name} can't invest or withdraw until it is back above zero.`
          );
        }
      }

      parties.push({
        party_id,
        party_name: name,
        party_kind: kind,
        capital_in_car: cap,
        share,
        new_total_capital: total,
        new_free_balance: free,
      });
    }
    if (sum !== absResult) {
      errors.push(`shares sum to ₹${text(sum)} but ${word} is ₹${text(absResult)}`);
    }
  }

  const companyShare = parties
    .filter((row) => row.party_id === company._id)
    .reduce((sum, row) => sum + row.share, 0);
  const companyReturn =
    (inCar.get(company._id)?.cap ?? 0) + (result >= 0 ? companyShare : -companyShare);

  return { cost, result, company_return: companyReturn, parties, errors, warnings };
}

const rupeesOrNull = (paise: number | null) => (paise == null ? null : toRupees(paise));

/** The numbers, errors and warnings of a sale, without writing. */
export async function preview(reader: Reader, input: PreviewInput): Promise<SalePreview> {
  const numbers = await calculate(reader, input);
  return {
    cost: toRupees(numbers.cost),
    result: toRupees(numbers.result),
    company_return: toRupees(numbers.company_return),
    parties: numbers.parties.map((row) => ({
      ...row,
      capital_in_car: toRupees(row.capital_in_car),
      share: toRupees(row.share),
      new_total_capital: rupeesOrNull(row.new_total_capital),
      new_free_balance: rupeesOrNull(row.new_free_balance),
    })),
    errors: numbers.errors,
    warnings: numbers.warnings,
  };
}

/** Returns the new sale's id. */
export async function record(tx: Tx, input: RecordInput): Promise<string> {
  const { car_id, sale_price, sold_on } = input;
  await lock(tx, { car: car_id });
  if (!(sale_price > 0)) throw new UserError("sale_price must be positive");
  if (sold_on > todayIST(tx.now)) throw new UserError("Sale date cannot be in the future.");
  const car = await cars.live(tx, "cars", car_id);
  if (car.status === "Sold") throw new UserError("car already sold");

  // Lock before reading the money, so the preview below cannot go stale.
  const withMoney = await cars.capitalRows(tx, car_id);
  await lock(tx, { parties: withMoney.map((row) => row.party._id), capital: true });

  const numbers = await calculate(tx, input);
  if (numbers.errors.length > 0) throw new UserError(numbers.errors[0]);

  const { result } = numbers;
  const returned = Math.abs(numbers.company_return);
  const bank = split(returned, input);

  const { _id } = await insert(tx, "car_sales", {
    car_id,
    sale_price: toDbPaise(sale_price),
    sold_on,
    buyer: input.buyer ?? null,
    version: 1,
    return_cash: toDbPaise(returned - bank),
    return_bank: toDbPaise(bank),
    entry_date: null,
  });
  await update(tx, "cars", car_id, { status: "Sold" }, { bySale: true });

  if (result !== 0) {
    for (const { party_id, share } of numbers.parties) {
      if (share > 0) {
        await insert(tx, "ledger_entries", {
          party_id,
          car_id,
          type: result >= 0 ? "profit_share" : "loss_share",
          amount: toDbPaise(result >= 0 ? share : -share),
          date: sold_on,
          ref: _id,
        });
      }
      await insert(tx, "car_sale_shares", {
        sale_id: _id,
        party_id,
        amount: toDbPaise(share),
        version: 1,
      });
    }
  }
  return _id;
}

export interface EditInput extends RecordInput {
  /** Absent or null = `entryDate` of this input. */
  entry_date?: string | null;
}

/** The car's live sale, or null. */
const activeSale = ({ db, session }: Reader, car_id: string) =>
  db.collection<Row>("car_sales").findOne({ car_id, deleted_at: null }, { session });

/** Ids, sorted, of the parties whose new signed share differs from the net posted for the sale. */
export async function changedParties(reader: Reader, input: PreviewInput): Promise<string[]> {
  const { db, session } = reader;
  const { car_id, sale_price } = input;
  const inCar = await cars.capitalRows(reader, car_id);
  const result =
    sale_price - inCar.reduce((sum, row) => sum + row.contributions + row.expenses, 0);

  const next = new Map<string, number>();
  const shares = input.shares ?? [];
  for (const { party_id, amount } of shares) {
    next.set(party_id, (next.get(party_id) ?? 0) + amount * Math.sign(result));
  }
  // A company-only car needs no typed shares.
  if (shares.length === 0) {
    const car = await cars.live(reader, "cars", car_id);
    if (car.kind === "company_owned") next.set((await cars.company(reader))._id, result);
  }

  const posted = new Map<string, number>();
  const sale = await activeSale(reader, car_id);
  if (sale) {
    const rows = await db
      .collection("ledger_entries")
      .find({ car_id, ref: sale._id, deleted_at: null }, { session })
      .toArray();
    for (const row of rows) {
      posted.set(row.party_id, (posted.get(row.party_id) ?? 0) + row.amount);
    }
  }

  return [...new Set([...next.keys(), ...posted.keys()])]
    .filter((id) => (next.get(id) ?? 0) !== (posted.get(id) ?? 0))
    .sort();
}

/** Approved statements of the investors among `partyIds` that end on or after `day`. */
async function approvedFrom({ db, session }: Reader, partyIds: string[], day: string) {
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

/** The entry date the edit drawer prefills: `sold_on`, or today (IST). */
export async function entryDate(
  reader: Reader,
  input: PreviewInput & { sold_on: string },
  now: Date = clock.now()
): Promise<string> {
  const today = todayIST(now);
  if (input.sold_on > today) return today;
  const blocked = await approvedFrom(reader, await changedParties(reader, input), input.sold_on);
  return blocked.length > 0 ? today : input.sold_on;
}

/** Reverses and re-posts the shares that changed, dated the entry date; version + 1. */
export async function edit(tx: Tx, input: EditInput): Promise<void> {
  const { car_id, sale_price, sold_on } = input;
  await lock(tx, { car: car_id });
  if (!(sale_price > 0)) throw new UserError("sale_price must be positive");
  const sale = await activeSale(tx, car_id);
  if (!sale) throw new UserError("query returned no rows");
  const today = todayIST(tx.now);
  if (sold_on > today) throw new UserError("Sale date cannot be in the future.");

  // Lock everyone with money in the car or a share posted before, then read.
  const posted = await tx.db
    .collection("ledger_entries")
    .find({ car_id, ref: sale._id, deleted_at: null }, { session: tx.session })
    .toArray();
  const withMoney = await cars.capitalRows(tx, car_id);
  await lock(tx, {
    parties: [...withMoney.map((row) => row.party._id), ...posted.map((row) => row.party_id)],
    capital: true,
  });

  const entry = input.entry_date ?? (await entryDate(tx, input, tx.now));
  if (entry > today) throw new UserError("Entry date cannot be in the future.");

  const numbers = await calculate(tx, input);
  if (numbers.errors.length > 0) throw new UserError(numbers.errors[0]);

  const { result } = numbers;
  const version = sale.version + 1;

  // No split given: keep the old one if the return is unchanged, else all cash if it was all cash.
  const returned = Math.abs(numbers.company_return);
  let bank = 0;
  if (input.cash != null || input.bank != null) {
    bank = split(returned, input);
  } else if (sale.return_cash + sale.return_bank === returned) {
    bank = sale.return_bank ?? 0;
  } else if ((sale.return_bank ?? 0) !== 0) {
    throw new UserError("Sale return changed: edit the sale and set cash and bank again.");
  }

  const changed = await changedParties(tx, input);

  // An affected investor's entries must be dated after their latest approved statement.
  const [block] = (await approvedFrom(tx, changed, entry)).sort(
    (a, b) =>
      Number(entry >= b.from && entry <= b.to) - Number(entry >= a.from && entry <= a.to) ||
      b.to.localeCompare(a.to) ||
      a.name.localeCompare(b.name, "en-IN")
  );
  if (block) {
    const period = `${block.name}'s approved statement (${dayText(block.from)} to ${dayText(block.to)})`;
    throw new UserError(
      entry >= block.from
        ? `Entry date ${dayText(entry)} is inside ${period}. Pick another date.`
        : `Entry date ${dayText(entry)} is before ${period}. Pick a later date.`
    );
  }

  const row = (party_id: string, type: string, amount: number) =>
    insert(tx, "ledger_entries", {
      party_id,
      car_id,
      type,
      amount: toDbPaise(amount),
      date: entry,
      ref: sale._id,
    });

  // Reverse the current net of each changed party, by type.
  const nets = new Map<string, { party_id: string; type: string; amount: number }>();
  for (const { party_id, type, amount } of posted) {
    if (!changed.includes(party_id)) continue;
    const key = `${party_id} ${type}`;
    nets.set(key, { party_id, type, amount: (nets.get(key)?.amount ?? 0) + amount });
  }
  for (const net of nets.values()) {
    if (net.amount !== 0) await row(net.party_id, net.type, -net.amount);
  }

  if (result !== 0) {
    for (const { party_id, share } of numbers.parties) {
      if (share > 0 && changed.includes(party_id)) {
        await row(
          party_id,
          result >= 0 ? "profit_share" : "loss_share",
          result >= 0 ? share : -share
        );
      }
    }
  }

  // Also on break-even (all zero), so the next edit opens with these shares.
  for (const { party_id, share } of numbers.parties) {
    await insert(tx, "car_sale_shares", {
      sale_id: sale._id,
      party_id,
      amount: toDbPaise(share),
      version,
    });
  }

  await update(tx, "car_sales", sale._id, {
    sale_price: toDbPaise(sale_price),
    sold_on,
    buyer: input.buyer ?? null,
    version,
    entry_date: entry,
    return_cash: toDbPaise(returned - bank),
    return_bank: toDbPaise(bank),
  });
}
