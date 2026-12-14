import { describe, it, expect } from "vitest";
import { amountError, fromPaise, toPaise, typedPaise } from "@/lib/paise";
import { saleParties, saleShares } from "@/lib/sale";
import { ledgerLabel, ledgerNote } from "@/lib/ledger";
import { safeNextPath } from "@/lib/safe-path";

describe("paise", () => {
  it("adds without float drift", () => {
    expect(fromPaise(typedPaise("0.10") + typedPaise("0.20"))).toBe("0.30");
    expect(toPaise("4200.55")).toBe(420055);
    expect(fromPaise(-5)).toBe("-0.05");
  });

  it("explains bad amounts", () => {
    expect(amountError("4,00,000")).toBeUndefined();
    expect(amountError("", false)).toBeUndefined();
    expect(amountError("")).toBeDefined();
    expect(amountError("12abc")).toBeDefined();
    expect(amountError("0")).toBeDefined();
  });
});

describe("sale shares", () => {
  const rows = [
    { party_id: "co", party_kind: "company", total_capital: 215000 },
    { party_id: "ravi", party_kind: "investor", total_capital: 205000 },
    { party_id: "none", party_kind: "investor", total_capital: 0 },
  ];

  it("puts the company last and drops parties with no money in the car", () => {
    expect(saleParties(rows).map((p) => p.party_id)).toEqual(["ravi", "co"]);
  });

  it("fills the company with the rest (W2)", () => {
    expect(saleShares(saleParties(rows), { ravi: "40,000" }, 80000).shares).toEqual([
      { party_id: "ravi", amount: "40000" },
      { party_id: "co", amount: "40000.00" },
    ]);
  });

  it("uses the size of a loss and never goes below zero", () => {
    expect(saleShares(saleParties(rows), { ravi: "40,000" }, -30000).shares[1].amount).toBe("0.00");
  });

  it("gives a single party everything and flags bad text", () => {
    expect(saleShares([{ party_id: "co" }], {}, 500).shares[0].amount).toBe("500.00");
    expect(saleShares(saleParties(rows), { ravi: "4,00" }, 80000).invalid).toEqual(["ravi"]);
  });
});

describe("ledger text", () => {
  it("names reversals", () => {
    expect(ledgerLabel("profit_share", -40000)).toBe("Adjustment (profit share reversed)");
    expect(ledgerLabel("loss_share", -10)).toBe("Loss share");
  });

  it("hides ids and default refs", () => {
    expect(ledgerNote("3f2b8c1a-1111-2222-3333-444455556666")).toBeNull();
    expect(ledgerNote("deposit")).toBeNull();
    expect(ledgerNote("initial_deposit")).toBe("Initial investment");
    expect(ledgerNote("KA-01")).toBe("KA-01");
  });
});

describe("safeNextPath", () => {
  it("keeps local paths", () => {
    expect(safeNextPath("/cars?x=1")).toBe("/cars?x=1");
  });

  it("rejects anything that could leave the site", () => {
    for (const bad of [null, "", "https://evil.test", "//evil.test", "/\\evil.test", "@evil.test", "/..//evil.test"]) {
      expect(safeNextPath(bad), String(bad)).toBe("/");
    }
  });
});
