"use server";

import { z } from "zod";

import { ownerAction } from "../auth/action";
import * as statements from "./service";

const date = z.iso.date("date is required");

export const createStatement = ownerAction(
  z.object({
    party_id: z.string("investor not found"),
    period_from: date,
    period_to: date,
  }),
  (input, { write }) => write((tx) => statements.create(tx, input))
);

export const approveStatement = ownerAction(
  z.object({ statementId: z.string("statement not found or already approved") }),
  ({ statementId }, { write }) => write((tx) => statements.approve(tx, statementId))
);
