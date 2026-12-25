/** Cash + Bank split of one money movement. */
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

/** An investor's balances in rupees, as the screens get them. */
export interface Available {
  cash: number;
  bank: number;
}

/**
 * Why a typed split cannot be saved for `total`, or undefined. With `available`, a part
 * above 0 may not be more than that account holds; nothing typed counts as all cash.
 */
export function splitError(
  split: Split,
  total: string,
  available?: Available,
): string | undefined {
  const empty = blank(split);
  if (empty && !available) return undefined;
  const cash = empty ? String(total) : part(split.cash);
  const bank = empty ? "0" : part(split.bank);
  if (cash === null || bank === null) return "Enter cash and bank as amounts like 4,00,000";
  const amount = typedPaise(total);
  const cashPaise = empty ? amount : toPaise(cash);
  const bankPaise = toPaise(bank);
  if (cashPaise + bankPaise !== amount) {
    return `Cash and bank must add up to ${formatPaise(amount)}`;
  }
  if (!available) return undefined;
  for (const [paise, account] of [
    [cashPaise, "cash"],
    [bankPaise, "bank"],
  ] as const) {
    const held = toPaise(available[account]);
    if (paise > 0 && paise > held) return `Only ${formatPaise(held)} in ${account}`;
  }
  return undefined;
}

/** For an edit, where nothing sent keeps the stored split: an emptied one means all cash. */
export function editSplit(split: Split, total: string): Split {
  return blank(split) ? { cash: total, bank: "0" } : split;
}

/**
 * `split` was entered for `was`; the amount is now `total`. All cash or all bank stays so on
 * the new amount. Anything else is left as typed, for `splitError` to check.
 */
export function followTotal(split: Split, was: string, total: string): Split {
  const amount = typedPaise(was);
  const zero = (text: string) => {
    const value = part(text);
    return value !== null && toPaise(value) === 0;
  };
  if (amount > 0 && typedPaise(split.cash) === amount && zero(split.bank)) return { ...split, cash: total };
  if (amount > 0 && typedPaise(split.bank) === amount && zero(split.cash)) return { ...split, bank: total };
  return split;
}
