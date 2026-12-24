/**
 * pnpm db:convert-prices [--apply]: rename `listed_price` to `expected_price` and fill
 * `owner_paid`. Without --apply it only reports. Stop using the app and back up first.
 * Connects with MONGODB_ADMIN_URI. Safe to repeat.
 */
import { MongoClient } from "mongodb";

import { convertPrices } from "../../src/server/db/convert-prices";
import { toRupees } from "../../src/server/money";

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

    const { cars, ps_cars, blocked, totals } = await convertPrices(db, { apply });
    console.log(`Documents with the old price field: cars ${cars}, ps_cars ${ps_cars}.`);
    console.log(
      `Park & Sell income ₹${toRupees(totals.income)}; ` +
        `capital entries ${totals.entries}, total ₹${toRupees(totals.total)}.`
    );

    if (blocked.length) {
      console.error("Nothing was changed. Sold below the agreed price (ps_cars ids):");
      for (const id of blocked) console.error(`  ${id}`);
      console.error("Cancel these sales in the old version first, then run this again.");
      process.exitCode = 1;
    } else if (apply) {
      console.log("Converted. Income and capital entries are unchanged.");
    } else {
      console.log("Report only, nothing was changed. Run again with --apply to convert.");
    }
  } finally {
    await client.close();
  }
}

main().catch((error: unknown) => {
  // The message only: an error object could carry the password.
  console.error(error instanceof Error ? error.message : "Could not convert the database.");
  process.exitCode = 1;
});
