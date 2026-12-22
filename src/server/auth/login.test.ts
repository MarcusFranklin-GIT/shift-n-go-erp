import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addOtherUser,
  addOwner,
  browser,
  EMAIL,
  PASSWORD,
  post,
  signIn,
  useAppUser,
} from "../test/auth";
import { testDb } from "../test/db";
import { createAuth, getAuth } from "./auth";
import { createOwner } from "./create-owner";
import { getClient, getDb } from "../db/client";
import { ownerState, requireOwner } from "./owner";

vi.mock("next/headers", async () => {
  const { browser } = await import("../test/auth");
  return { headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}) };
});

const { db, client: admin } = testDb();

beforeAll(async () => {
  await useAppUser(admin, db);
});

beforeEach(async () => {
  browser.cookie = "";
  await addOwner(admin, db);
});

const count = (name: string) => db.collection(name).countDocuments();

describe("create owner", () => {
  it("records the login, a hashed password and the owner row", async () => {
    const user = await db.collection("user").findOne({});
    const userId = String(user!._id);
    expect(await db.collection<{ _id: string }>("app_owner").findOne({})).toMatchObject({
      _id: "owner",
      user_id: userId,
    });
    const account = await db.collection("account").findOne({});
    expect(account!.password).toBeTruthy();
    expect(account!.password).not.toContain(PASSWORD);
    expect(await db.collection("audit_log").findOne({ table_name: "app_owner" })).toMatchObject({
      row_id: "owner",
      action: "INSERT",
    });
  });

  it("refuses a second owner", async () => {
    await expect(
      createOwner({ client: admin, db }, { email: "two@example.test", password: PASSWORD })
    ).rejects.toThrow("an owner already exists");
    expect(await count("user")).toBe(1);
  });

  it.each([
    ["a short password", EMAIL, "short-pw", "at least 12"],
    ["a bad email", "nobody", PASSWORD, "email"],
  ])("refuses %s", async (_label, email, password, message) => {
    await db.collection("app_owner").deleteMany({});
    await db.collection("user").deleteMany({});
    await expect(createOwner({ client: admin, db }, { email, password })).rejects.toThrow(message);
    expect(await count("user")).toBe(0);
    expect(await count("app_owner")).toBe(0);
  });

  it("replaces a login left behind by an unfinished run", async () => {
    await db.collection("app_owner").deleteMany({});
    await addOwner(admin, db);
    expect(await count("user")).toBe(1);
    expect(await count("account")).toBe(1);
    expect((await signIn()).status).toBe(200);
  });
});

describe("sign in", () => {
  it("lets the owner in with a session stored in the database", async () => {
    expect((await signIn()).status).toBe(200);
    expect(await count("session")).toBe(1);
    const user = await db.collection("user").findOne({});
    await expect(requireOwner()).resolves.toEqual({ userId: String(user!._id) });
    expect((await ownerState()).status).toBe("owner");
  });

  it.each([
    ["a wrong password", EMAIL, "not-the-password"],
    ["an unknown email", "who@example.test", PASSWORD],
  ])("refuses %s", async (_label, email, password) => {
    expect((await signIn(email, password)).status).toBe(401);
    expect(await count("session")).toBe(0);
    await expect(requireOwner()).rejects.toThrow("not allowed");
  });

  it("refuses sign-up", async () => {
    const response = await post("/sign-up/email", {
      email: "new@example.test",
      password: PASSWORD,
      name: "New",
    });
    expect(response.status).toBe(400);
    expect(await count("user")).toBe(1);
    expect(await count("session")).toBe(0);
  });

  it("refuses a login that is not the owner", async () => {
    await addOtherUser("other@example.test");
    expect((await signIn("other@example.test")).status).toBe(200);
    expect((await ownerState()).status).toBe("not_owner");
    await expect(requireOwner()).rejects.toThrow("not allowed");
  });

  it("refuses an expired session", async () => {
    await signIn();
    await db.collection("session").updateMany({}, { $set: { expiresAt: new Date(Date.now() - 1) } });
    expect((await ownerState()).status).toBe("signed_out");
    await expect(requireOwner()).rejects.toThrow("not allowed");
  });

  it("refuses the cookie after sign-out", async () => {
    await signIn();
    expect((await post("/sign-out", {})).status).toBe(200);
    expect(await count("session")).toBe(0);
    await expect(requireOwner()).rejects.toThrow("not allowed");
  });

  it("refuses a made-up cookie", async () => {
    browser.cookie = "better-auth.session_token=abc.def";
    await expect(requireOwner()).rejects.toThrow("not allowed");
  });
});

describe("rate limit", () => {
  const wrong = { email: EMAIL, password: "not-the-password" };
  const right = { email: EMAIL, password: PASSWORD };

  it("stops the sixth try in a minute, and is kept in the database", async () => {
    const ip = "198.51.100.7";
    for (let i = 0; i < 5; i++) {
      expect((await post("/sign-in/email", wrong, { ip })).status).toBe(401);
    }
    expect((await post("/sign-in/email", right, { ip })).status).toBe(429);
    expect(await count("rateLimit")).toBeGreaterThan(0);

    // Another serverless instance has no memory of the tries, only the database.
    const other = createAuth(getDb(), getClient());
    expect(other).not.toBe(getAuth());
    expect((await post("/sign-in/email", right, { ip, auth: other })).status).toBe(429);

    expect((await post("/sign-in/email", right, { ip: "198.51.100.8" })).status).toBe(200);
  });

  it("holds when the tries arrive together", async () => {
    const statuses = await Promise.all(
      Array.from({ length: 12 }, () =>
        post("/sign-in/email", wrong, { ip: "198.51.100.9" }).then((r) => r.status)
      )
    );
    expect(statuses.filter((s) => s === 401).length).toBeLessThanOrEqual(5);
    expect(statuses.filter((s) => s !== 401 && s !== 429)).toEqual([]);
  });
});

describe("auth collections", () => {
  it("expire old sessions and codes, and keep emails and tokens unique", async () => {
    const indexes = async (name: string) =>
      (await db.collection(name).indexes()).map(({ key, unique, expireAfterSeconds }) => ({
        key: Object.keys(key).join(","),
        unique: !!unique,
        ttl: expireAfterSeconds,
      }));
    expect(await indexes("session")).toEqual(
      expect.arrayContaining([
        { key: "token", unique: true, ttl: undefined },
        { key: "expiresAt", unique: false, ttl: 0 },
      ])
    );
    expect(await indexes("verification")).toContainEqual({
      key: "expiresAt",
      unique: false,
      ttl: 0,
    });
    expect(await indexes("user")).toContainEqual({ key: "email", unique: true, ttl: undefined });
    expect(await indexes("rateLimit")).toContainEqual({ key: "key", unique: true, ttl: undefined });
  });
});
