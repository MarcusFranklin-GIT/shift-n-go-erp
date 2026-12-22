import { randomUUID } from "node:crypto";
import { MongoClient, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, inject } from "vitest";

import { applySchema, COLLECTIONS } from "../db/schema";

/**
 * A database of this test file's own, on an admin connection: schema applied once,
 * emptied (back to the two fixed rows) before each test.
 */
export function testDb() {
  const name = `test_${randomUUID().slice(0, 8)}`;
  const client = new MongoClient(inject("mongoUri"));
  const db: Db = client.db(name);

  beforeAll(async () => {
    await client.connect();
    await applySchema(db);
  });

  beforeEach(async () => {
    await Promise.all(Object.keys(COLLECTIONS).map((c) => db.collection(c).deleteMany({})));
    await applySchema(db);
  });

  afterAll(async () => {
    await db.dropDatabase();
    await client.close();
  });

  return { db, client };
}
