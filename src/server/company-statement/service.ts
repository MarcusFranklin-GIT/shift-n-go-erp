import "server-only";

import type { Document, Filter, Sort } from "mongodb";

import { carTitle } from "@/lib/car";
import type { CompanyStatement, CompanyStatementCategory } from "@/lib/types";

import type { Reader } from "../capital/service";
import { toRupees } from "../money";

/**
 * The owner's month or year, read only. It has no balance or net-money figure, and reads
 * only the source rows and the capital log, which confidential profit never enters.
 * Amounts coming out are rupees; every total is the sum of its rows.
 */

type Row = Document & { _id: string };

/** The order money rows are listed in. */
const CATEGORIES: CompanyStatementCategory[] = [
  "deposit",
  "car_sale_return",
  "commission",
  "park_sell",
  "receivable",
  "car_purchase",
  "car_expense",
  "payable",
  "office_expense",
  "withdrawal",
];

const SHARE_TYPES = ["profit_share", "loss_share", "loss_absorbed"];

const sum = <T>(rows: T[], value: (row: T) => number) =>
  rows.reduce((total, row) => total + value(row), 0);

/** Each listed field summed over the rows, paise. */
const totals = <K extends string>(rows: Record<K, number>[], keys: K[]) =>
  Object.fromEntries(keys.map((key) => [key, sum(rows, (row) => row[key])])) as Record<K, number>;

/** The same object with these paise fields in rupees. */
const rupees = <T extends Record<K, number>, K extends keyof T>(row: T, keys: K[]): T => ({
  ...row,
  ...Object.fromEntries(keys.map((key) => [key, toRupees(row[key])])),
});

/** Rows in paise, with their totals: all in rupees. */
function section<K extends string, T extends Record<K, number>>(rows: T[], keys: K[]) {
  return {
    rows: rows.map((row) => rupees(row, keys)),
    ...(rupees(totals<K>(rows, keys), keys) as Record<K, number>),
  };
}

/** As `section`, for rows with one `amount` and a `total`. */
const amounts = <T extends { amount: number }>(rows: T[]) => ({
  rows: rows.map((row) => rupees(row, ["amount"])),
  total: toRupees(sum(rows, (row) => row.amount)),
});

