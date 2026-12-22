/**
 * pnpm db:setup: validators, indexes, fixed rows, app role and (locally) the app user.
 * Connects with MONGODB_ADMIN_URI. Safe to repeat.
 */
import { MongoClient, MongoServerError } from "mongodb";

import { APP_ROLE, appPrivileges, applyAppRole, applySchema } from "../../src/server/db/schema";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Create the user named in MONGODB_URI, holding only the app role. */
async function createAppUser(client: MongoClient, dbName: string): Promise<void> {
  if (!process.env.MONGODB_URI) return;
  const { options } = new MongoClient(process.env.MONGODB_URI);
  const user = options.credentials?.username;
  if (!user) return console.log("MONGODB_URI has no user: app user not created.");

  const authDb = client.db(options.credentials?.source ?? "admin");
  const found = await authDb.command({ usersInfo: user });
  const roles = (found.users[0]?.roles ?? null) as { role: string; db: string }[] | null;
  if (!roles) {
    await authDb.command({
      createUser: user,
      pwd: options.credentials?.password,
      roles: [{ role: APP_ROLE, db: dbName }],
    });
    console.log(`Created app user ${user}.`);
  } else if (roles.length !== 1 || roles[0].role !== APP_ROLE || roles[0].db !== dbName) {
    throw new Error(`User ${user} exists with other roles; the app must have only ${APP_ROLE}.`);
  }
}

async function main(): Promise<void> {
  const client = new MongoClient(env("MONGODB_ADMIN_URI"));
  try {
    const db = client.db(env("MONGODB_DB"));
    await applySchema(db);
    console.log("Collections, validators and indexes are up to date.");
    try {
      await applyAppRole(db);
      await createAppUser(client, db.databaseName);
      console.log(`Role ${APP_ROLE} is up to date.`);
    } catch (error) {
      if (!(error instanceof MongoServerError)) throw error;
      console.error(`Could not set up the app role or user: ${error.message}`);
      console.error("On Atlas, create them in Database Access with these privileges:");
      console.error(JSON.stringify(appPrivileges(db.databaseName), null, 2));
      process.exitCode = 1;
    }
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
