import "server-only";

import type { Db } from "mongodb";
import { headers } from "next/headers";

import { getDb } from "../db/client";
import { UserError } from "../errors";
import { getAuth } from "./auth";

export interface OwnerContext {
  userId: string;
  db: Db;
}

export type OwnerState =
  | { status: "signed_out" }
  | { status: "not_owner" }
  | { status: "owner"; userId: string };

/** Who is asking: the session is read from the database, then matched against `app_owner`. */
export async function ownerState(): Promise<OwnerState> {
  // First: it marks the page as dynamic before anything reads the environment.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return { status: "signed_out" };

  const owner = await getDb()
    .collection<{ _id: string; user_id: string }>("app_owner")
    .findOne({ _id: "owner", user_id: session.user.id });
  return owner ? { status: "owner", userId: session.user.id } : { status: "not_owner" };
}

/** The server is the gate. */
export async function requireOwner(): Promise<{ userId: string }> {
  const state = await ownerState();
  if (state.status !== "owner") throw new UserError("not allowed");
  return { userId: state.userId };
}

/** For pages: check the owner, then read. A layout check does not protect a page. */
export async function ownerRead<T>(read: (ctx: OwnerContext) => Promise<T>): Promise<T> {
  const { userId } = await requireOwner();
  return read({ userId, db: getDb() });
}
