"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as investors from "./service";

/** Typed rupee text in; the service takes paise and keeps the business checks and wording. */
const amount = z.string(AMOUNT_ERROR);
const date = z.iso.date("date is required");
/** Blank text is stored as nothing. */
const text = z
  .string()
  .nullish()
  .transform((value) => value?.trim() || null);

export const createInvestor = ownerAction(
  z.object({
    name: z.string("investor name is required").trim(),
    phone: text,
    notes: text,
    initial: amount,
    date,
  }),
  (input, { write }) =>
    write((tx) => investors.create(tx, { ...input, initial: parseRupees(input.initial) }))
);

const movement = z.object({
  party_id: z.string("investor not found"),
  amount,
  date,
  note: text,
});

export const recordInvestorDeposit = ownerAction(movement, (input, { write }) =>
  write((tx) => investors.deposit(tx, { ...input, amount: parseRupees(input.amount) }))
);

export const recordInvestorWithdrawal = ownerAction(movement, (input, { write }) =>
  write((tx) => investors.withdraw(tx, { ...input, amount: parseRupees(input.amount) }))
);
