/** Statement periods: a calendar month ("2026-01") or a year ("2026"), by the date in Asia/Kolkata. */

import { todayIST, type DateRange } from "./date";
import { formatDate } from "./format";

/** First month of a statement year (1 = January, so a year is January to December). */
const YEAR_FIRST_MONTH = 1;

const MONTHS_LISTED = 36;
const YEARS_LISTED = 5;

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export type StatementPeriod = DateRange & { value: string; label: string };

export type PeriodOption = { value: string; label: string };

const pad = (n: number) => String(n).padStart(2, "0");

/** `month` is 1-12 and may overflow into the next or previous year; day 0 is the day before the 1st. */
function isoDate(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function parseStatementPeriod(value: string | null | undefined): StatementPeriod | null {
  const match = /^([1-9]\d{3})(?:-(0[1-9]|1[0-2]))?$/.exec(value ?? "");
  if (!match) return null;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : null;
  const first = month ?? YEAR_FIRST_MONTH;
  const length = month ? 1 : 12;
  return {
    value: match[0],
    from: isoDate(year, first, 1),
    to: isoDate(year, first + length, 0),
    label: month ? `${MONTH_NAMES[month - 1]} ${year}` : match[1],
  };
}

/** The last 36 months, the running one first. */
export function monthOptions(now: Date = new Date()): PeriodOption[] {
  const today = todayIST(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return Array.from({ length: MONTHS_LISTED }, (_, back) => {
    const value = isoDate(year, month - back, 1).slice(0, 7);
    return { value, label: parseStatementPeriod(value)!.label };
  });
}

/** The last 5 years, the running one first. */
export function yearOptions(now: Date = new Date()): PeriodOption[] {
  const today = todayIST(now);
  const running = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) < YEAR_FIRST_MONTH ? 1 : 0);
  return Array.from({ length: YEARS_LISTED }, (_, back) => {
    const value = String(running - back);
    return { value, label: value };
  });
}

/** "January 2026" or "2026" for a whole month or year, else the two dates. */
export function periodTitle(from: string, to: string): string {
  const match = [from.slice(0, 7), from.slice(0, 4)]
    .map(parseStatementPeriod)
    .find((p) => p?.from === from && p.to === to);
  return match?.label ?? `${formatDate(from)} – ${formatDate(to)}`;
}
