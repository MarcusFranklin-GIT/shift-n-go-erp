import "server-only";

import type { Db, Document } from "mongodb";

import { applySchema } from "./schema";

/**
 * One-off conversion of the old `listed_price` documents (docs/plans/ps-owner-payout.md).
 * It writes past the gateway on purpose: no capital, audit or `updated_at` change.
 * Only documents that still have `listed_price` are touched, so it is safe to repeat.
 */

/** Park & Sell income and the capital log, in paise. */
export interface Totals {
  income: number;
  entries: number;
  total: number;
}

export interface ConvertReport {
  cars: number;
  ps_cars: number;
  /** Old Sold `ps_cars` with the agreed price above the sold price. */
  blocked: string[];
  /** As found; a run that applies has checked they are the same afterwards. */
  totals: Totals;
}

const old = { listed_price: { $exists: true } };

async function totals(db: Db): Promise<Totals> {
  const [sold] = await db
    .collection("ps_cars")
    .aggregate<{ total: number }>([
      { $match: { status: "Sold", deleted_at: null } },
      {
        $group: {
          _id: null,
          // Before conversion the owner was paid the agreed price.
          total: {
            $sum: { $subtract: ["$final_price", { $ifNull: ["$owner_paid", "$owner_price"] }] },
          },
        },
      },
    ])
    .toArray();
  const [log] = await db
    .collection("capital_entries")
    .aggregate<{ entries: number; total: number }>([
      { $group: { _id: null, entries: { $sum: 1 }, total: { $sum: "$amount" } } },
    ])
    .toArray();
  return { income: sold?.total ?? 0, entries: log?.entries ?? 0, total: log?.total ?? 0 };
}

export async function convertPrices(
  db: Db,
  { apply }: { apply: boolean }
): Promise<ConvertReport> {
  const cars = await db.collection("cars").countDocuments(old);
  const psCars = await db.collection("ps_cars").countDocuments(old);
  const blocked = await db
    .collection<{ _id: string }>("ps_cars")
    .find({ ...old, status: "Sold", $expr: { $gt: ["$owner_price", "$final_price"] } })
    .toArray();
  const before = await totals(db);
  const report: ConvertReport = {
    cars,
    ps_cars: psCars,
    blocked: blocked.map((row) => row._id),
    totals: before,
  };
  if (!apply || blocked.length) return report;

  // First, so that the validators accept the new shape.
  await applySchema(db);
  const rename = (extra: Document): Document[] => [
    { $set: { expected_price: "$listed_price", ...extra } },
    { $unset: "listed_price" },
  ];
  await db.collection("cars").updateMany(old, rename({}));
  await db.collection("ps_cars").updateMany(
    old,
    rename({ owner_paid: { $cond: [{ $eq: ["$status", "Sold"] }, "$owner_price", null] } })
  );

  const after = await totals(db);
  if (
    after.income !== before.income ||
    after.entries !== before.entries ||
    after.total !== before.total
  ) {
    throw new Error(
      `Converted, but the totals changed (paise): ${JSON.stringify({ before, after })}`
    );
  }
  return report;
}
