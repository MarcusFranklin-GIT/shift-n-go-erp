/**
 * pnpm db:erase-info-prices [--apply]: erase the old expected and agreed prices. Without
 * --apply it only reports. Run db:setup first and back up: it cannot be undone.
 * Connects with MONGODB_ADMIN_URI. Safe to repeat.
 */
import { MongoClient } from "mongodb";

import { eraseInfoPrices } from "../../src/server/db/erase-info-prices";

function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== "--apply")) throw new Error("The only option is --apply.");
  const apply = args.includes("--apply");

  const client = new MongoClient(env("MONGODB_ADMIN_URI"));
  try {
    const db = client.db(env("MONGODB_DB"));
    // Host and database name only: the connection string carries the password.
    const { srvHost, hosts } = client.options;
    console.log(`Host: ${srvHost ?? hosts.join(", ")}`);
    console.log(`Database: ${db.databaseName}`);

    const { cars, ps_cars, blocked } = await eraseInfoPrices(db, { apply });
    console.log(`Documents with an old price: cars ${cars}, ps_cars ${ps_cars}.`);

    if (blocked.length) {
      console.error("Nothing was changed. These documents still have listed_price (ids):");
      for (const id of blocked) console.error(`  ${id}`);
      console.error("Run db:convert-prices first, then run this again.");
      process.exitCode = 1;
    } else if (apply) {
      console.log("Erased. Nothing else was changed.");
    } else {
      console.log("Report only, nothing was changed. Run again with --apply to erase.");
    }
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  // The message only: an error object could carry the password.
  console.error(error instanceof Error ? error.message : "Could not erase the old prices.");
  process.exitCode = 1;
});
