import { describe, it, expect } from "vitest";
import { editSplit, followTotal, splitError, splitValues } from "@/lib/split";

describe("splitValues", () => {
  it("sends nothing when blank, and fills a blank side with 0", () => {
    expect(splitValues({ cash: "", bank: " " })).toEqual({ cash: null, bank: null });
    expect(splitValues({ cash: "", bank: "1,00,000" })).toEqual({ cash: "0", bank: "100000" });
  });

  it("never sends a truncated amount", () => {
    expect(splitValues({ cash: "12abc", bank: "88" })).toEqual({ cash: "0", bank: "0" });
  });
});

describe("splitError", () => {
  it("requires typed parts to add up, to the paisa", () => {
    expect(splitError({ cash: "", bank: "" }, "500")).toBeUndefined();
    expect(splitError({ cash: "0.10", bank: "0.20" }, "0.30")).toBeUndefined();
    expect(splitError({ cash: "100", bank: "" }, "500")).toBeDefined();
    expect(splitError({ cash: "4,00", bank: "0" }, "400")).toBeDefined();
  });
});

describe("splitError with what is available", () => {
  const available = { cash: 145000, bank: 150000 };

  it("names the account that is short", () => {
    expect(splitError({ cash: "1,60,000", bank: "0" }, "160000", available)).toBe(
      "Only ₹1,45,000.00 in cash"
    );
    expect(splitError({ cash: "0", bank: "160000" }, "160000", available)).toBe(
      "Only ₹1,50,000.00 in bank"
    );
  });

  it("counts an empty split as all cash", () => {
    expect(splitError({ cash: "", bank: "" }, "160000", available)).toBe(
      "Only ₹1,45,000.00 in cash"
    );
    expect(splitError({ cash: "", bank: "" }, "145000", available)).toBeUndefined();
  });

  it("ignores an account that takes nothing, even below 0", () => {
    const short = { cash: -50000, bank: 100000 };
    expect(splitError({ cash: "0", bank: "100000" }, "100000", short)).toBeUndefined();
  });

  it("still asks for parts that add up", () => {
    expect(splitError({ cash: "100", bank: "" }, "500", available)).toBe(
      "Cash and bank must add up to ₹500.00"
    );
  });
});

describe("editSplit", () => {
  it("turns an emptied split into all cash, and keeps a typed one", () => {
    expect(editSplit({ cash: "", bank: " " }, "6000")).toEqual({ cash: "6000", bank: "0" });
    expect(editSplit({ cash: "1000", bank: "5000" }, "6000")).toEqual({
      cash: "1000",
      bank: "5000",
    });
  });
});

describe("followTotal", () => {
  it("keeps an all-cash or all-bank split on the new total", () => {
    expect(followTotal({ cash: "0", bank: "500000.00" }, "5,00,000", "300000.00")).toEqual({
      cash: "0",
      bank: "300000.00",
    });
    expect(followTotal({ cash: "5,00,000", bank: "" }, "500000", "2,00,000")).toEqual({
      cash: "2,00,000",
      bank: "",
    });
  });

  it("leaves an empty, mixed or part-typed split alone", () => {
    for (const split of [
      { cash: "", bank: "" },
      { cash: "1,00,000", bank: "4,00,000" },
      { cash: "5", bank: "" },
      { cash: "abc", bank: "5,00,000" },
    ]) {
      expect(followTotal(split, "5,00,000", "3,00,000")).toEqual(split);
    }
  });
});
