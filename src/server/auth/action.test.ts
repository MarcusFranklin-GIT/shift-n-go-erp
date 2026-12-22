import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { insert } from "../db/write";
import { UserError } from "../errors";
import { addOtherUser, addOwner, browser, signIn, useAppUser } from "../test/auth";
import { testDb } from "../test/db";
import { goodRows } from "../test/rows";
import { isOwnerAction, ownerAction } from "./action";
import { ownerRead, requireOwner } from "./owner";

vi.mock("next/headers", async () => {
  const { browser } = await import("../test/auth");
  return { headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}) };
});

const { db, client: admin } = testDb();
let ownerId: string;
/** Session cookies of the owner and of another login, made afresh for each test. */
let cookies: Record<"owner" | "other", string>;

beforeAll(async () => {
  await useAppUser(admin, db);
});

beforeEach(async () => {
  browser.cookie = "";
  await addOwner(admin, db);
  ownerId = String((await db.collection("user").findOne({}))!._id);
  await signIn();
  const owner = browser.cookie;
  await addOtherUser("other@example.test");
  browser.cookie = "";
  await signIn("other@example.test");
  cookies = { owner, other: browser.cookie };
  browser.cookie = owner;
});

const handler = vi.fn(async ({ name }: { name: string }) => name);
const action = ownerAction(z.object({ name: z.string() }), handler);
const addParty = ownerAction(z.object({ fail: z.boolean() }), ({ fail }, { write }) =>
  write(async (tx) => {
    const row = await insert(tx, "parties", { kind: "investor", name: "A", phone: null, notes: null });
    if (fail) throw new UserError("investor name is required");
    return row._id;
  })
);

describe.each([
  ["signed out", null],
  ["not the owner", "other" as const],
])("%s", (_label, user) => {
  beforeEach(() => {
    browser.cookie = user ? cookies[user] : "";
    handler.mockClear();
  });

  it("is rejected by requireOwner, ownerRead and ownerAction", async () => {
    const read = vi.fn(async () => 1);
    await expect(requireOwner()).rejects.toThrow("not allowed");
    await expect(ownerRead(read)).rejects.toThrow("not allowed");
    expect(await action({ name: "x" })).toEqual({ data: null, error: { message: "not allowed" } });
    expect(read).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
  });
});

describe("owner", () => {
  it("reads and runs actions", async () => {
    expect(await ownerRead(async ({ userId }) => userId)).toBe(ownerId);
    expect(await action({ name: "x" })).toEqual({ data: "x", error: null });
  });

  it("has input parsed before the handler runs", async () => {
    handler.mockClear();
    const result = await action({ name: { $gt: "" } as unknown as string });
    expect(result.error).not.toBeNull();
    expect(handler).not.toHaveBeenCalled();
  });

  it("writes in one transaction, in the owner's name", async () => {
    expect((await addParty({ fail: true })).error).toEqual({
      message: "investor name is required",
    });
    expect(await db.collection("parties").countDocuments({ kind: "investor" })).toBe(0);

    expect((await addParty({ fail: false })).error).toBeNull();
    expect(await db.collection("audit_log").findOne({ table_name: "parties" })).toMatchObject({
      changed_by: ownerId,
    });
  });

  it("sees a generic message for an unexpected error", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = ownerAction(z.object({}), async (_input, { write }) =>
      write((tx) => insert(tx, "parties", { ...goodRows.parties(), kind: "dealer" }))
    );
    expect((await broken({})).error).toEqual({
      message: "Something went wrong. Please try again.",
    });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("actions.ts files", () => {
  const src = path.resolve(__dirname, "../..");
  const files = (readdirSync(src, { recursive: true }) as string[])
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f));
  const isActions = (f: string) => /^server\/[^/]+\/actions\.ts$/.test(f);
  const usesServer = (f: string) =>
    /^\s*["']use server["']/m.test(readFileSync(path.join(src, f), "utf8"));

  it("are the only Server Actions", () => {
    expect(files.filter(usesServer).filter((f) => !isActions(f))).toEqual([]);
    expect(files.filter(isActions).filter((f) => !usesServer(f))).toEqual([]);
  });

  it("export only ownerActions", async () => {
    expect(isOwnerAction(action)).toBe(true);
    expect(isOwnerAction(handler)).toBe(false);
    for (const file of files.filter(isActions)) {
      const exports = await import(/* @vite-ignore */ pathToFileURL(path.join(src, file)).href);
      for (const [name, value] of Object.entries(exports)) {
        expect(isOwnerAction(value), `${file}: ${name}`).toBe(true);
      }
    }
  });
});
