import "server-only";

import type { Db } from "mongodb";

import { createClient } from "@/lib/supabase/server";

import { getDb } from "../db/client";
import { UserError } from "../errors";

export interface OwnerContext {
  userId: string;
  db: Db;
}

/** The server is the gate. Uses the Supabase login until the login step of the port. */
export async function requireOwner(): Promise<{ userId: string }> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new UserError("not allowed");

  const { data: owner } = await supabase
    .from("app_owner")
    .select("id")
    .eq("user_id", user.id)
    .single();
  if (!owner) throw new UserError("not allowed");

  return { userId: user.id };
}

/** For pages: check the owner, then read. A layout check does not protect a page. */
export async function ownerRead<T>(read: (ctx: OwnerContext) => Promise<T>): Promise<T> {
  const { userId } = await requireOwner();
  return read({ userId, db: getDb() });
}
