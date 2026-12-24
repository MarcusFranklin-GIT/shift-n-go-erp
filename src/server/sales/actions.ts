"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as sales from "./service";

/** A negative amount reaches the service, which has its own message for it. */
const rupees = (value: string | number) => parseRupees(value, { allowNegative: true });
const part = (value: string | null | undefined) => (value == null ? null : rupees(value));

const date = z.iso.date("date is required");
const previewInput = z.object({
  car_id: z.string("car not found"),
  sale_price: z.string(AMOUNT_ERROR),
  shares: z.array(
    z.object({ party_id: z.string("party not found"), amount: z.number(AMOUNT_ERROR) })
  ),
});
const recordInput = previewInput.extend({
  sold_on: date,
  buyer: z.string().nullish(),
  /** What the company gets back or pays; absent = all cash. */
  cash: z.string().nullish(),
  bank: z.string().nullish(),
  /** What each investor gets back or pays; absent = decided by the service. */
  returns: z
    .array(
      z.object({
        party_id: z.string("party not found"),
        cash: z.string().nullish(),
        bank: z.string().nullish(),
      })
    )
    .nullish(),
});

const priced = (input: z.output<typeof previewInput>) => ({
  car_id: input.car_id,
  sale_price: rupees(input.sale_price),
  shares: input.shares.map((share) => ({ ...share, amount: rupees(share.amount) })),
});

const sold = (input: z.output<typeof recordInput>) => ({
  ...priced(input),
  sold_on: input.sold_on,
  buyer: input.buyer?.trim() || null,
  cash: part(input.cash),
  bank: part(input.bank),
  returns: (input.returns ?? []).map((row) => ({
    party_id: row.party_id,
    cash: part(row.cash),
    bank: part(row.bank),
  })),
});

export const previewSale = ownerAction(previewInput, (input, ctx) =>
  sales.preview(ctx, priced(input))
);

export const saleEntryDate = ownerAction(
  previewInput.extend({ sold_on: date }),
  (input, ctx) => sales.entryDate(ctx, { ...priced(input), sold_on: input.sold_on })
);

/** Returns the new sale's id. */
export const recordSale = ownerAction(recordInput, (input, { write }) =>
  write((tx) => sales.record(tx, sold(input)))
);

export const editSale = ownerAction(
  recordInput.extend({ entry_date: date.nullish() }),
  (input, { write }) =>
    write((tx) => sales.edit(tx, { ...sold(input), entry_date: input.entry_date }))
);
