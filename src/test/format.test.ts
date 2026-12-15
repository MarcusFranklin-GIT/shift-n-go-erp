import { describe, it, expect } from "vitest";
import { formatINR, formatINRCompact, parseAmount, parseINR, toRupeeString } from "@/lib/format";

describe("formatINR", () => {
  it("formats with Indian grouping and paisa", () => {
    expect(formatINR(100000)).toBe("₹1,00,000.00");
  });

  it("formats large numbers", () => {
    expect(formatINR(12345678)).toBe("₹1,23,45,678.00");
  });

  it("formats small amounts", () => {
    expect(formatINR(42)).toBe("₹42.00");
  });

  it("formats paisa", () => {
    expect(formatINR(1234.56)).toBe("₹1,234.56");
  });

  it("formats negative amounts", () => {
    expect(formatINR(-50000)).toBe("-₹50,000.00");
  });

  it("formats zero", () => {
    expect(formatINR(0)).toBe("₹0.00");
  });

  it("accepts string input", () => {
    expect(formatINR("420000")).toBe("₹4,20,000.00");
  });

  it("formats without decimals", () => {
    expect(formatINR(420000, false)).toBe("₹4,20,000");
  });

  it("handles NaN input", () => {
    expect(formatINR("abc")).toBe("₹0.00");
  });
});

describe("formatINRCompact", () => {
  it("formats crores", () => {
    expect(formatINRCompact(10000000)).toBe("₹1 Cr");
  });

  it("formats crores with decimal", () => {
    expect(formatINRCompact(15000000)).toBe("₹1.5 Cr");
  });

  it("formats 10 crores", () => {
    expect(formatINRCompact(100000000)).toBe("₹10 Cr");
  });

  it("formats lakhs", () => {
    expect(formatINRCompact(500000)).toBe("₹5 L");
  });

  it("formats lakhs with decimal", () => {
    expect(formatINRCompact(420000)).toBe("₹4.2 L");
  });

  it("formats thousands", () => {
    expect(formatINRCompact(5000)).toBe("₹5 K");
  });

  it("formats small amounts", () => {
    expect(formatINRCompact(500)).toBe("₹500");
  });

  it("formats negative lakhs", () => {
    expect(formatINRCompact(-300000)).toBe("-₹3 L");
  });

  it("handles string input", () => {
    expect(formatINRCompact("100000")).toBe("₹1 L");
  });

  it("handles NaN", () => {
    expect(formatINRCompact("abc")).toBe("₹0");
  });
});

describe("parseINR", () => {
  it("parses Indian-formatted string", () => {
    expect(parseINR("₹1,00,000")).toBe(100000);
  });

  it("parses with paisa", () => {
    expect(parseINR("₹1,234.56")).toBe(1234.56);
  });

  it("parses plain number string", () => {
    expect(parseINR("50000")).toBe(50000);
  });

  it("strips spaces and commas", () => {
    expect(parseINR("₹ 4,20,000.00")).toBe(420000);
  });

  it("returns 0 for garbage", () => {
    expect(parseINR("abc")).toBe(0);
  });

  it("parses negative", () => {
    expect(parseINR("-₹50,000")).toBe(-50000);
  });
});

describe("toRupeeString", () => {
  it("accepts Indian, thousands and plain input", () => {
    expect(toRupeeString("4,00,000")).toBe("400000");
    expect(toRupeeString("₹ 1,23,45,678.50")).toBe("12345678.50");
    expect(toRupeeString("400,000")).toBe("400000");
    expect(toRupeeString(" 345000 ")).toBe("345000");
    expect(toRupeeString("007")).toBe("7");
    expect(toRupeeString("0")).toBe("0");
  });

  it("rejects instead of truncating or returning zero", () => {
    for (const bad of ["", "abc", "12abc", "4,00", "4,0000", "1,,000", "1.234", "1.2.3", ".5", "1e5", "4 00 000"]) {
      expect(toRupeeString(bad), bad).toBeNull();
    }
  });

  it("rejects amounts too large for numeric(14,2)", () => {
    expect(toRupeeString("999999999999.99")).toBe("999999999999.99");
    expect(toRupeeString("1000000000000")).toBeNull();
  });

  it("rejects negatives unless allowed", () => {
    expect(toRupeeString("-500")).toBeNull();
    expect(toRupeeString("-₹5,000", { allowNegative: true })).toBe("-5000");
    expect(toRupeeString("-0", { allowNegative: true })).toBe("0");
  });
});

describe("parseAmount", () => {
  it.each([
    ["4,00,000", 400000],
    ["₹1,234.50", 1234.5],
    ["₹ 50,000", 50000],
    ["0", 0],
  ])("reads %s", (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it.each(["", "abc", "12abc", "1.2.3", "-5", "1.234", "1000000000000"])("rejects %j", (input) => {
    expect(parseAmount(input)).toBeNull();
  });
});
