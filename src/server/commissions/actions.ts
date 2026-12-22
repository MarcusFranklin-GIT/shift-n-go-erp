"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as commissions from "./service";

/** Typed rupee text in; the service takes paise and keeps the business checks and wording. */
const part = z.string().nullish();
const id = z.string("commission not found");

const commission = z.object({
  kind: z.enum(["car_deal_buyer", "car_deal_seller", "loan"], "type is required"),
  description: z.string().nullish(),
  amount: z.string(AMOUNT_ERROR),
  cash: part,
  bank: part,
  received_on: z.iso.date("date is required"),
});

/**
 * A negative part reaches the capital split, which has its own message for it.
 * Not sent stays not sent (an edit keeps the stored split); null is an empty field.
 */
const paise = (value: string | null | undefined) =>
  value === undefined
    ? undefined
    : value === null
      ? null
      : parseRupees(value, { allowNegative: true });

const toInput = (input: z.output<typeof commission>): commissions.CommissionInput => ({
  ...input,
  amount: parseRupees(input.amount),
  cash: paise(input.cash),
  bank: paise(input.bank),
});

export const createCommission = ownerAction(commission, (input, { write }) =>
  write((tx) => commissions.create(tx, toInput(input)))
);

export const updateCommission = ownerAction(commission.extend({ id }), (input, { write }) =>
  write((tx) => commissions.update(tx, input.id, toInput(input)))
);

export const deleteCommission = ownerAction(z.object({ id }), (input, { write }) =>
  write((tx) => commissions.remove(tx, input.id))
);
