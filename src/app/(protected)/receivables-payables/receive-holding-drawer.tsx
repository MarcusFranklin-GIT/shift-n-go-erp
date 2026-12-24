"use client";

import { useState } from "react";
import { DateField } from "@/components/app/form-field";
import { FormDrawer } from "@/components/app/form-drawer";
import { SelectField } from "@/components/app/select-field";
import { useAction } from "@/components/app/use-action";
import { CashBankSplit, EMPTY_SPLIT, splitError, splitValues } from "@/components/cash-bank-split";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import type { HoldingCharge } from "@/lib/types";
import { receiveHoldingCharge } from "@/server/holding-charges/actions";

const COMPANY = "company";

/** "Mark received" drawer for a car's holding charge. Key it per opening. */
export function ReceiveHoldingDrawer({
  charge,
  open,
  onOpenChange,
}: {
  charge: HoldingCharge;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const today = todayIST();
  const [date, setDate] = useState(today);
  const [dateError, setDateError] = useState<string>();
  const [destination, setDestination] = useState(COMPANY);
  const [split, setSplit] = useState(EMPTY_SPLIT);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });

  const total = String(charge.amount);
  const investor = charge.receivers.find((r) => r.party_id === destination);
  const receiver = investor?.party_name ?? charge.company;

  async function submit() {
    const invalid = !date
      ? "Pick the date it was received."
      : date > today
        ? "The date cannot be in the future."
        : charge.sold_on && date < charge.sold_on
          ? `The date cannot be before the sale on ${formatDate(charge.sold_on)}.`
          : undefined;
    setDateError(invalid);
    if (invalid || splitError(split, total)) return;
    await run(() =>
      receiveHoldingCharge({
        id: charge.id,
        received_on: date,
        investor_id: investor?.party_id ?? null,
        ...splitValues(split),
      }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Mark holding charge received"
      description={`${formatINR(charge.amount)} from ${charge.counterparty}. Marking it received confirms the name transfer is done.`}
      submitLabel={`Add ${formatINR(charge.amount)} to ${receiver}'s capital`}
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <DateField
        label="Received on"
        value={date}
        min={charge.sold_on ?? undefined}
        max={today}
        error={dateError}
        onChange={(e) => setDate(e.target.value)}
      />
      <SelectField
        label="Money goes to"
        options={[
          { value: COMPANY, label: charge.company },
          ...charge.receivers.map((r) => ({ value: r.party_id, label: r.party_name })),
        ]}
        value={destination}
        onValueChange={(next) => {
          setDestination(next);
          setSplit(EMPTY_SPLIT);
        }}
      />
      <CashBankSplit total={total} value={split} onChange={setSplit} />
      <p className="text-sm font-medium">Added to capital, not profit</p>
    </FormDrawer>
  );
}
