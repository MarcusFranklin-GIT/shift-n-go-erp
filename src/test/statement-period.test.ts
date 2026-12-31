import { describe, it, expect } from "vitest";
import { monthOptions, parseStatementPeriod, yearOptions } from "@/lib/statement-period";

describe("parseStatementPeriod: months", () => {
  it("covers the whole calendar month with its label", () => {
    expect(parseStatementPeriod("2026-01")).toEqual({
      value: "2026-01",
      from: "2026-01-01",
      to: "2026-01-31",
      label: "January 2026",
    });
    expect(parseStatementPeriod("2026-04")).toEqual({
      value: "2026-04",
      from: "2026-04-01",
      to: "2026-04-30",
      label: "April 2026",
    });
  });

  it("ends February on the 28th, or the 29th in a leap year", () => {
    expect(parseStatementPeriod("2027-02")?.to).toBe("2027-02-28");
    expect(parseStatementPeriod("2028-02")?.to).toBe("2028-02-29");
    expect(parseStatementPeriod("2100-02")?.to).toBe("2100-02-28");
  });

  it("keeps December and the next January in their own years", () => {
    expect(parseStatementPeriod("2026-12")).toMatchObject({
      from: "2026-12-01",
      to: "2026-12-31",
      label: "December 2026",
    });
    expect(parseStatementPeriod("2027-01")).toMatchObject({
      from: "2027-01-01",
      to: "2027-01-31",
      label: "January 2027",
    });
  });
});

describe("parseStatementPeriod: years", () => {
  it("runs January to December", () => {
    expect(parseStatementPeriod("2026")).toEqual({
      value: "2026",
      from: "2026-01-01",
      to: "2026-12-31",
      label: "2026",
    });
    expect(parseStatementPeriod("2028")).toMatchObject({ from: "2028-01-01", to: "2028-12-31" });
  });
});

describe("parseStatementPeriod: bad input", () => {
  it.each([
    undefined,
    "",
    "abc",
    "26",
    "20260",
    "2026-00",
    "2026-13",
    "2026-1",
    "2026-001",
    "2026-01-01",
    "2026/01",
    "0026-01", "01-2026",
    " 2026",
    "2026-01 ",
  ])("gives null for %j", (value) => {
    expect(parseStatementPeriod(value)).toBeNull();
  });
});

describe("monthOptions", () => {
  const options = monthOptions(new Date("2026-12-14T06:00:00Z"));

  it("lists the last 36 months, the running one first", () => {
    expect(options).toHaveLength(36);
    expect(options[0]).toEqual({ value: "2026-12", label: "December 2026" });
    expect(options[1]).toEqual({ value: "2026-11", label: "November 2026" });
    expect(options[35]).toEqual({ value: "2024-01", label: "January 2024" });
  });

  it("steps back from January to December without a gap or a repeat", () => {
    const values = options.map((o) => o.value);
    expect(values.slice(11, 13)).toEqual(["2026-01", "2025-12"]);
    expect(new Set(values).size).toBe(36);
    expect(values).toEqual([...values].sort().reverse());
  });

  it("does not skip a short month when today is the 31st", () => {
    const values = monthOptions(new Date("2027-03-31T06:00:00Z")).map((o) => o.value);
    expect(values.slice(0, 3)).toEqual(["2027-03", "2027-02", "2027-01"]);
  });

  it("moves to the new month at midnight IST, not UTC", () => {
    expect(monthOptions(new Date("2026-12-31T18:29:59Z"))[0].value).toBe("2026-12");
    expect(monthOptions(new Date("2026-12-31T18:30:00Z"))[0].value).toBe("2027-01");
  });
});

describe("yearOptions", () => {
  it("lists the last 5 years, the running one first", () => {
    expect(yearOptions(new Date("2026-12-14T06:00:00Z"))).toEqual(
      ["2026", "2025", "2024", "2023", "2022"].map((year) => ({ value: year, label: year })),
    );
  });

  it("moves to the new year at midnight IST, not UTC", () => {
    expect(yearOptions(new Date("2026-12-31T18:29:59Z"))[0].value).toBe("2026");
    expect(yearOptions(new Date("2026-12-31T18:30:00Z"))[0].value).toBe("2027");
  });
});
