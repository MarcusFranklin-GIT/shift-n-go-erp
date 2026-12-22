import { randomUUID } from "node:crypto";
import { MongoClient, type Db } from "mongodb";
import { inject, vi } from "vitest";

import { getAuth } from "../auth/auth";
import { createOwner } from "../auth/create-owner";
import { APP_ROLE, applyAppRole } from "../db/schema";

/** Real logins for tests: sign in over HTTP and hand the cookie to `next/headers`. */

export const BASE_URL = "http://localhost:3000";
export const EMAIL = "owner@example.test";
export const PASSWORD = `pw-${randomUUID()}`;

/** The cookie `next/headers` returns. Mock it with `vi.mock("next/headers", ...)`. */
export const browser = { cookie: "" };

/** Point the app at this file's database, as a user that holds only the app role. */
export async function useAppUser(admin: MongoClient, db: Db): Promise<void> {
  await applyAppRole(db);
  const user = `auth_${db.databaseName}`;
  await admin.db("admin").command({
    createUser: user,
    pwd: "test-app",
    roles: [{ role: APP_ROLE, db: db.databaseName }],
  });
  const uri = new URL(inject("mongoUri"));
  uri.username = user;
  uri.password = "test-app";
  vi.stubEnv("MONGODB_URI", uri.toString());
  vi.stubEnv("MONGODB_DB", db.databaseName);
  vi.stubEnv("BETTER_AUTH_SECRET", randomUUID() + randomUUID());
  vi.stubEnv("BETTER_AUTH_URL", BASE_URL);
}

export function post(path: string, body: unknown, { ip = "203.0.113.1", auth = getAuth() } = {}) {
  return auth.handler(
    new Request(`${BASE_URL}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: BASE_URL,
        "x-forwarded-for": ip,
        ...(browser.cookie ? { cookie: browser.cookie } : {}),
      },
      body: JSON.stringify(body),
    })
  );
}

export async function signIn(email = EMAIL, password = PASSWORD): Promise<Response> {
  const response = await post("/sign-in/email", { email, password });
  browser.cookie = response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");
  return response;
}

export const addOwner = (admin: MongoClient, db: Db) =>
  createOwner({ client: admin, db }, { email: EMAIL, password: PASSWORD });

/** A login that is not the owner. Nothing in the app can make one; this is the guard behind that. */
export async function addOtherUser(email: string): Promise<string> {
  const { internalAdapter, password } = await getAuth().$context;
  const user = await internalAdapter.createUser(
    { email, name: "Other", emailVerified: true },
    { method: "email-password" }
  );
  await internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await password.hash(PASSWORD),
  });
  return user.id;
}
