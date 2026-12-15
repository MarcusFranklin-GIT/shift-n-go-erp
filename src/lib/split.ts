/** Cash + Bank split of one company money movement. */
import { toRupeeString } from "./format";
import { formatPaise, toPaise, typedPaise } from "./paise";

export interface Split {
  cash: string;
  bank: string;
}

export const EMPTY_SPLIT: Split = { cash: "", bank: "" };

/** Prefill from stored columns (null on rows the company has not paid or received). */
export function splitFrom(
  cash: number | string | null | undefined,
  bank: number | string | null | undefined,
): Split {
  return { cash: cash == null ? "" : String(cash), bank: bank == null ? "" : String(bank) };
}

const blank = (split: Split) => !split.cash.trim() && !split.bank.trim();
const part = (text: string) => (text.trim() ? toRupeeString(text) : "0");

/**
 * Values to send: both null when nothing is typed (the database then records all cash).
 * Text that is not an amount sends 0 + 0, which the database rejects.
 */
export function splitValues(split: Split): { cash: string | null; bank: string | null } {
  if (blank(split)) return { cash: null, bank: null };
  const cash = part(split.cash);
  const bank = part(split.bank);
  return cash === null || bank === null ? { cash: "0", bank: "0" } : { cash, bank };
}

/** Why a typed split cannot be saved for `total`, or undefined. */
export function splitError(split: Split, total: string): string | undefined {
  if (blank(split)) return undefined;
  const cash = part(split.cash);
  const bank = part(split.bank);
  if (cash === null || bank === null) return "Enter cash and bank as amounts like 4,00,000";
  const amount = typedPaise(total);
  return toPaise(cash) + toPaise(bank) === amount
    ? undefined
    : `Cash and bank must add up to ${formatPaise(amount)}`;
}
