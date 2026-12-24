import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { AMOUNT_ERROR } from "@/lib/paise";

import { addOwner, browser, signIn, useAppUser } from "../test/auth";
import { testDb } from "../test/db";
import { recordPsSale, savePsCar } from "./actions";

vi.mock("next/headers", async () => {
  const { browser } = await import("../test/auth");
  return { headers: async () => new Headers(browser.cookie ? { cookie: browser.cookie } : {}) };
});

const { db, client: admin } = testDb();

beforeAll(async () => {
  await useAppUser(admin, db);
});

beforeEach(async () => {
  browser.cookie = "";
  await addOwner(admin, db);
  await signIn();
});

const cars = () => db.collection("ps_cars").find().toArray();
const entries = () => db.collection("capital_entries").find().toArray();

async function addCar(): Promise<string> {
  expect((await savePsCar({ owner_name: "Suresh" })).error).toBeNull();
  return String((await cars())[0]._id);
}

describe("park-sell actions", () => {
  it("recordPsSale keeps the owner's money and our share apart", async () => {
    const id = await addCar();

    const result = await recordPsSale({
      id,
      final_price: "9,40,000",
      owner_paid: "9,20,000",
      our_share: "20,000",
    });
    expect(result.error).toBeNull();

    const [car] = await cars();
    const logged = await entries();
    expect(car).toMatchObject({
      status: "Sold",
      final_price: 940000 * 100,
      owner_paid: 920000 * 100,
    });
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ source_id: id, amount: 20000 * 100 });
    expect(car.owner_paid + logged[0].amount, "payouts sum to the sale price").toBe(
      car.final_price
    );
  });

  it("savePsCar stores blank prices as null", async () => {
    const result = await savePsCar({
      owner_name: "Suresh",
      owner_price: "",
      expected_price: "  ",
    });
    expect(result.error).toBeNull();
    expect(await cars()).toMatchObject([{ owner_price: null, expected_price: null }]);
  });

  it.each(["owner_price", "expected_price"] as const)("savePsCar rejects 0 %s", async (field) => {
    const result = await savePsCar({ owner_name: "Suresh", [field]: "0" });
    expect(result.error).toEqual({ message: AMOUNT_ERROR });
    expect(await cars()).toEqual([]);
  });

  it("refuses a signed-out caller", async () => {
    const id = await addCar();
    const before = await cars();
    browser.cookie = "";
    const refused = { data: null, error: { message: "not allowed" } };

    expect(await savePsCar({ owner_name: "Anil" })).toEqual(refused);
    expect(
      await recordPsSale({
        id,
        final_price: "9,40,000",
        owner_paid: "9,20,000",
        our_share: "20,000",
      })
    ).toEqual(refused);

    expect(await cars()).toEqual(before);
    expect(await entries()).toEqual([]);
  });
});
