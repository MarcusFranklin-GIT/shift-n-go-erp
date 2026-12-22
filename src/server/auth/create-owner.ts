import "server-only";

import type { Db, MongoClient } from "mongodb";
import { z } from "zod";

import { runTx } from "../db/tx";
import { insert } from "../db/write";
import { UserError } from "../errors";
import { createAuth, MIN_PASSWORD } from "./auth";

const input = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email("enter a valid email")),
  password: z
    .string()
    .min(MIN_PASSWORD, `the password needs at least ${MIN_PASSWORD} characters`)
    .max(128, "the password can have at most 128 characters"),
});

/**
 * Make the one owner login. Needs an admin connection: the app user cannot write `app_owner`.
 * Refused when an owner exists.
 */
export async function createOwner(
  { client, db }: { client: MongoClient; db: Db },
  values: { email: string; password: string }
): Promise<void> {
  const parsed = input.safeParse(values);
  if (!parsed.success) throw new UserError(parsed.error.issues[0].message);
  const { email, password } = parsed.data;

  if (await db.collection("app_owner").findOne({})) throw new UserError("an owner already exists");

  const { internalAdapter, password: hasher } = await createAuth(db, client).$context;
  // Without an owner row, a login with this email is what a failed run left behind.
  const left = await internalAdapter.findUserByEmail(email);
  if (left) await internalAdapter.deleteUser(left.user.id);

  const user = await internalAdapter.createUser(
    { email, name: "Owner", emailVerified: true },
    { method: "email-password" }
  );
  await internalAdapter.linkAccount({
    userId: user.id,
    providerId: "credential",
    accountId: user.id,
    password: await hasher.hash(password),
  });
  // The fixed _id means two runs at once still leave one owner.
  await runTx({ client, db, userId: user.id }, (tx) =>
    insert(tx, "app_owner", { _id: "owner", user_id: user.id })
  );
}
