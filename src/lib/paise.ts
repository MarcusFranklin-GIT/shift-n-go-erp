/** Integer paise for live previews only; saved totals always come from SQL. */
import { formatINR, toRupeeString } from "./format";

/** A numeric(14,2) value (from SQL or `toRupeeString`) as whole paise. */
export function toPaise(value: number | string): number {
  return Math.round(Number(value) * 100);
}

/** Whole paise back to a numeric string, e.g. 150 -> "1.50". */
export function fromPaise(paise: number): string {
  const abs = Math.abs(paise);
  return `${paise < 0 ? "-" : ""}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

export function formatPaise(paise: number): string {
  return formatINR(fromPaise(paise));
}

/** Paise of typed text; blank or invalid counts as 0 in a preview. */
export function typedPaise(text: string): number {
  return toPaise(toRupeeString(text) ?? 0);
}

/** Field error for a typed amount that must be above zero. Blank is fine unless required. */
export function amountError(text: string, required = true): string | undefined {
  if (text.trim() === "") return required ? "Enter an amount" : undefined;
  const value = toRupeeString(text);
  if (value === null) return "Enter an amount like 4,00,000 or 4,00,000.50";
  if (toPaise(value) === 0) return "Enter an amount above zero";
  return undefined;
}

/** Typed amount -> numeric string for the database, or null unless it is above zero. */
export function positiveRupees(input: string): string | null {
  const value = toRupeeString(input);
  return value !== null && /[1-9]/.test(value) ? value : null;
}

/** a - b in rupees, worked in whole paise so no float error creeps in. */
export function rupeeDiff(a: number | string, b: number | string): number {
  return (Math.round(Number(a) * 100) - Math.round(Number(b) * 100)) / 100;
}

/** A numeric(14,2) value as input text with two decimals, e.g. 500000 -> "500000.00". */
export function rupeesToText(value: number | string): string {
  return fromPaise(toPaise(value));
}

/** value as a percentage of base to one decimal; null unless base is above zero. */
export function percentOf(value: number | string, base: number | string): string | null {
  const basePaise = toPaise(base);
  if (basePaise <= 0) return null;
  const paise = toPaise(value);
  // Whole tenths of a percent, halves away from zero. BigInt: paise * 2000 can pass 2^53.
  const base2 = BigInt(basePaise) * BigInt(2);
  const tenths = Number((BigInt(Math.abs(paise)) * BigInt(2000) + BigInt(basePaise)) / base2);
  const sign = paise < 0 && tenths > 0 ? "-" : "";
  return `${sign}${Math.floor(tenths / 10)}.${tenths % 10}%`;
}

export const AMOUNT_ERROR = "Enter an amount above zero, for example 4,00,000.";
