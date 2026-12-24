import { describe, expect, it } from "vitest";
import { percentOf, positiveRupees, rupeeDiff, rupeesToText } from "@/lib/paise";

describe("positiveRupees", () => {
  it("keeps grouped amounts whole", () => {
    expect(positiveRupees("4,00,000")).toBe("400000");
  });
  it("rejects zero, negatives and junk", () => {
    for (const input of ["0", "0.00", "-5", "abc", ""]) expect(positiveRupees(input)).toBeNull();
  });
});

describe("rupeeDiff", () => {
  it("subtracts in paise", () => {
    expect(rupeeDiff("0.30", "0.10")).toBe(0.2);
    expect(rupeeDiff(100000, "125000.50")).toBe(-25000.5);
  });
});

describe("rupeesToText", () => {
  it("writes rupees with two decimals", () => {
    expect(rupeesToText(500000)).toBe("500000.00");
    expect(rupeesToText("1234.5")).toBe("1234.50");
  });
});

describe("percentOf", () => {
  it("gives one decimal of the base", () => {
    expect(percentOf(40000, 500000)).toBe("8.0%");
    expect(percentOf(-15000, 500000)).toBe("-3.0%");
  });
  it("rounds exact halves away from zero", () => {
    expect(percentOf(1150, 100000)).toBe("1.2%");
    expect(percentOf(1250, 100000)).toBe("1.3%");
    expect(percentOf(-1150, 100000)).toBe("-1.2%");
  });
  it("stays exact at the largest amounts", () => {
    expect(percentOf("999999999999.99", "999999999999.99")).toBe("100.0%");
  });
  it("never shows -0.0%", () => {
    expect(percentOf(-1, 500000)).toBe("0.0%");
  });
  it("is null without a base above zero", () => {
    expect(percentOf(100, 0)).toBeNull();
    expect(percentOf(100, -500)).toBeNull();
  });
});
