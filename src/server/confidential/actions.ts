"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as confidential from "./service";

export const recordConfidentialProfit = ownerAction(
  z.object({
    amount: z.string(AMOUNT_ERROR),
    date: z.string("date is required"),
    car_id: z.string("car not found").nullish(),
    note: z.string().nullish(),
    account: z.enum(["cash", "bank"], "account must be cash or bank").optional(),
  }),
  (input, { write }) =>
    write(async (tx) => {
      await confidential.record(tx, {
        ...input,
        // A negative amount reaches the service, which has its own message for it.
        amount: parseRupees(input.amount, { allowNegative: true }),
      });
    })
);

export const removeConfidentialProfit = ownerAction(
  z.object({ id: z.string("confidential profit not found") }),
  (input, { write }) => write((tx) => confidential.remove(tx, input.id))
);
