/**
 * pnpm db:create-owner: make the one owner login. Run `pnpm db:setup` first.
 * Connects with MONGODB_ADMIN_URI (and needs BETTER_AUTH_*). The password is only ever typed at the prompt.
 */
import { createInterface } from "node:readline/promises";
import { MongoClient } from "mongodb";

import { createOwner } from "../../src/server/auth/create-owner";
import { readHidden } from "../../src/server/auth/hidden-input";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function main(): Promise<void> {
  if (process.argv.length > 2) throw new Error("This takes no arguments: it asks for them.");
  if (!process.stdin.isTTY) throw new Error("Run this in an interactive terminal.");
  // Asked for here so that a missing one stops the run before the password is typed.
  env("BETTER_AUTH_URL");
  env("BETTER_AUTH_SECRET");
  const client = new MongoClient(env("MONGODB_ADMIN_URI"));
  try {
    const db = client.db(env("MONGODB_DB"));
    if (await db.collection("app_owner").findOne({})) throw new Error("An owner already exists.");

    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    const email = await prompt.question("Owner email: ");
    prompt.close();
    const password = await readHidden("Password: ");
    if ((await readHidden("Password again: ")) !== password) {
      throw new Error("The passwords do not match.");
    }

    await createOwner({ client, db }, { email, password });
    console.log("Owner created.");
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  // The message only: an error object could carry what was typed.
  console.error(error instanceof Error ? error.message : "Could not create the owner.");
  process.exitCode = 1;
});
