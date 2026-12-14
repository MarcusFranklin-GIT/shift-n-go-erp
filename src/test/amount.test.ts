import { describe, expect, it } from "vitest";
import { positiveRupees, rupeeDiff } from "@/lib/amount";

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
