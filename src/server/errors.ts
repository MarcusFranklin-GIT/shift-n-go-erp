import "server-only";

/** A business error: its message is shown to the owner as it is. */
export class UserError extends Error {
  override name = "UserError";
}
