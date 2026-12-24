import { describe, it, expect } from "vitest";
import { balanceSale } from "@/lib/ps-sale";
import { toPaise } from "@/lib/paise";
import { toRupeeString } from "@/lib/format";

// Format pinned: the held side is returned exactly as typed; the computed side and all
// `values` are two-decimal input text ("920000.00"), as `rupeesToText` in paise.ts gives.

const ABOVE_SOLD = "The owner's money cannot be more than the sold price.";
const SHARE_ABOVE_SOLD = "Our share cannot be more than the sold price.";
const ZERO_OWNER = "The owner's money must be above zero.";

const paise = (text: string) => toPaise(toRupeeString(text)!);

/** A submittable sale: exact amounts, and the two parts add up to the sold price. */
function expectSale(
  result: ReturnType<typeof balanceSale>,
  final_price: string,
  owner_paid: string,
  our_share: string,
) {
  expect(result.error).toBeUndefined();
  expect(result.values).toEqual({ final_price, owner_paid, our_share });
  expect(paise(result.values!.owner_paid) + paise(result.values!.our_share)).toBe(
    paise(result.values!.final_price),
  );
}

describe("balanceSale worked examples", () => {
  it.each([
    ["PS1", "1000000", "950000", "50000", "1000000.00", "950000.00", "50000.00"],
    ["PS2", "940000", "920000", "20000", "940000.00", "920000.00", "20000.00"],
    ["PS4 zero share", "950000", "950000", "0", "950000.00", "950000.00", "0.00"],
    ["PS10", "9,40,000", "9,20,000", "20,000", "940000.00", "920000.00", "20000.00"],
  ])("%s: works from either side", (_, sold, owner, share, final, paid, ours) => {
    const fromOwner = balanceSale(sold, "owner", owner);
    expect(fromOwner.owner).toBe(owner);
    expect(fromOwner.share).toBe(ours);
    expectSale(fromOwner, final, paid, ours);

    const fromShare = balanceSale(sold, "share", share);
    expect(fromShare.share).toBe(share);
    expect(fromShare.owner).toBe(paid);
    expectSale(fromShare, final, paid, ours);
  });

  it("PS3: takes the other side from the sold price, so a mismatch cannot be typed", () => {
    const result = balanceSale("940000", "owner", "920000");
    expect(result.share).toBe("20000.00");
    expectSale(result, "940000.00", "920000.00", "20000.00");
  });

  it("PS3: works to the paisa", () => {
    const fromShare = balanceSale("9,40,000.50", "share", "20,000.25");
    expect(fromShare.owner).toBe("920000.25");
    expectSale(fromShare, "940000.50", "920000.25", "20000.25");

    const fromOwner = balanceSale("9,40,000.50", "owner", "9,20,000.25");
    expect(fromOwner.share).toBe("20000.25");
    expectSale(fromOwner, "940000.50", "920000.25", "20000.25");
  });

  it("PS5: owner's money above the sold price is blocked", () => {
    expect(balanceSale("940000", "owner", "950000")).toEqual({
      owner: "950000",
      share: "",
      error: ABOVE_SOLD,
      values: null,
    });
  });

  it("PS5: a negative share is not an amount", () => {
    const result = balanceSale("940000", "share", "-10,000");
    expect(result).toMatchObject({ owner: "", share: "-10,000", values: null });
  });

  it("PS5: owner's money typed as 0 is blocked", () => {
    const result = balanceSale("940000", "owner", "0");
    expect(result).toMatchObject({ owner: "0", error: ZERO_OWNER, values: null });
  });

  it("PS5: a share of the whole sold price leaves the owner 0 and is blocked", () => {
    expect(balanceSale("9,40,000", "share", "940000")).toEqual({
      owner: "0.00",
      share: "940000",
      error: ZERO_OWNER,
      values: null,
    });
  });

  it("PS6: changing the sold price keeps the held side and moves the other", () => {
    let result = balanceSale("940000", "share", "20000");
    expect(result).toMatchObject({ owner: "920000.00", share: "20000" });
    expectSale(result, "940000.00", "920000.00", "20000.00");

    result = balanceSale("960000", "share", "20000");
    expect(result).toMatchObject({ owner: "940000.00", share: "20000" });
    expectSale(result, "960000.00", "940000.00", "20000.00");

    result = balanceSale("960000", "owner", "945000");
    expect(result).toMatchObject({ owner: "945000", share: "15000.00" });
    expectSale(result, "960000.00", "945000.00", "15000.00");

    result = balanceSale("950000", "owner", "945000");
    expect(result).toMatchObject({ owner: "945000", share: "5000.00" });
    expectSale(result, "950000.00", "945000.00", "5000.00");

    expect(balanceSale("940000", "owner", "945000")).toEqual({
      owner: "945000",
      share: "",
      error: ABOVE_SOLD,
      values: null,
    });
  });
});

describe("balanceSale incomplete or invalid input", () => {
  it("gives nothing and no error before anything is typed", () => {
    const result = balanceSale("940000", null, "");
    expect(result).toMatchObject({ owner: "", share: "", values: null });
    expect(result.error).toBeUndefined();
  });

  it.each(["owner", "share"] as const)("clearing the held %s side empties both", (held) => {
    const result = balanceSale("940000", held, "");
    expect(result).toMatchObject({ owner: "", share: "", values: null });
    expect(result.error).toBeUndefined();
  });

  it("share above the sold price leaves the owner empty with an error", () => {
    expect(balanceSale("940000", "share", "950000")).toEqual({
      owner: "",
      share: "950000",
      error: SHARE_ABOVE_SOLD,
      values: null,
    });
  });

  it.each(["", "  ", "abc", "4,00", "0"])("cannot submit with sold price %j", (sold) => {
    expect(balanceSale(sold, "owner", "920000")).toMatchObject({ owner: "920000", values: null });
    expect(balanceSale(sold, "share", "20000")).toMatchObject({ share: "20000", values: null });
  });

  it.each(["", "abc"])("leaves the other side empty when the sold price is %j", (sold) => {
    expect(balanceSale(sold, "owner", "920000").share).toBe("");
    expect(balanceSale(sold, "share", "20000").owner).toBe("");
  });

  it.each(["abc", "4,00", "20000.005"])("keeps invalid text %j and fills nothing", (typed) => {
    expect(balanceSale("940000", "owner", typed)).toMatchObject({
      owner: typed,
      share: "",
      values: null,
    });
    expect(balanceSale("940000", "share", typed)).toMatchObject({
      owner: "",
      share: typed,
      values: null,
    });
  });
});
