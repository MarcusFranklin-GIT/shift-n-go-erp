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
