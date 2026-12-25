"use client";

import { useState } from "react";
import { formatINR } from "@/lib/format";
import { formatPaise, typedPaise } from "@/lib/paise";
import { EMPTY_SPLIT, splitError, splitValues, type Available, type Split } from "@/lib/split";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/app/alert";
import { FormActions } from "@/components/app/form-actions";
import { MoneyField } from "@/components/app/form-field";
import { useAction } from "@/components/app/use-action";

export {
  EMPTY_SPLIT,
  editSplit,
  followTotal,
  splitError,
  splitFrom,
  splitValues,
  type Available,
  type Split,
} from "@/lib/split";

/** Cash and Bank amounts for one money movement. */
export function CashBankSplit({
  total,
  value,
  onChange,
  legend = "Cash and bank split",
  available,
}: {
  /** Accessible name; set it when a form has more than one split. */
  legend?: string;
  /** What the accounts hold, to show and to check against. */
  available?: Available;
  /** The amount to split, as typed or stored text. */
  total: string;
  value: Split;
  onChange: (next: Split) => void;
}) {
  const amount = typedPaise(total);
  const error = splitError(value, total, available);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">{legend}</legend>
      {available && (
        <p className="text-xs text-muted-foreground tabular-nums">
          Available: cash {formatINR(available.cash)}, bank {formatINR(available.bank)}
        </p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <MoneyField
          label="Cash"
          value={value.cash}
          onChange={(e) => onChange({ ...value, cash: e.target.value })}
        />
        <MoneyField
          label="Bank"
          value={value.bank}
          onChange={(e) => onChange({ ...value, bank: e.target.value })}
        />
      </div>
      <p role="status" className={error ? "text-xs text-destructive" : "text-xs text-muted-foreground"}>
        {error ?? `Cash + bank must equal ${formatPaise(amount)}. Leave both empty for all cash.`}
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={amount <= 0}
          onClick={() => onChange({ cash: total, bank: "0" })}
        >
          All cash
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11"
          disabled={amount <= 0}
          onClick={() => onChange({ cash: "0", bank: total })}
        >
          All bank
        </Button>
      </div>
    </fieldset>
  );
}

/** Confirm form for a one-tap money action (mark paid, settle) that needs a split. */
export function SplitConfirmForm({
  total,
  action,
  write,
  onDone,
}: {
  total: string;
  /** Button verb, e.g. "Mark paid". */
  action: string;
  write: (split: {
    cash: string | null;
    bank: string | null;
  }) => PromiseLike<{ error: { message: string } | null }>;
  onDone: () => void;
}) {
  const [split, setSplit] = useState<Split>(EMPTY_SPLIT);
  // The caller refreshes in onDone.
  const { run, pending, error } = useAction({ refresh: false, onSuccess: onDone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (splitError(split, total)) return;
    await run(() => write(splitValues(split)));
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <CashBankSplit total={total} value={split} onChange={setSplit} />
      {error && <Alert tone="danger">{error}</Alert>}
      <FormActions submitLabel={`${action} ${formatPaise(typedPaise(total))}`} pending={pending} />
    </form>
  );
}
