"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as holding from "./service";

/** Typed rupee text in; the service takes paise and keeps the business checks and wording. */
const id = z.string("holding charge not found");
const car = z.string("car not found");
const text = z.string().nullish();

/** A negative part reaches the service, which has its own message for it. */
const part = (value: string | null | undefined) =>
  value == null ? null : parseRupees(value, { allowNegative: true });

export const setHoldingCharge = ownerAction(
  z.object({ car_id: car, amount: z.string(AMOUNT_ERROR), from: text }),
  (input, { write }) =>
    write((tx) => holding.set(tx, { ...input, amount: parseRupees(input.amount) }))
);

export const removeHoldingCharge = ownerAction(z.object({ car_id: car }), (input, { write }) =>
  write((tx) => holding.remove(tx, input.car_id))
);

export const receiveHoldingCharge = ownerAction(
  z.object({
    id,
    received_on: z.iso.date("date is required"),
    /** Null = the company. */
    investor_id: z.string("party not found").nullable(),
    cash: text,
    bank: text,
  }),
  (input, { write }) =>
    write((tx) =>
      holding.receive(tx, { ...input, cash: part(input.cash), bank: part(input.bank) })
    )
);

export const reopenHoldingCharge = ownerAction(z.object({ id }), (input, { write }) =>
  write((tx) => holding.reopen(tx, input.id))
);
