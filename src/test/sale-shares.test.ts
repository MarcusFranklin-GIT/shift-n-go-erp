import { describe, it, expect } from "vitest";
import { buildSaleShares } from "@/lib/sale-shares";

// Parties with money in the car. Company is listed first, as car_capital_summary returns it.
const company = { party_id: "company", party_kind: "company" };
const ravi = { party_id: "ravi", party_kind: "investor" };
const meena = { party_id: "meena", party_kind: "investor" };

type Result = ReturnType<typeof buildSaleShares>;

/** Every share to the paisa, investors first, company last. */
function expectShares(out: Result, expected: [string, number][]) {
  expect(out.shares).toEqual(expected.map(([party_id, amount]) => ({ party_id, amount })));
}

/** Shares add up to |result|, summed in paise. */
function expectSum(out: Result, result: number) {
  const paise = out.shares.reduce((sum, s) => sum + Math.round(s.amount * 100), 0);
  expect(paise).toBe(Math.round(Math.abs(result) * 100));
}

describe("buildSaleShares with company money in the car", () => {
  it.each([
    ["W2", 80000, "40,000", 40000, 40000],
    ["W3", 80000, "0", 0, 80000],
    ["W5 loss", -30000, "15,000", 15000, 15000],
    ["paisa", 80000.1, "40,000.05", 40000.05, 40000.05],
  ])("%s: fills the company share", (_, result, typed, raviShare, companyShare) => {
    const out = buildSaleShares([company, ravi], { ravi: typed }, result);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBe(companyShare);
    expectShares(out, [["ravi", raviShare], ["company", companyShare]]);
    expectSum(out, result);
  });

  it("W4: two investors typed, company gets the rest", () => {
    const out = buildSaleShares([company, meena, ravi], { ravi: "30,000", meena: "15,000" }, 90000);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBe(45000);
    expectShares(out, [["meena", 15000], ["ravi", 30000], ["company", 45000]]);
    expectSum(out, 90000);
  });

  it("W4: typed more than the profit shows company -10,000", () => {
    const out = buildSaleShares([company, meena, ravi], { ravi: "60,000", meena: "40,000" }, 90000);
    expect(out.autoAmount).toBe(-10000);
    expect(out.error).toMatch(/company.*-₹?10,000/i);
  });

  it("W6: Meena 1,00,000 of a 1,50,000 loss, company 50,000", () => {
    const out = buildSaleShares([company, meena], { meena: "1,00,000" }, -150000);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBe(50000);
    expectShares(out, [["meena", 100000], ["company", 50000]]);
    expectSum(out, -150000);
  });

  it("ignores anything typed for the company", () => {
    const out = buildSaleShares([company, ravi], { ravi: "40,000", company: "1" }, 80000);
    expect(out.autoAmount).toBe(40000);
    expectShares(out, [["ravi", 40000], ["company", 40000]]);
  });

  it("company-only car: whole result to the company", () => {
    const out = buildSaleShares([company], {}, 80000);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBe(80000);
    expectShares(out, [["company", 80000]]);
  });

  it("rejects invalid typed text", () => {
    const out = buildSaleShares([company, ravi], { ravi: "12abc" }, 80000);
    expect(out.error).not.toBeNull();
  });
});

describe("buildSaleShares with no company money", () => {
  it("C10: a single investor is not filled in", () => {
    const out = buildSaleShares([ravi], {}, 60000);
    expect(out.autoAmount).toBeNull();
    expect(out.error).not.toBeNull();
  });

  it("C10: a single investor typing the whole profit can confirm", () => {
    const out = buildSaleShares([ravi], { ravi: "60,000" }, 60000);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBeNull();
    expectShares(out, [["ravi", 60000]]);
    expectSum(out, 60000);
  });

  it("does not fill in the last of two investors", () => {
    const out = buildSaleShares([meena, ravi], { meena: "20,000" }, 60000);
    expect(out.autoAmount).toBeNull();
    expect(out.error).not.toBeNull();
  });

  it.each([
    ["one paisa short", "39,999.99"],
    ["one paisa over", "40,000.01"],
  ])("blocks when typed shares are %s", (_, raviTyped) => {
    const out = buildSaleShares([meena, ravi], { meena: "20,000", ravi: raviTyped }, 60000);
    expect(out.error).not.toBeNull();
  });

  it("accepts an exact paisa sum on a loss (0.10 + 0.20 = 0.30)", () => {
    const out = buildSaleShares([meena, ravi], { meena: "0.10", ravi: "0.20" }, -0.3);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBeNull();
    expectShares(out, [["meena", 0.1], ["ravi", 0.2]]);
    expectSum(out, -0.3);
  });
});

describe("buildSaleShares with no profit or loss", () => {
  it("needs nothing typed and has no non-zero share", () => {
    const out = buildSaleShares([company, ravi], {}, 0);
    expect(out.error).toBeNull();
    expect(out.shares.filter((s) => s.amount !== 0)).toEqual([]);
  });
});
