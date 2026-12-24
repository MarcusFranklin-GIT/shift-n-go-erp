import { describe, expect, it } from "vitest";
import { cleanRegNo, regNoError } from "@/lib/reg-no";

const MESSAGE = "Enter it like KA01AB1234 (use 0007 for 7)";

describe("cleanRegNo", () => {
  it.each(["ka-01 ab 1234", "KA.01/AB_1234", " ka01ab1234 "])(
    "turns %j into KA01AB1234",
    (input) => {
      expect(cleanRegNo(input)).toBe("KA01AB1234");
    },
  );

  it("leaves nothing of symbols only", () => {
    expect(cleanRegNo("---")).toBe("");
    expect(cleanRegNo("")).toBe("");
  });

  it("drops non-English letters and digits", () => {
    expect(cleanRegNo("KAé01ಕABß1234१")).toBe("KA01AB1234");
  });
});

describe("regNoError", () => {
  it.each([
    "KA01AB1234",
    "MH12A1234",
    "KA011234",
    "DL01CAB1234",
    "DL1CAB1234",
    "22BH1234AA",
    "22BH1234A",
    "",
  ])("accepts %j", (value) => {
    expect(regNoError(value)).toBeUndefined();
  });

  it.each([
    "KA",
    "KA01",
    "KA01AB",
    "KA01AB123",
    "KA01AB12345",
    "K101AB1234",
    "KA1AB1234",
    "DL11234",
    "MEX1234",
    "KA01ABCD1234",
    "22BH123AA",
  ])("rejects %j", (value) => {
    expect(regNoError(value)).toBe(MESSAGE);
  });

  it.each(["ka01ab1234", "KA-01-AB-1234"])("rejects uncleaned %j", (value) => {
    expect(regNoError(value)).toBe(MESSAGE);
  });
});
