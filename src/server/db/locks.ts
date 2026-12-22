import "server-only";

import type { Tx } from "./tx";

/**
 * Snapshot isolation alone lets two transactions both pass a balance check. So every writer
 * first bumps `lock_v` on what it reads or writes: the second one then conflicts and is
 * retried. Always in this order: car, parties (sorted), company capital.
 */
export async function lock(
  { db, session }: Tx,
  { car, parties = [], capital = false }: { car?: string; parties?: string[]; capital?: boolean }
): Promise<void> {
  const bump = (collection: string, _id: string) =>
    db
      .collection<{ _id: string }>(collection)
      .updateOne({ _id }, { $inc: { lock_v: 1 } }, { session });

  if (car) await bump("cars", car);
  for (const party of [...new Set(parties)].sort()) await bump("parties", party);
  if (capital) await bump("locks", "company_capital");
}
