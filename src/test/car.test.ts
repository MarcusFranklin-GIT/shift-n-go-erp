import { describe, expect, it } from "vitest";

import { yearError } from "@/lib/car";

describe("yearError", () => {
  it.each(["", "1999", "2019"])("allows %j", (value) => {
    expect(yearError(value)).toBeUndefined();
  });

  it.each(["19", "20199", "1899", "abcd"])("refuses %j", (value) => {
    expect(yearError(value)).toBe("Enter a 4-digit year");
  });
});
