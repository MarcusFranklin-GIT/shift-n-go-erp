import "server-only";

import type { CompanyCapitalPosition } from "@/lib/types";

import * as cars from "../cars/service";
import * as investors from "../investors/service";
import { toRupees } from "../money";
import { totals, type Reader } from "./service";

/**
 * The company capital position, read only. Apart from `capital/service`, which the investor
 * service already depends on through the write gateway.
 */

/**
 * Signed paise in the log per effective category: a reversal counts under the category of
 * the row it corrects. A replacement row also points back, but keeps its own.
 */
async function logged({ db, session }: Reader): Promise<Map<string, number>> {
  const rows = await db
    .collection("capital_entries")
    .aggregate<{ _id: string; total: number }>(
      [
        {
          $lookup: {
            from: "capital_entries",
            localField: "corrects_entry_id",
            foreignField: "_id",
            as: "corrected",
          },
        },
        {
          $group: {
            _id: {
              $cond: [
                { $eq: ["$category", "reversal"] },
                { $first: "$corrected.category" },
                "$category",
              ],
            },
            total: { $sum: "$amount" },
          },
        },
      ],
      { session }
    )
    .toArray();
  return new Map(rows.map((row) => [row._id, row.total]));
}

/**
 * Rupees. Free balance, total capital, net value, cash and bank include active confidential
 * profit (the owner's exception); no other figure does.
 */
export async function position(reader: Reader): Promise<CompanyCapitalPosition> {
  // One after the other: a transaction does not allow Promise.all.
  const { total, bank } = await totals(reader);
  const company = await cars.company(reader);
  const { profit, loss, inCars } = await investors.sums(reader, company._id);
  const log = await logged(reader);
  const of = (category: string) => log.get(category) ?? 0;

  const capital = toRupees(total + inCars);
  return {
    deposited: toRupees(of("deposit")),
    // `0 - x`, not `-x`: that would give -0.
    withdrawn: toRupees(0 - of("withdrawal")),
    profit: toRupees(profit + of("commission") + of("park_sell")),
    loss: toRupees(0 - loss - of("office_expense")),
    total_capital: capital,
    in_cars: toRupees(inCars),
    free_balance: toRupees(total),
    net_value: capital,
    cash: toRupees(total - bank),
    bank: toRupees(bank),
  };
}
