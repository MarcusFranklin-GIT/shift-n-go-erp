"use client";

import { useState } from "react";
import { FormDrawer } from "@/components/app/form-drawer";
import { MoneyField, TextField } from "@/components/app/form-field";
import { useAction } from "@/components/app/use-action";
import { formatINR } from "@/lib/format";
import { amountError, rupeesToText, toPaise, typedPaise } from "@/lib/paise";
import type { HoldingCharge } from "@/lib/types";
import { setHoldingCharge } from "@/server/holding-charges/actions";

/** Add or change a car's pending holding charge. Key it per opening. */
export function HoldingChargeDrawer({
  carId,
  price,
  charge,
  open,
  onOpenChange,
}: {
  carId: string;
  /** The car's purchase price, which the charge is part of. */
  price: number;
  charge: HoldingCharge | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [amount, setAmount] = useState(charge ? rupeesToText(charge.amount) : "");
  const [from, setFrom] = useState(charge?.counterparty ?? "");
  const [fieldError, setFieldError] = useState<string>();
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });

  async function submit() {
    const invalid =
      amountError(amount) ??
      (typedPaise(amount) >= toPaise(price) ? "Must be less than the purchase price" : undefined);
    setFieldError(invalid);
    if (invalid) return;
    await run(() => setHoldingCharge({ car_id: carId, amount, from }));
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={charge ? "Edit holding charge" : "Add holding charge"}
      submitLabel={charge ? "Save changes" : "Add holding charge"}
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <MoneyField
        label="Holding charge amount"
        hint={`Already inside the purchase price of ${formatINR(price)}. The car's cost does not change.`}
        value={amount}
        error={fieldError}
        onChange={(e) => setAmount(e.target.value)}
      />
      <TextField label="To receive from (optional)" value={from} onChange={(e) => setFrom(e.target.value)} />
    </FormDrawer>
  );
}
