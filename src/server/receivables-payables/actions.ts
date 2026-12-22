"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as entries from "./service";

/** Typed rupee text in; the service takes paise and keeps the business checks and wording. */
const entry = z.object({
  direction: z.enum(["receivable", "payable"], "direction must be receivable or payable"),
  counterparty: z.string("Enter a name."),
  description: z.string().nullish(),
  amount: z.string(AMOUNT_ERROR),
  due_on: z.iso.date("date is required").nullish(),
});
const id = z.string("entry not found");
const text = z.string().nullish();

/** Not sent stays not sent; a negative part reaches the service, which has its own message. */
const part = (value: string | null | undefined) =>
  value == null ? value : parseRupees(value, { allowNegative: true });

export const createEntry = ownerAction(entry, (input, { write }) =>
  write((tx) => entries.create(tx, { ...input, amount: parseRupees(input.amount) }))
);

export const updateEntry = ownerAction(
  entry.extend({ id, cash: text, bank: text }),
  (input, { write }) =>
    write((tx) =>
      entries.edit(tx, input.id, {
        ...input,
        amount: parseRupees(input.amount),
        cash: part(input.cash),
        bank: part(input.bank),
      })
    )
);

export const settleEntry = ownerAction(
  z.object({ id, cash: text, bank: text }),
  (input, { write }) =>
    write((tx) =>
      entries.settle(tx, input.id, { cash: part(input.cash), bank: part(input.bank) })
    )
);

export const reopenEntry = ownerAction(z.object({ id }), (input, { write }) =>
  write((tx) => entries.reopen(tx, input.id))
);

export const deleteEntry = ownerAction(z.object({ id }), (input, { write }) =>
  write((tx) => entries.remove(tx, input.id))
);
