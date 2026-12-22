/**
 * pnpm db:seed: a test owner (E2E_EMAIL / E2E_PASSWORD) and the sample story, for local
 * development and the end-to-end test. Run `pnpm db:setup` first.
 * Only for an empty database on this computer.
 */
import { MongoClient } from "mongodb";

import { createOwner } from "../../src/server/auth/create-owner";
import { seedStory } from "../../src/server/test/story";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** The connection string in `name`, refused unless every host in it is this computer. */
function localUri(name: string): string {
  const uri = env(name);
  const { options } = new MongoClient(uri);
  const local =
    !options.srvHost &&
    options.hosts.every(({ host }) => host === "localhost" || host === "127.0.0.1");
  if (!local) throw new Error(`${name} must point at localhost or 127.0.0.1: seeding refused.`);
  return uri;
}

async function main(): Promise<void> {
  // Everything is checked before anything is written.
  const uri = localUri("MONGODB_URI");
  const adminUri = localUri("MONGODB_ADMIN_URI");
  const dbName = env("MONGODB_DB");
  const owner = { email: env("E2E_EMAIL"), password: env("E2E_PASSWORD") };
  env("BETTER_AUTH_URL");
  env("BETTER_AUTH_SECRET");

  const admin = new MongoClient(adminUri);
  // The story is written as the app user, with only the app's rights.
  const app = new MongoClient(uri);
  try {
    const db = app.db(dbName);
    if (!(await db.collection("parties").findOne({ kind: "company" }))) {
      throw new Error("Run `pnpm db:setup` first.");
    }
    const used =
      (await db.collection("app_owner").findOne({})) ??
      (await db.collection("parties").findOne({ kind: { $ne: "company" } })) ??
      (await db.collection("cars").findOne({})) ??
      (await db.collection("capital_entries").findOne({}));
    if (used) throw new Error(`Database ${dbName} is not empty: seeding refused.`);

    await createOwner({ client: admin, db: admin.db(dbName) }, owner);
    await seedStory(db, app);
    console.log(`Seeded ${dbName}.`);
  } finally {
    await app.close();
    await admin.close();
  }
}

main().catch((error: unknown) => {
  // The message only: an error object could carry the password.
  console.error(error instanceof Error ? error.message : "Could not seed the database.");
  process.exitCode = 1;
});
