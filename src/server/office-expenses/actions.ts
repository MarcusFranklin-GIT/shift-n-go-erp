"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { UserError } from "../errors";
import { parseRupees } from "../money";
import * as expenses from "./service";

/** Typed rupee text in; the service takes paise. */
const amount = z.string(AMOUNT_ERROR);
/** An expense's or template's purpose. */
const name = z.string("Enter the purpose.").trim().min(1, "Enter the purpose.");
/** Optional; the service trims and stores blank as null. */
const details = { paid_to: z.string().nullish(), description: z.string().nullish() };
const date = z.iso.date("date is required");
const DAY_ERROR = "Enter a day from 1 to 31.";
const day = z.number(DAY_ERROR).int(DAY_ERROR).min(1, DAY_ERROR).max(31, DAY_ERROR);
const id = z.string("expense not found");
const templateId = z.string("template not found");
const split = { cash: z.string().nullish(), bank: z.string().nullish() };

function positive(value: string): number {
  const paise = parseRupees(value);
  if (paise <= 0) throw new UserError(AMOUNT_ERROR);
  return paise;
}

/**
 * A negative part reaches the capital split, which has its own message for it.
 * Not sent stays not sent (an edit keeps the stored split); null is an empty field.
 */
const part = (value: string | null | undefined) =>
  value === undefined
    ? undefined
    : value === null
      ? null
      : parseRupees(value, { allowNegative: true });

/** Returns the new row's id. */
export const createExpense = ownerAction(
  z.object({ name, amount, due_on: date, template_id: templateId.nullish(), ...details }),
  (input, { write }) =>
    write((tx) => expenses.create(tx, { ...input, amount: positive(input.amount) }))
);

export const updateExpense = ownerAction(
  z.object({ id, name, amount, due_on: date, ...details, ...split }),
  (input, { write }) =>
    write((tx) =>
      expenses.edit(tx, {
        ...input,
        amount: positive(input.amount),
        cash: part(input.cash),
        bank: part(input.bank),
      })
    )
);

export const markExpensePaid = ownerAction(z.object({ id, ...split }), (input, { write }) =>
  write((tx) =>
    expenses.markPaid(tx, { id: input.id, cash: part(input.cash), bank: part(input.bank) })
  )
);

export const markExpenseUnpaid = ownerAction(z.object({ id }), (input, { write }) =>
  write((tx) => expenses.markUnpaid(tx, input.id))
);

/** Returns the new template's id. */
export const createTemplate = ownerAction(
  z.object({ name, amount, day_of_month: day }),
  (input, { write }) =>
    write((tx) => expenses.createTemplate(tx, { ...input, amount: positive(input.amount) }))
);

export const updateTemplate = ownerAction(
  z.object({ id: templateId, name, amount, day_of_month: day }),
  (input, { write }) =>
    write((tx) => expenses.editTemplate(tx, { ...input, amount: positive(input.amount) }))
);

export const setTemplateActive = ownerAction(
  z.object({ id: templateId, active: z.boolean() }),
  (input, { write }) => write((tx) => expenses.setTemplateActive(tx, input.id, input.active))
);

export const deleteTemplate = ownerAction(z.object({ id: templateId }), (input, { write }) =>
  write((tx) => expenses.removeTemplate(tx, input.id))
);
