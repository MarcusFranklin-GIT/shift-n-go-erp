import "server-only";

import { betterAuth } from "better-auth";
import { mongodbAdapter } from "better-auth/adapters/mongodb";
import type { Db, MongoClient } from "mongodb";

import { getClient, getDb } from "../db/client";

export const MIN_PASSWORD = 12;

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/**
 * Email + password with sessions in the database. There is no sign-up: the one login is made
 * by `pnpm db:create-owner`. Collections and indexes are in db/schema.ts.
 */
export function createAuth(db: Db, client: MongoClient) {
  return betterAuth({
    baseURL: env("BETTER_AUTH_URL"),
    secret: env("BETTER_AUTH_SECRET"),
    database: mongodbAdapter(db, { client }),
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: MIN_PASSWORD },
    // A fixed week: pages cannot renew the cookie, so the row is not renewed either.
    session: { expiresIn: 60 * 60 * 24 * 7, disableSessionRefresh: true },
    // Counted in the database: serverless instances share no memory. On in every environment.
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 100,
      customRules: { "/sign-in/email": { window: 60, max: 5 } },
    },
    telemetry: { enabled: false },
  });
}

let cached: ReturnType<typeof createAuth> | undefined;

/** Made on first use, so a build needs no environment variables. */
export function getAuth() {
  cached ??= createAuth(getDb(), getClient());
  return cached;
}
