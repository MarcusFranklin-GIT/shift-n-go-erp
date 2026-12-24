import "server-only";

import { Long } from "mongodb";

import { toRupeeString } from "@/lib/format";
import { AMOUNT_ERROR } from "@/lib/paise";

import { UserError } from "./errors";

/** Money is whole paise: a JS integer in code, int64 in the database. */

/** numeric(14,2) in paise. */
const MAX_PAISE = 99_999_999_999_999;

function check(paise: number): number {
  if (!Number.isSafeInteger(paise) || Math.abs(paise) > MAX_PAISE) {
    throw new RangeError(`not a paise amount: ${paise}`);
  }
  return paise;
}

/** The only way money is written: the driver would store a large plain number as a double. */
export function toDbPaise(paise: number): Long {
  return Long.fromNumber(check(paise));
}

/** Typed or sent rupees ("4,00,000.50") -> paise, without going through a float. */
export function parseRupees(
  input: unknown,
  { allowNegative = false }: { allowNegative?: boolean } = {}
): number {
  const typed = typeof input === "number" ? String(input) : input;
  const value = typeof typed === "string" ? toRupeeString(typed, { allowNegative }) : null;
  if (value === null) throw new UserError(AMOUNT_ERROR);

  const [whole, fraction = ""] = value.replace("-", "").split(".");
  const paise = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return value.startsWith("-") ? -paise : paise;
}

/** Paise -> the rupee number that `src/lib/types.ts` shapes carry to the screens. */
export function toRupees(paise: number): number {
  return check(paise) / 100;
}

const INR = new Intl.NumberFormat("en-IN");

/** Indian grouping, paise only when there are some: ₹10,00,000 or ₹1,00,000.50. */
export function inr(paise: number): string {
  const abs = Math.abs(paise);
  const rest = abs % 100;
  const fraction = rest ? `.${String(rest).padStart(2, "0")}` : "";
  return `${paise < 0 ? "-" : ""}₹${INR.format((abs - rest) / 100)}${fraction}`;
}
