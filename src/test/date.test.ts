import { describe, it, expect } from "vitest";
import { nextDay, periodIST, todayIST } from "@/lib/date";

describe("nextDay", () => {
  it("crosses month, year and leap-day ends", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2028-02-28")).toBe("2028-02-29");
  });
});

describe("todayIST", () => {
  it("rolls over at midnight IST, not UTC", () => {
    expect(todayIST(new Date("2026-12-13T18:29:59Z"))).toBe("2026-12-13");
    expect(todayIST(new Date("2026-12-13T18:30:00Z"))).toBe("2026-12-14");
  });
});

describe("periodIST", () => {
  const now = new Date("2026-12-14T06:00:00Z");

  it("returns current periods up to today", () => {
    expect(periodIST("this_month", now)).toEqual({ from: "2026-12-01", to: "2026-12-14" });
    expect(periodIST("this_year", now)).toEqual({ from: "2026-01-01", to: "2026-12-14" });
    expect(periodIST("this_financial_year", now)).toEqual({ from: "2026-04-01", to: "2026-12-14" });
  });

  it("returns the whole of last month, across a year boundary and leap years", () => {
    expect(periodIST("last_month", new Date("2027-01-10T06:00:00Z"))).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
    expect(periodIST("last_month", new Date("2028-03-05T06:00:00Z"))).toEqual({
      from: "2028-02-01",
      to: "2028-02-29",
    });
  });

  it("starts the financial year in the previous April before April", () => {
    expect(periodIST("this_financial_year", new Date("2027-03-31T06:00:00Z")).from).toBe("2026-04-01");
    expect(periodIST("this_financial_year", new Date("2027-03-31T19:00:00Z")).from).toBe("2027-04-01");
  });
});
