"use server";

import { z } from "zod";

import { AMOUNT_ERROR } from "@/lib/paise";

import { ownerAction } from "../auth/action";
import { parseRupees } from "../money";
import * as parkSell from "./service";

/** A negative amount reaches the service, which has its own message for it. */
const rupees = (value: string) => parseRupees(value, { allowNegative: true });
const part = (value: string | null | undefined) => (value == null ? null : rupees(value));

const id = z.string("car not found");
const listing = z.enum(["Available", "Reserved", "Unavailable"], "status is not valid");

/** Without an id a new car is added. */
export const savePsCar = ownerAction(
  z.object({
    id: id.nullish(),
    owner_name: z.string("Enter the owner's name."),
    owner_phone: z.string().nullish(),
    owner_price: z.string(AMOUNT_ERROR),
    listed_price: z.string(AMOUNT_ERROR),
  }),
  ({ id, ...input }, { write }) =>
    write(async (tx) => {
      const car = {
        ...input,
        owner_price: rupees(input.owner_price),
        listed_price: rupees(input.listed_price),
      };
      if (id) await parkSell.update(tx, id, car);
      else await parkSell.create(tx, car);
    })
);

export const setPsCarStatus = ownerAction(
  z.object({ id, from: listing, status: listing }),
  (input, { write }) => write((tx) => parkSell.setStatus(tx, input))
);

export const recordPsSale = ownerAction(
  z.object({
    id,
    final_price: z.string(AMOUNT_ERROR),
    cash: z.string().nullish(),
    bank: z.string().nullish(),
  }),
  (input, { write }) =>
    write((tx) =>
      parkSell.recordSale(tx, {
        id: input.id,
        final_price: rupees(input.final_price),
        cash: part(input.cash),
        bank: part(input.bank),
      })
    )
);

export const cancelPsSale = ownerAction(z.object({ id }), (input, { write }) =>
  write((tx) => parkSell.cancelSale(tx, input.id))
);
