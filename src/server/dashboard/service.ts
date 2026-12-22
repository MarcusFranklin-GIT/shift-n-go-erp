import "server-only";

import type { Document } from "mongodb";

import { todayIST } from "@/lib/date";
import type { CompanyCapitalAccounts, DashboardSummary, InvestorPosition } from "@/lib/types";

import * as capital from "../capital/service";
import * as commissions from "../commissions/service";
import { clock } from "../db/tx";
import * as investors from "../investors/service";
import { toRupees } from "../money";
import * as expenses from "../office-expenses/service";
import * as parkSell from "../park-sell/service";
import * as receivables from "../receivables-payables/service";

/**
 * Home. Read only; rupees out. Confidential profit reaches it only through the company
 * capital total and its Cash and Bank balances.
 */

export interface Home {
  summary: DashboardSummary;
  investors: InvestorPosition[];
  /** Null when it could not be loaded. */
  capital: CompanyCapitalAccounts | null;
}

/** Documents of `collection` per value of `status`, removed ones excluded. */
async function countByStatus({ db }: capital.Reader, collection: string) {
  const rows = await db
    .collection(collection)
    .aggregate<{ _id: string; count: number }>([
      { $match: { deleted_at: null } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ])
    .toArray();
  return (status: string) => rows.find((row) => row._id === status)?.count ?? 0;
}

/** Contributions plus expenses of the cars still in stock, rupees. */
async function moneyInStock({ db }: capital.Reader): Promise<number> {
  const stock = await db
    .collection<Document & { _id: string }>("cars")
    .find(
      { status: { $in: ["Available", "Reserved"] }, deleted_at: null },
      { projection: { _id: 1 } }
    )
    .toArray();
  const match = { car_id: { $in: stock.map((car) => car._id) }, deleted_at: null };

  const sums = await Promise.all(
    ["car_contributions", "car_expenses"].map(async (collection) => {
      const [row] = await db
        .collection(collection)
        .aggregate<{ total: number }>([
          { $match: match },
          { $group: { _id: null, total: { $sum: "$amount" } } },
        ])
        .toArray();
      return row?.total ?? 0;
    })
  );
  return toRupees(sums[0] + sums[1]);
}

/** Dates are India time: this month's sales, and expenses due within 7 days or overdue. */
export async function summary(reader: capital.Reader, now = clock.now()): Promise<DashboardSummary> {
  const month = `${todayIST(now).slice(0, 7)}-01`;
  const weekAhead = todayIST(new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000));

  const [cars, psCars, inStock, soldThisMonth, psIncome, commissionList, expenseList, open] =
    await Promise.all([
      countByStatus(reader, "cars"),
      countByStatus(reader, "ps_cars"),
      moneyInStock(reader),
      reader.db
        .collection("car_sales")
        .countDocuments({ deleted_at: null, sold_on: { $gte: month } }),
      parkSell.income(reader),
      commissions.list(reader),
      expenses.list(reader),
      receivables.openTotals(reader),
    ]);

  return {
    cars_available: cars("Available"),
    cars_reserved: cars("Reserved"),
    cars_sold: cars("Sold"),
    money_in_stock: inStock,
    sold_this_month: soldThisMonth,
    ps_available: psCars("Available"),
    ps_sold: psCars("Sold"),
    ps_income: psIncome,
    commissions_total: commissionList.total,
    expenses_unpaid: expenseList.unpaid,
    expenses_paid: expenseList.paid,
    receivables: open.receivables_open,
    payables: open.payables_open,
    due_expenses: expenseList.expenses
      .filter((row) => !row.paid && row.due_on <= weekAhead)
      .reverse()
      .map(({ id, name, amount, due_on }) => ({ id, name, amount, due_on })),
  };
}

/** Everything on the screen. A failed capital total leaves the rest usable. */
export async function home(reader: capital.Reader, now = clock.now()): Promise<Home> {
  const [totals, positions, accounts] = await Promise.all([
    summary(reader, now),
    investors.positions(reader),
    capital.accounts(reader).catch((error) => {
      console.error(error);
      return null;
    }),
  ]);
  return { summary: totals, investors: positions, capital: accounts };
}
