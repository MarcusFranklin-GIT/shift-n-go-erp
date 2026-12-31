/** Calendar dates in Asia/Kolkata as yyyy-mm-dd strings (the format SQL `date` columns use). */

const IST = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export type Period = "this_month" | "last_month" | "this_year" | "this_financial_year";

export type DateRange = { from: string; to: string };

export function todayIST(now: Date = new Date()): string {
  const parts = IST.formatToParts(now);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** The day after a yyyy-mm-dd date. */
export function nextDay(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + 1)).toISOString().slice(0, 10);
}

/**
 * Inclusive range for a period. Current periods end today; `last_month` is the whole month.
 * The financial year runs 1 April to 31 March.
 */
export function periodIST(period: Period, now: Date = new Date()): DateRange {
  const today = todayIST(now);
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));

  switch (period) {
    case "this_month":
      return { from: `${today.slice(0, 7)}-01`, to: today };
    case "last_month": {
      // Day 0 of the current month is the last day of the previous one.
      const to = new Date(Date.UTC(year, month - 1, 0)).toISOString().slice(0, 10);
      return { from: `${to.slice(0, 7)}-01`, to };
    }
    case "this_year":
      return { from: `${year}-01-01`, to: today };
    case "this_financial_year":
      return { from: `${month >= 4 ? year : year - 1}-04-01`, to: today };
  }
}
