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

const split = { cash: z.string().nullish(), bank: z.string().nullish() };
/** A negative part reaches the service, which has its own message for it. */
const part = (value: string | null | undefined) =>
  value == null ? null : parseRupees(value, { allowNegative: true });

const money = (input: { amount: string; cash?: string | null; bank?: string | null }) => ({
  amount: parseRupees(input.amount),
  cash: part(input.cash),
  bank: part(input.bank),
});

export const createInvestor = ownerAction(
  z.object({
    name: z.string("investor name is required").trim(),
    phone: text,
    notes: text,
    initial: amount,
    date,
    ...split,
  }),
  (input, { write }) =>
    write((tx) =>
      investors.create(tx, {
        ...input,
        initial: parseRupees(input.initial),
        cash: part(input.cash),
        bank: part(input.bank),
      })
    )
);

const movement = z.object({
  party_id: z.string("investor not found"),
  amount,
  date,
  note: text,
});
const splitMovement = movement.extend(split);

export const recordInvestorDeposit = ownerAction(splitMovement, (input, { write }) =>
  write((tx) => investors.deposit(tx, { ...input, ...money(input) }))
);

export const recordInvestorWithdrawal = ownerAction(splitMovement, (input, { write }) =>
  write((tx) => investors.withdraw(tx, { ...input, ...money(input) }))
);

export const recordInvestorTransfer = ownerAction(
  movement.extend({ from: z.enum(["cash", "bank"], "account must be cash or bank") }),
  (input, { write }) =>
    write((tx) => investors.transfer(tx, { ...input, amount: parseRupees(input.amount) }))
);
