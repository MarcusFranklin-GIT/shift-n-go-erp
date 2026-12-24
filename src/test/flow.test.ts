import { describe, it, expect } from "vitest";
import { amountError, fromPaise, toPaise, typedPaise } from "@/lib/paise";
import { saleParties } from "@/lib/sale";
import { ledgerLabel, ledgerNote } from "@/lib/ledger";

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

describe("sale parties", () => {
  const rows = [
    { party_id: "co", party_kind: "company", total_capital: 215000 },
    { party_id: "ravi", party_kind: "investor", total_capital: 205000 },
    { party_id: "none", party_kind: "investor", total_capital: 0 },
  ];

  it("puts the company last and drops parties with no money in the car", () => {
    expect(saleParties(rows).map((p) => p.party_id)).toEqual(["ravi", "co"]);
  });
});

describe("ledger text", () => {
  it("names reversals", () => {
    expect(ledgerLabel("profit_share", -40000)).toBe("Adjustment (profit share reversed)");
    expect(ledgerLabel("loss_share", -10)).toBe("Loss share");
  });

  it("names a returned holding charge and its reversal", () => {
    expect(ledgerLabel("holding_charge_return", 5000)).toBe("Holding charge returned");
    expect(ledgerLabel("holding_charge_return", -5000)).toBe("Holding charge return reversed");
  });

  it("names the direction of a transfer by the cash moved", () => {
    expect(ledgerLabel("transfer", 0, -100000)).toBe("Transfer: cash to bank");
    expect(ledgerLabel("transfer", 0, 100000)).toBe("Transfer: bank to cash");
    expect(ledgerNote("transfer")).toBeNull();
  });

  it("hides ids and default refs", () => {
    expect(ledgerNote("3f2b8c1a-1111-2222-3333-444455556666")).toBeNull();
    expect(ledgerNote("deposit")).toBeNull();
    expect(ledgerNote("initial_deposit")).toBe("Initial investment");
    expect(ledgerNote("KA-01")).toBe("KA-01");
  });
});
