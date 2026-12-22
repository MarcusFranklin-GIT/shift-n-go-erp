import { Long } from "mongodb";
import { describe, expect, it } from "vitest";

import { AMOUNT_ERROR } from "@/lib/paise";

import { parseRupees, toDbPaise, toRupees } from "./money";

describe("paise", () => {
  it("adds 0.10 and 0.20 exactly", () => {
    const sum = parseRupees("0.10") + parseRupees("0.20");
    expect(sum).toBe(30);
    expect(toRupees(sum)).toBe(0.3);
  });

  it.each([
    ["4,00,000", 40_000_000],
    ["₹ 4,00,000.5", 40_000_050],
    ["0", 0],
    ["999999999999.99", 99_999_999_999_999],
    [19.99, 1999],
  ])("reads %s", (input, paise) => {
    expect(parseRupees(input)).toBe(paise);
  });

  it("takes a negative only when asked", () => {
    expect(() => parseRupees("-1.05")).toThrow(AMOUNT_ERROR);
    expect(parseRupees("-1.05", { allowNegative: true })).toBe(-105);
  });

  it.each([
    ["three decimals", "1.005"],
    ["13 digits", "1000000000000"],
    ["blank", ""],
    ["words", "ten"],
    ["float error", 0.1 + 0.2],
    ["infinity", Infinity],
    ["a query object", { $gt: "" }],
    ["an array", ["5"]],
    ["null", null],
  ])("rejects %s", (_label, input) => {
    expect(() => parseRupees(input)).toThrow(AMOUNT_ERROR);
  });

  it("stores int64 and refuses anything that is not whole paise", () => {
    expect(toDbPaise(99_999_999_999_999)).toEqual(Long.fromString("99999999999999"));
    expect(() => toDbPaise(1.5)).toThrow(RangeError);
    expect(() => toDbPaise(100_000_000_000_000)).toThrow(RangeError);
  });
});
