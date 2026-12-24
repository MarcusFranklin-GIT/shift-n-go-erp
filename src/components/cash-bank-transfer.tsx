"use client";

import { useState } from "react";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { SelectField } from "@/components/app/select-field";
import { useAction } from "@/components/app/use-action";
import { todayIST } from "@/lib/date";
import { formatINR } from "@/lib/format";
import { AMOUNT_ERROR, positiveRupees, toPaise } from "@/lib/paise";
import type { Available } from "@/lib/split";
import type { CapitalAccount } from "@/lib/types";

const ACCOUNT_OPTIONS = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank" },
];

export interface TransferValues {
  amount: string;
  date: string;
  from: CapitalAccount;
  note: string | null;
}

/** Move money between cash and bank, of the company or (through `write`) of an investor. */
export function TransferDrawer({
  open,
  onOpenChange,
  onDone,
  write,
  available,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful write. */
  onDone: () => void;
  write: (values: TransferValues) => PromiseLike<{ error: { message: string } | null }>;
  /** What the accounts hold, to show and to check against. */
  available?: Available;
}) {
  // Start on bank when it is the only account with money (every investor from before the split).
  const [source, setSource] = useState<CapitalAccount>(
    available && available.cash <= 0 && available.bank > 0 ? "bank" : "cash"
  );
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; date?: string }>({});
  const { run, pending, error } = useAction({ onSuccess: onDone });
  const value = positiveRupees(amount);
  const target: CapitalAccount = source === "cash" ? "bank" : "cash";
  const short =
    available && value && toPaise(value) > toPaise(available[source])
      ? `Only ${formatINR(available[source])} in ${source}`
      : undefined;

  async function submit() {
    setErrors({ amount: value ? undefined : AMOUNT_ERROR, date: date ? undefined : "Enter a date." });
    if (!value || !date || short) return;

    await run(() => write({ amount: value, date, from: source, note: note.trim() || null }));
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Transfer between cash and bank"
      submitLabel={value ? `Transfer ${formatINR(value)}` : "Transfer"}
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <SelectField
        label="From"
        hint={
          available
            ? `Goes to ${target}. Available in ${source}: ${formatINR(available[source])}.`
            : `Goes to ${target}.`
        }
        options={ACCOUNT_OPTIONS}
        value={source}
        onValueChange={(next) => setSource(next as CapitalAccount)}
      />
      <MoneyField
        label="Amount"
        value={amount}
        error={short ?? errors.amount}
        onChange={(e) => setAmount(e.target.value)}
      />
      <DateField label="Date" value={date} error={errors.date} onChange={(e) => setDate(e.target.value)} />
      <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
    </FormDrawer>
  );
}
