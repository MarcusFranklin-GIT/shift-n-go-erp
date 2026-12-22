import { MongoClient } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from "vitest";

import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import { APP_ROLE, applyAppRole, COLLECTIONS } from "./schema";

const { db, client: admin } = testDb();
const UNAUTHORIZED = { code: 13 };

let app: MongoClient;

const names = (...access: string[]) =>
  Object.keys(COLLECTIONS).filter((name) => access.includes(COLLECTIONS[name].access));

beforeAll(async () => {
  await applyAppRole(db);
  await applyAppRole(db); // repeatable

  const user = `app_${db.databaseName}`;
  await admin.db("admin").command({
    createUser: user,
    pwd: "test-app",
    roles: [{ role: APP_ROLE, db: db.databaseName }],
  });
  const uri = new URL(inject("mongoUri"));
  uri.username = user;
  uri.password = "test-app";
  app = new MongoClient(uri.toString());
  await app.connect();
});

beforeEach(async () => {
  for (const name of names("append")) await db.collection(name).insertOne(goodRows[name]());
});

afterAll(async () => {
  await app?.close();
});

const asApp = (name: string) => app.db(db.databaseName).collection(name);

describe("app user", () => {
  it("has the append-only collections the plan names", () => {
    expect(names("append").sort()).toEqual([
      "audit_log",
      "capital_entries",
      "car_sale_shares",
      "ledger_entries",
      "statement_lines",
    ]);
  });

  describe.each(names("append"))("on %s", (name) => {
    it("can find and insert", async () => {
      await db.collection(name).deleteMany({});
      await asApp(name).insertOne(goodRows[name]());
      expect(await asApp(name).find().toArray()).toHaveLength(1);
    });

    it("cannot update or delete", async () => {
      const set = { $set: { note: "x" } };
      await expect(asApp(name).updateOne({}, set)).rejects.toMatchObject(UNAUTHORIZED);
      await expect(asApp(name).updateMany({}, set)).rejects.toMatchObject(UNAUTHORIZED);
      await expect(asApp(name).findOneAndUpdate({}, set)).rejects.toMatchObject(UNAUTHORIZED);
      await expect(asApp(name).replaceOne({}, goodRows[name]())).rejects.toMatchObject(
        UNAUTHORIZED
      );
      await expect(asApp(name).deleteOne({})).rejects.toMatchObject(UNAUTHORIZED);
      await expect(asApp(name).deleteMany({})).rejects.toMatchObject(UNAUTHORIZED);
      await expect(asApp(name).drop()).rejects.toMatchObject(UNAUTHORIZED);
      expect(await db.collection(name).countDocuments()).toBe(1);
    });
  });

  it.each(names("write", "read"))("cannot delete from %s", async (name) => {
    await expect(asApp(name).deleteMany({})).rejects.toMatchObject(UNAUTHORIZED);
  });

  it("can update a business row but only read the owner", async () => {
    await asApp("parties").updateOne({ kind: "company" }, { $inc: { lock_v: 1 } });
    await expect(asApp("app_owner").insertOne(goodRows.app_owner())).rejects.toMatchObject(
      UNAUTHORIZED
    );
  });

  it("cannot change a validator", async () => {
    await expect(
      app.db(db.databaseName).command({ collMod: "cars", validator: {} })
    ).rejects.toMatchObject(UNAUTHORIZED);
  });

  it("can write inside a transaction", async () => {
    await app.withSession((session) =>
      session.withTransaction(async () => {
        await asApp("ledger_entries").insertOne(goodRows.ledger_entries(), { session });
        await asApp("locks").updateOne({}, { $inc: { lock_v: 1 } }, { session });
      })
    );
    expect(await db.collection("ledger_entries").countDocuments()).toBe(2);
  });
});