export async function forPeriod(
  { db, session }: Reader,
  { from, to }: { from: string; to: string }
): Promise<CompanyStatement> {
  // One after the other: a transaction does not allow Promise.all.
  const find = (collection: string, filter: Filter<Row>, sort: Sort = {}) =>
    db
      .collection<Row>(collection)
      .find(filter, { session })
      .sort({ ...(sort as Record<string, 1>), created_at: 1, _id: 1 })
      .toArray();
  const period = { $gte: from, $lte: to };
  const live = { deleted_at: null };

  // Removed parties too: their money is still named.
  const parties = new Map((await find("parties", {})).map((party) => [party._id, party]));
  const isCompany = (partyId: string) => parties.get(partyId)?.kind === "company";

  const cars = await find("cars", live, { purchased_on: 1 });
  const carById = new Map(cars.map((car) => [car._id, car]));
  const carRef = (car: Row) => ({
    car_id: car._id,
    name: carTitle(car as unknown as Parameters<typeof carTitle>[0]),
    reg_no: car.reg_no as string | null,
  });
  const contributions = await find("car_contributions", live);
  const expenses = (await find("car_expenses", live, { date: 1 })).filter((row) =>
    carById.has(row.car_id)
  );
  const money = [...contributions, ...expenses];
  const costOf = (carId: string, until?: string) =>
    sum(
      money.filter((row) => row.car_id === carId && (!until || row.date <= until)),
      (row) => row.amount
    );

  const bought = cars
    .filter((car) => car.purchased_on >= from && car.purchased_on <= to)
    .map((car) => {
      const paid = contributions.filter((row) => row.car_id === car._id && row.date <= to);
      return {
        ...carRef(car),
        purchased_on: car.purchased_on as string,
        price: car.purchase_price as number,
        company: sum(
          paid.filter((row) => isCompany(row.party_id)),
          (row) => row.amount
        ),
        investors: sum(
          paid.filter((row) => !isCompany(row.party_id)),
          (row) => row.amount
        ),
      };
    });

  // All live sales: one after the period still leaves its car in stock at the end.
  const sales = (await find("car_sales", live, { sold_on: 1 })).filter((sale) =>
    carById.has(sale.car_id)
  );
  const inPeriod = sales.filter((sale) => sale.sold_on >= from && sale.sold_on <= to);
  const shares = await find("ledger_entries", {
    ref: { $in: inPeriod.map((sale) => sale._id) },
    type: { $in: SHARE_TYPES },
    ...live,
  });
  const sold = inPeriod.map((sale) => {
    const posted = shares.filter((row) => row.ref === sale._id);
    const cost = costOf(sale.car_id);
    return {
      ...carRef(carById.get(sale.car_id)!),
      sold_on: sale.sold_on as string,
      cost,
      sale_price: sale.sale_price as number,
      result: sale.sale_price - cost,
      company_share: sum(
        posted.filter((row) => isCompany(row.party_id)),
        (row) => row.amount
      ),
      investor_share: sum(
        posted.filter((row) => !isCompany(row.party_id)),
        (row) => row.amount
      ),
    };
  });

  const carExpenses = expenses
    .filter((row) => row.date >= from && row.date <= to)
    .map((row) => ({
      ...carRef(carById.get(row.car_id)!),
      id: row._id,
      date: row.date as string,
      category: row.category as string,
      note: row.note as string | null,
      paid_by: String(parties.get(row.paid_by_party_id)?.name ?? ""),
      amount: row.amount as number,
    }));

  const earned = await find("commissions", { ...live, received_on: period }, { received_on: 1 });
  // A linked car keeps its number even when removed.
  const linked = await find("cars", {
    _id: { $in: earned.flatMap((row) => (row.car_id ? [row.car_id as string] : [])) },
  });
  const commissions = earned.map((row) => ({
    id: row._id,
    received_on: row.received_on,
    kind: row.kind,
    description: row.description,
    reg_no: (linked.find((car) => car._id === row.car_id)?.reg_no ?? null) as string | null,
    amount: row.amount as number,
  }));

  const parkSell = (
    await find("ps_cars", { ...live, status: "Sold", sold_on: period }, { sold_on: 1 })
  ).map((row) => ({
    id: row._id,
    sold_on: row.sold_on,
    owner_name: row.owner_name,
    final_price: row.final_price as number,
    owner_paid: row.owner_paid as number,
    income: (row.final_price - row.owner_paid) as number,
  }));

  const office = (
    await find("office_expenses", { ...live, paid: true, paid_on: period }, { paid_on: 1 })
  ).map((row) => ({
    id: row._id,
    paid_on: row.paid_on,
    name: row.name,
    amount: row.amount as number,
  }));

  // A reversal counts under the row it corrects; a replacement row keeps its own category.
  const logged = await find("capital_entries", { entry_date: period }, { entry_date: 1, seq: 1 });
  const corrected = await find("capital_entries", {
    _id: {
      $in: logged.flatMap((row) =>
        row.category === "reversal" ? [row.corrects_entry_id as string] : []
      ),
    },
  });
  const originals = new Map(corrected.map((row) => [row._id, row]));
  const entries = logged
    .map((row) => ({
      row,
      // The reason is stored on the original only.
      original: row.category === "reversal" ? originals.get(row.corrects_entry_id)! : row,
    }))
    .filter(({ original }) => original.category !== "transfer");

  const moneyRows = CATEGORIES.flatMap((category) => {
    const rows = entries.filter(({ original }) => original.category === category);
    if (rows.length === 0) return [];
    const net = sum(rows, ({ row }) => row.amount);
    // Rows that cancel out, such as a sale moved to another month, are no money.
    if (net === 0) return [];
    return [{ category, money_in: Math.max(net, 0), money_out: Math.max(-net, 0) }];
  });

  const itemised = entries.flatMap(({ row, original }) => {
    const category = original.category;
    if (category !== "deposit" && category !== "withdrawal") return [];
    return [
      {
        id: row._id,
        entry_date: row.entry_date,
        category,
        reason: original.reason,
        name: row.counterparty as string | null,
        amount: toRupees(category === "deposit" ? row.amount : -row.amount),
      },
    ];
  });

  const stock = cars
    .filter(
      (car) =>
        car.purchased_on <= to &&
        !sales.some((sale) => sale.car_id === car._id && sale.sold_on <= to)
    )
    .map((car) => ({
      ...carRef(car),
      purchased_on: car.purchased_on as string,
      price: car.purchase_price as number,
      cost: costOf(car._id, to),
    }));

  const profit = {
    car_shares: sum(sold, (row) => row.company_share),
    commissions: sum(commissions, (row) => row.amount),
    park_sell: sum(parkSell, (row) => row.income),
    office_expenses: sum(office, (row) => row.amount),
  };

  return {
    period_from: from,
    period_to: to,
    cars_bought: section(bought, ["price", "company", "investors"]),
    cars_sold: section(sold, [
      "cost",
      "sale_price",
      "result",
      "company_share",
      "investor_share",
    ]),
    car_expenses: amounts(carExpenses),
    commissions: amounts(commissions),
    park_sell: section(parkSell, ["final_price", "owner_paid", "income"]),
    office_expenses: amounts(office),
    profit: rupees(
      {
        ...profit,
        total:
          profit.car_shares + profit.commissions + profit.park_sell - profit.office_expenses,
      },
      ["car_shares", "commissions", "park_sell", "office_expenses", "total"]
    ),
    money: {
      ...section(moneyRows, ["money_in", "money_out"]),
      entries: itemised,
    },
    stock: section(stock, ["price", "cost"]),
  };
}
