import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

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

const swift = { make: "Maruti", model: "Swift", year: 2018 };

async function addCar(): Promise<string> {
  expect((await savePsCar({ owner_name: "Suresh", ...swift })).error).toBeNull();
  return String((await cars())[0]._id);
}

describe("park-sell actions", () => {
  it("savePsCar stores the four car details", async () => {
    const result = await savePsCar({
      owner_name: "Suresh",
      make: "Hyundai",
      model: "Creta",
      year: 2019,
      reg_no: "ka-01 ab 1234",
    });
    expect(result.error).toBeNull();
    expect((await cars())[0]).toMatchObject({
      make: "Hyundai",
      model: "Creta",
      year: 2019,
      reg_no: "KA01AB1234",
    });
  });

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

  it("refuses a signed-out caller", async () => {
    const id = await addCar();
    const before = await cars();
    browser.cookie = "";
    const refused = { data: null, error: { message: "not allowed" } };

    expect(await savePsCar({ owner_name: "Anil", ...swift })).toEqual(refused);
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
