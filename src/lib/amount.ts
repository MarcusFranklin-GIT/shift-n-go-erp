import { toRupeeString } from "./format";

/** Typed amount -> numeric string for the database, or null unless it is above zero. */
export function positiveRupees(input: string): string | null {
  const value = toRupeeString(input);
  return value !== null && /[1-9]/.test(value) ? value : null;
}

/** a - b in rupees, worked in whole paise so no float error creeps in. */
export function rupeeDiff(a: number | string, b: number | string): number {
  return (Math.round(Number(a) * 100) - Math.round(Number(b) * 100)) / 100;
}

export const AMOUNT_ERROR = "Enter an amount above zero, for example 4,00,000.";
