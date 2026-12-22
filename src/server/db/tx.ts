import "server-only";

import type { ClientSession, Db, MongoClient } from "mongodb";

/** Tests replace `now` to fix the time. */
export const clock = { now: (): Date => new Date() };

export interface Tx {
  db: Db;
  /** Pass to every read inside the transaction. */
  session: ClientSession;
  userId: string;
  /** One time for every row this transaction writes. */
  now: Date;
  /** Order of the ledger rows written by this transaction, from 0. */
  nextLine(): number;
  /** Run `task` when the work is done, just before commit; one per `key`. */
  beforeCommit(key: string, task: () => Promise<void>): void;
}

/**
 * Run `work` in one transaction: all of it is saved, or none of it. On a write conflict
 * `work` runs again on fresh data, so it must do only session work, and no `Promise.all`.
 */
export async function runTx<T>(
  { client, db, userId }: { client: MongoClient; db: Db; userId: string },
  work: (tx: Tx) => Promise<T>
): Promise<T> {
  return client.withSession((session) =>
    session.withTransaction(
      async () => {
        let line = 0;
        const queued = new Map<string, () => Promise<void>>();
        const result = await work({
          db,
          session,
          userId,
          now: clock.now(),
          nextLine: () => line++,
          beforeCommit: (key, task) => void queued.set(key, task),
        });
        for (const task of queued.values()) await task();
        return result;
      },
      { readConcern: { level: "snapshot" }, writeConcern: { w: "majority" } }
    )
  );
}
