/**
 * Step 22: every exported Server Action is refused when signed out and as a non-owner, and
 * every protected page reads through `ownerRead`. Ports supabase/tests/00008 and the
 * "non-owner raises" checks of the other files.
 *
 * The owner is checked before the input is parsed, so `{}` is enough: an action without the
 * check would answer with a validation message instead of "not allowed".
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { addOtherUser, addOwner, browser, signIn, useAppUser } from "../test/auth";
import { testDb } from "../test/db";
import type { ActionResult } from "./action";

vi.mock("next/headers", async () => {
  const { browser } = await import("../test/auth");
  return { headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}) };
});

const { db, client: admin } = testDb();
let cookies: Record<"owner" | "other", string>;

beforeAll(async () => {
  await useAppUser(admin, db);
});

beforeEach(async () => {
  browser.cookie = "";
  await addOwner(admin, db);
  await signIn();
  const owner = browser.cookie;
  await addOtherUser("other@example.test");
  browser.cookie = "";
  await signIn("other@example.test");
  cookies = { owner, other: browser.cookie };
});

const src = path.resolve(__dirname, "../..");
const files = (readdirSync(src, { recursive: true }) as string[]).map((f) =>
  f.replaceAll("\\", "/")
);

type Action = (input: unknown) => Promise<ActionResult<unknown>>;

async function actions(): Promise<[string, Action][]> {
  const found: [string, Action][] = [];
  for (const file of files.filter((f) => /^server\/[^/]+\/actions\.ts$/.test(f))) {
    const exports = await import(/* @vite-ignore */ pathToFileURL(path.join(src, file)).href);
    for (const [name, value] of Object.entries(exports)) {
      found.push([`${file}: ${name}`, value as Action]);
    }
  }
  return found;
}

const counts = async () => {
  const result: Record<string, number> = {};
  for (const { name } of await db.listCollections().toArray()) {
    if (!["session", "rateLimit"].includes(name)) {
      result[name] = await db.collection(name).countDocuments();
    }
  }
  return result;
};

describe("every exported action", () => {
  it.each([
    ["signed out", null],
    ["not the owner", "other" as const],
  ])("is refused when %s, and writes nothing", async (_label, user) => {
    const all = await actions();
    expect(all.length).toBeGreaterThanOrEqual(42);
    const before = await counts();
    browser.cookie = user ? cookies[user] : "";

    for (const [name, action] of all) {
      expect(await action({}), name).toEqual({ data: null, error: { message: "not allowed" } });
    }
    expect(await counts()).toEqual(before);
  });

  it("gets past the gate as the owner (control)", async () => {
    browser.cookie = cookies.owner;
    for (const [name, action] of await actions()) {
      const { error } = await action({});
      expect(error?.message, name).toBeTruthy();
      expect(error?.message, name).not.toBe("not allowed");
    }
  });
});

describe("protected pages", () => {
  it("00008: every page that uses a service reads through ownerRead", () => {
    const pages = files.filter((f) => /^app\/\(protected\)\/.*page\.tsx$/.test(f));
    const reading = pages.filter((f) =>
      /@\/server\/[^"']+\/service/.test(readFileSync(path.join(src, f), "utf8"))
    );
    expect(reading.length).toBeGreaterThan(10);
    for (const file of reading) {
      expect(readFileSync(path.join(src, file), "utf8"), file).toMatch(/\bownerRead\(/);
    }
  });
});
