"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as capital from "./service";

/** Typed rupee text in; the service takes paise and keeps the business checks and wording. */
const amount = z.string(AMOUNT_ERROR);
const date = z.iso.date("date is required");
const text = z.string().nullish();
const account = z.enum(["cash", "bank"], "account must be cash or bank");

/** A negative part reaches the service, which has its own message for it. */
const part = (value: string | null | undefined) =>
  value == null ? null : parseRupees(value, { allowNegative: true });

export const recordCapitalDeposit = ownerAction(
  z.object({
    amount,
    date,
    source: z.enum(["owner_funds", "bank_loan", "other"], "source is required"),
    note: text,
    received_from: text,
    cash: text,
    bank: text,
  }),
  (input, { write }) =>
    write((tx) =>
      capital.deposit(tx, {
        ...input,
        amount: parseRupees(input.amount),
        cash: part(input.cash),
        bank: part(input.bank),
      })
    )
);

export const recordCapitalWithdrawal = ownerAction(
  z.object({
    amount,
    date,
    reason: z.enum(["salary", "other"], "reason is required"),
    paid_to: text,
    note: text,
    cash: text,
    bank: text,
  }),
  (input, { write }) =>
    write((tx) =>
      capital.withdrawal(tx, {
        ...input,
        amount: parseRupees(input.amount),
        cash: part(input.cash),
        bank: part(input.bank),
      })
    )
);

export const recordCapitalTransfer = ownerAction(
  z.object({ amount, date, from: account, note: text }),
  (input, { write }) =>
    write((tx) => capital.transfer(tx, { ...input, amount: parseRupees(input.amount) }))
);

export const reverseCapitalEntry = ownerAction(
  z.object({ entry_id: z.string("capital entry not found"), note: text }),
  (input, { write }) => write((tx) => capital.reverse(tx, input))
);
