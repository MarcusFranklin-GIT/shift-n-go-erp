import { describe, it, expect } from "vitest";
import { buildSaleShares, fillInvestors } from "@/lib/sale-shares";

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

const arun = { party_id: "arun", party_kind: "investor" };

/** Displayed order: investors first, company last (W18). */
const w4 = [meena, ravi, company];
const three = [arun, meena, ravi, company];

type Parties = Parameters<typeof fillInvestors>[0];

/** Shares in whole paise, read from text so no float sum is involved. */
const paiseOf = (amount: number) => Math.round(amount * 100);

/**
 * Fills from the typed company share, checks the investor texts, then feeds them to
 * buildSaleShares: every payout to the paisa, none negative, sum = |result|.
 */
function expectFill(
  parties: Parties,
  typed: Record<string, string>,
  result: number,
  companyTyped: string,
  investors: Record<string, string>,
  companyShare: number,
) {
  const filled = fillInvestors(parties, typed, result, companyTyped);
  expect(filled.error).toBeNull();
  expect(filled.typed).toEqual(investors);

  const out = buildSaleShares(parties, filled.typed, result);
  expect(out.error).toBeNull();
  expect(out.autoAmount).toBe(companyShare);
  expectShares(out, [
    ...parties
      .filter((p) => p.party_kind !== "company")
      .map((p): [string, number] => [p.party_id, Number(investors[p.party_id])]),
    ["company", companyShare],
  ]);
  expectSum(out, result);
}

describe("fillInvestors: W18 worked examples", () => {
  it("W18a: nothing typed, company 45,000 -> equal shares", () => {
    expectFill(w4, {}, 90000, "45,000", { meena: "22500.00", ravi: "22500.00" }, 45000);
  });

  it("W18b: typed 2:1 scales to what the company leaves", () => {
    const typed = { ravi: "30,000", meena: "15,000" };
    expectFill(w4, typed, 90000, "60,000", { meena: "10000.00", ravi: "20000.00" }, 60000);
  });

  it("W18c: typed stays, blank takes the rest", () => {
    expectFill(w4, { ravi: "30,000" }, 90000, "50,000", { meena: "10000.00", ravi: "30000.00" }, 50000);
  });

  it("W18c: typed exceeds the rest, so it scales and blank gets 0", () => {
    expectFill(w4, { ravi: "30,000" }, 90000, "70,000", { meena: "0.00", ravi: "20000.00" }, 70000);
  });

  it("W18d: all typed 0 -> equal shares", () => {
    expectFill(w4, { ravi: "0", meena: "0" }, 90000, "45,000", { meena: "22500.00", ravi: "22500.00" }, 45000);
  });

  it("W18e: leftover paisa to the first displayed", () => {
    expectFill(w4, {}, 90000, "44,999.99", { meena: "22500.01", ravi: "22500.00" }, 44999.99);
  });

  it("W18f: price falls to profit 80,000, company stays 45,000", () => {
    expectFill(w4, {}, 80000, "45,000", { meena: "17500.00", ravi: "17500.00" }, 45000);
  });

  it("W18g: company above the total is an error and nothing is recalculated", () => {
    const typed = { ravi: "30,000" };
    const filled = fillInvestors(w4, typed, 90000, "1,00,000");
    expect(filled.error).toBe("Company share cannot be more than the total ₹90,000.00");
    expect(filled.typed).toEqual({ ravi: "30,000" });
  });

  it("W18g: one paisa above the total is an error", () => {
    const filled = fillInvestors(w4, {}, 90000, "90,000.01");
    expect(filled.error).not.toBeNull();
    expect(filled.typed).toEqual({});
  });

  it("W18h: after (a), Ravi typed 30,000 -> Meena stays, company 37,500", () => {
    const shown = fillInvestors(w4, {}, 90000, "45,000").typed;
    const out = buildSaleShares(w4, { ...shown, ravi: "30,000" }, 90000);
    expect(out.error).toBeNull();
    expect(out.autoAmount).toBe(37500);
    expectShares(out, [["meena", 22500], ["ravi", 30000], ["company", 37500]]);
    expectSum(out, 90000);
  });

  it.each([
    ["50,000", "100000.00", 50000],
    ["30,000", "120000.00", 30000], // SQL blocks this one (W6); here only the amounts
  ])("W18i: loss 1,50,000, company %s", (companyTyped, meenaShare, companyShare) => {
    expectFill([meena, company], {}, -150000, companyTyped, { meena: meenaShare }, companyShare);
  });

  it("W18j: three investors, typed stays, blanks split the rest", () => {
    const investors = { arun: "10000.00", meena: "10000.00", ravi: "30000.00" };
    expectFill(three, { ravi: "30,000" }, 90000, "40,000", investors, 40000);
  });
});

