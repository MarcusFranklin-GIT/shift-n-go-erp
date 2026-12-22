import { beforeAll, describe, expect, inject, it, vi } from "vitest";

import { testDb } from "../test/db";
import {
  recordCapitalDeposit,
  recordCapitalTransfer,
  recordCapitalWithdrawal,
  reverseCapitalEntry,
} from "./actions";
import { accounts } from "./service";

vi.mock("../auth/owner", () => ({ requireOwner: async () => ({ userId: "owner-user" }) }));

const { db } = testDb();

beforeAll(() => {
  vi.stubEnv("MONGODB_URI", inject("mongoUri"));
  vi.stubEnv("MONGODB_DB", db.databaseName);
});

describe("capital actions", () => {
  it("take typed rupee text and keep the service wording", async () => {
    const date = "2026-12-22";
    const deposit = { amount: "10,00,000", date, source: "owner_funds" as const };
    const made = await recordCapitalDeposit({ ...deposit, cash: "4,00,000", bank: "6,00,000" });
    expect(made.error).toBeNull();

    expect(
      (await recordCapitalDeposit({ ...deposit, amount: "100000", cash: "50000", bank: "40000" }))
        .error?.message
    ).toBe("Cash ₹50,000 + bank ₹40,000 must equal ₹1,00,000.");
    expect(
      (await recordCapitalDeposit({ ...deposit, cash: "-10000", bank: "1010000" })).error?.message
    ).toBe("Cash and bank cannot be negative.");
    expect(
      (
        await recordCapitalWithdrawal({
          amount: "1100000",
          date,
          reason: "salary",
          paid_to: "Arun",
          cash: null,
          bank: null,
        })
      ).error?.message
    ).toBe("Not enough company capital: available ₹10,00,000, this needs ₹11,00,000.");
    expect((await recordCapitalTransfer({ amount: "1", date: "", from: "cash" })).error).toEqual({
      message: "date is required",
    });

    expect((await reverseCapitalEntry({ entry_id: made.data! })).error).toBeNull();
    expect(await accounts({ db })).toEqual({ cash: 0, bank: 0, total: 0 });
  });
});
