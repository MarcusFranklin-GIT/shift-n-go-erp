import "server-only";

import type { Db } from "mongodb";

import { applySchema } from "./schema";

/**
 * One-off erase of the old information-only prices (docs/plans/remove-info-prices.md).
 * It writes past the gateway on purpose: no capital, audit or `updated_at` change.
 * Soft-deleted rows too. Only documents that hold a field are touched, so it is safe to repeat.
 */

export interface EraseReport {
  /** `cars` documents that held `expected_price` when the run began. */
  cars: number;
  /** `ps_cars` documents that held `expected_price` or `owner_price`. */
  ps_cars: number;
  /** Ids, in either collection, that still have `listed_price`; any of them stops the run. */
  blocked: string[];
}

const held = (field: string) => ({ [field]: { $exists: true } });
const heldByPsCar = { $or: [held("expected_price"), held("owner_price")] };

export async function eraseInfoPrices(
  db: Db,
  { apply }: { apply: boolean }
): Promise<EraseReport> {
  const cars = await db.collection("cars").countDocuments(held("expected_price"));
  const psCars = await db.collection("ps_cars").countDocuments(heldByPsCar);

  // An old Sold car's agreed price is the only source of `owner_paid` until it is converted.
  const blocked: string[] = [];
  for (const name of ["cars", "ps_cars"]) {
    const rows = await db
      .collection<{ _id: string }>(name)
      .find(held("listed_price"), { projection: { _id: 1 } })
      .toArray();
    blocked.push(...rows.map((row) => row._id));
  }

  const report: EraseReport = { cars, ps_cars: psCars, blocked };
  if (!apply || blocked.length) return report;

  // First, so that the validators accept documents without the fields.
  await applySchema(db);
  await db
    .collection("cars")
    .updateMany(held("expected_price"), { $unset: { expected_price: "" } });
  await db
    .collection("ps_cars")
    .updateMany(heldByPsCar, { $unset: { expected_price: "", owner_price: "" } });
  return report;
}