describe("fillInvestors: edge cases", () => {
  it("splits 100.00 over three blank investors with the leftover paisa first", () => {
    const investors = { arun: "33.34", meena: "33.33", ravi: "33.33" };
    expectFill(three, {}, 100, "0", investors, 0);
  });

  it("gives no leftover paisa to an investor typed 0 while others scale", () => {
    const investors = { arun: "0.00", meena: "33.34", ravi: "66.66" };
    expectFill(three, { arun: "0", meena: "1", ravi: "2" }, 100, "0", investors, 0);
  });

  it.each([
    ["profit", 80000],
    ["loss", -80000],
  ])("one investor on a %s gets total - company", (_, result) => {
    expectFill([ravi, company], { ravi: "1" }, result, "35,000", { ravi: "45000.00" }, 35000);
  });

  it("company = total leaves the investors 0", () => {
    const typed = { ravi: "30,000" };
    expectFill(w4, typed, 90000, "90,000", { meena: "0.00", ravi: "0.00" }, 90000);
  });

  it("blank company counts as 0 and the investors take all", () => {
    expectFill(w4, {}, 90000, "", { meena: "45000.00", ravi: "45000.00" }, 0);
  });

  it.each(["12abc", "-5", "1.005"])("invalid company text %s is an error", (companyTyped) => {
    const filled = fillInvestors(w4, { ravi: "30,000" }, 90000, companyTyped);
    expect(filled.error).not.toBeNull();
    expect(filled.typed).toEqual({ ravi: "30,000" });
  });

  it("invalid investor text counts as blank", () => {
    expectFill(w4, { ravi: "12abc" }, 90000, "50,000", { meena: "20000.00", ravi: "20000.00" }, 50000);
  });

  it("result 0: company 0 is fine", () => {
    expectFill(w4, {}, 0, "0", { meena: "0.00", ravi: "0.00" }, 0);
  });

  it("result 0: company 1 is an error", () => {
    expect(fillInvestors(w4, {}, 0, "1").error).not.toBeNull();
  });

  it.each<[string, Record<string, string>, Record<string, string>]>([
    [
      "equal",
      { arun: "33,33,33,333.33", meena: "33,33,33,333.33", ravi: "33,33,33,333.33" },
      { arun: "333333333.33", meena: "333333333.33", ravi: "333333333.32" },
    ],
    [
      "unequal",
      { arun: "50,00,00,000", meena: "30,00,00,000", ravi: "20,00,00,000" },
      { arun: "500000000.00", meena: "299999999.99", ravi: "199999999.99" },
    ],
  ])("very large amounts scale to the paisa (%s)", (_, typed, investors) => {
    expectFill(three, typed, 999999999.99, "0.01", investors, 0.01);
  });
});

describe("fillInvestors: always sums exactly, never negative", () => {
  const maps: [string, Record<string, string>][] = [
    ["nothing typed", {}],
    ["one typed", { ravi: "0.01" }],
    ["two typed", { arun: "7.77", ravi: "13,333.33" }],
    ["all typed, awkward ratio", { arun: "1", meena: "3", ravi: "7" }],
    ["all zero", { arun: "0", meena: "0", ravi: "0" }],
    ["huge typed", { arun: "99,99,99,999.99", meena: "0.01", ravi: "12,34,567.89" }],
  ];
  // [result, company typed], company never above |result|
  const sales: [number, string][] = [
    [0.01, "0"],
    [0.02, "0.01"],
    [100, "0.01"],
    [-0.05, "0"],
    [90000, "44,999.99"],
    [-33333.33, "11,111.12"],
    [-150000, "149999.99"],
    [1234567.89, "0.07"],
    [999999999.99, "33,33,33,333.34"],
    [-999999999999.99, "1"],
  ];

  it.each(maps)("%s", (_, typed) => {
    for (const [result, companyTyped] of sales) {
      const label = `result ${result}, company ${companyTyped}`;
      const filled = fillInvestors(three, typed, result, companyTyped);
      expect(filled.error, label).toBeNull();

      const out = buildSaleShares(three, filled.typed, result);
      expect(out.error, label).toBeNull();
      expect(out.shares.filter((s) => s.amount < 0), label).toEqual([]);
      expect(out.shares.reduce((sum, s) => sum + paiseOf(s.amount), 0), label).toBe(
        paiseOf(Math.abs(result)),
      );
      expect(paiseOf(out.autoAmount!), label).toBe(paiseOf(Number(companyTyped.replace(/,/g, ""))));
    }
  });
});

describe("fillInvestors: scaling does not compound", () => {
  it("depends only on the typed map, which is not mutated", () => {
    const typed = Object.freeze({ ravi: "30,000", meena: "15,000" });
    const fill = (companyTyped: string) => fillInvestors(w4, typed, 90000, companyTyped).typed;

    expect(fill("6")).toEqual({ meena: "29998.00", ravi: "59996.00" });
    expect(fill("60")).toEqual({ meena: "29980.00", ravi: "59960.00" });
    expect(fill("600")).toEqual({ meena: "29800.00", ravi: "59600.00" });
    expect(fill("6")).toEqual({ meena: "29998.00", ravi: "59996.00" });
    expect(typed).toEqual({ ravi: "30,000", meena: "15,000" });
  });
});
