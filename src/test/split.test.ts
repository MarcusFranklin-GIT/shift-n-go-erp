import { describe, it, expect } from "vitest";
import { splitError, splitValues } from "@/lib/split";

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
