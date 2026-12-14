"use client";

import { useId, useState } from "react";
import { FormError, MoneyInput } from "@/components/app";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { formatINR, parseINR } from "@/lib/format";

export interface Split {
  cash: string;
  bank: string;
}

export const EMPTY_SPLIT: Split = { cash: "", bank: "" };

/** Prefill from stored columns (null on rows the company has not paid or received). */
export function splitFrom(cash: number | string | null | undefined, bank: number | string | null | undefined): Split {
  return { cash: cash == null ? "" : String(cash), bank: bank == null ? "" : String(bank) };
}

/** Values to send: both null when nothing is typed (the database then records all cash). */
export function splitValues(split: Split): { cash: number | null; bank: number | null } {
  if (!split.cash.trim() && !split.bank.trim()) return { cash: null, bank: null };
  return { cash: parseINR(split.cash), bank: parseINR(split.bank) };
}

/** Cash and Bank amounts for one company money movement. The database checks that they add up. */
export function CashBankSplit({
  total,
  value,
  onChange,
}: {
  /** The amount to split, as typed or stored text. */
  total: string;
  value: Split;
  onChange: (next: Split) => void;
}) {
  const id = useId();
  const amount = parseINR(total);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">Cash and bank split</legend>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-cash`}>Cash</Label>
          <MoneyInput id={`${id}-cash`} value={value.cash} onChange={(e) => onChange({ ...value, cash: e.target.value })} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={`${id}-bank`}>Bank</Label>
          <MoneyInput id={`${id}-bank`} value={value.bank} onChange={(e) => onChange({ ...value, bank: e.target.value })} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Cash + Bank must equal {formatINR(amount)}. Leave both empty for all cash.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px]"
          disabled={amount <= 0}
          onClick={() => onChange({ cash: total, bank: "0" })}
        >
          All cash
        </Button>
        <Button
          type="button"
          variant="outline"
          className="min-h-[44px]"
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
  write: (split: { cash: number | null; bank: number | null }) => PromiseLike<{ error: { message: string } | null }>;
  onDone: () => void;
}) {
  const [split, setSplit] = useState<Split>(EMPTY_SPLIT);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error: writeError } = await write(splitValues(split));
    setLoading(false);
    if (writeError) setError(writeError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <CashBankSplit total={total} value={split} onChange={setSplit} />
      <FormError message={error} />
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : `${action} ${formatINR(parseINR(total))}`}
      </Button>
    </form>
  );
}
