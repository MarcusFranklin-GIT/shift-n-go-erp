"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import * as holding from "../holding-charges/service";
import { parseRupees } from "../money";
import * as cars from "./service";

/** Typed rupee text in; the service takes paise and keeps the business checks and wording. */
const amount = z.string(AMOUNT_ERROR);
const date = z.iso.date("date is required");
/** Blank text is stored as nothing. */
const text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() || null);
const category = z.string("category is required").trim();
const car = z.string("car not found");
const party = z.string("party not found");
/** Company money only; absent = the service decides. */
const split = { cash: z.string().nullish(), bank: z.string().nullish() };

/** A negative part reaches the service, which has its own message for it. */
const part = (value: string | null | undefined) =>
  value == null ? null : parseRupees(value, { allowNegative: true });

const money = (input: { amount: string; cash?: string | null; bank?: string | null }) => ({
  amount: parseRupees(input.amount),
  cash: part(input.cash),
  bank: part(input.bank),
});

/** Returns the new car's id. A bad holding charge saves no car. */
export const createCar = ownerAction(
  z.object({
    car: z.object({
      reg_no: text,
      make: text,
      model: text,
      year: z.number().int("Enter a 4-digit year").nullish(),
      purchase_price: amount,
      expected_price: text,
      purchased_on: date,
    }),
    funding: z.array(z.object({ party_id: party, amount, ...split })),
    /** A refundable charge inside the price. */
    holding_charge: z.object({ amount, from: z.string().nullish() }).nullish(),
  }),
  (input, { write }) =>
    write(async (tx) => {
      const id = await cars.create(
        tx,
        {
          ...input.car,
          purchase_price: parseRupees(input.car.purchase_price),
          expected_price:
            input.car.expected_price === null ? null : parseRupees(input.car.expected_price),
        },
        input.funding.map((row) => ({ ...row, ...money(row) }))
      );
      if (input.holding_charge) {
        const { amount, from } = input.holding_charge;
        await holding.set(tx, { car_id: id, amount: parseRupees(amount), from });
      }
      return id;
    })
);

export const addCarContribution = ownerAction(
  z.object({ car_id: car, party_id: party, amount, date, ...split }),
  (input, { write }) =>
    write((tx) => cars.addContribution(tx, { ...input, ...money(input) }))
);

export const updateCarContribution = ownerAction(
  z.object({ id: z.string("contribution not found"), amount, ...split }),
  (input, { write }) =>
    write((tx) => cars.updateContribution(tx, { ...input, ...money(input) }))
);

export const removeCarContribution = ownerAction(
  z.object({ id: z.string("contribution not found") }),
  (input, { write }) => write((tx) => cars.removeContribution(tx, input.id))
);

export const addCarExpense = ownerAction(
  z.object({ car_id: car, paid_by_party_id: party, category, amount, date, note: text, ...split }),
  (input, { write }) => write((tx) => cars.addExpense(tx, { ...input, ...money(input) }))
);

export const updateCarExpense = ownerAction(
  z.object({ id: z.string("expense not found"), amount, category, note: text, ...split }),
  (input, { write }) => write((tx) => cars.updateExpense(tx, { ...input, ...money(input) }))
);

export const removeCarExpense = ownerAction(
  z.object({ id: z.string("expense not found") }),
  (input, { write }) => write((tx) => cars.removeExpense(tx, input.id))
);
