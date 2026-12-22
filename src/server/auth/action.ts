import "server-only";

import type { z } from "zod";

import { getClient, getDb } from "../db/client";
import { runTx, type Tx } from "../db/tx";
import { UserError } from "../errors";
import { requireOwner, type OwnerContext } from "./owner";

export interface ActionContext extends OwnerContext {
  /** Run `work` in one transaction. */
  write<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
}

export type ActionResult<T> =
  | { data: T; error: null }
  | { data: null; error: { message: string } };

const MARK = Symbol.for("ownerAction");
const FAILED = "Something went wrong. Please try again.";

/**
 * Every export of an `actions.ts` is one of these. Server Actions are public endpoints:
 * the owner is checked first, then the input is parsed with `schema`.
 */
export function ownerAction<S extends z.ZodType, T>(
  schema: S,
  handler: (input: z.output<S>, ctx: ActionContext) => Promise<T>
): (input: z.input<S>) => Promise<ActionResult<T>> {
  const action = async (input: z.input<S>): Promise<ActionResult<T>> => {
    try {
      const { userId } = await requireOwner();
      const parsed = schema.safeParse(input);
      if (!parsed.success) throw new UserError(parsed.error.issues[0].message);

      const db = getDb();
      const data = await handler(parsed.data, {
        userId,
        db,
        write: (work) => runTx({ client: getClient(), db, userId }, work),
      });
      return { data, error: null };
    } catch (error) {
      if (!(error instanceof UserError)) console.error(error);
      const message = error instanceof UserError ? error.message : FAILED;
      return { data: null, error: { message } };
    }
  };
  return Object.assign(action, { [MARK]: true });
}

export function isOwnerAction(value: unknown): boolean {
  return typeof value === "function" && MARK in value;
}
