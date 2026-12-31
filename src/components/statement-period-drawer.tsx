"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { nextDay, todayIST } from "@/lib/date";
import { formatDate } from "@/lib/format";
import { monthOptions, parseStatementPeriod, yearOptions, type StatementPeriod } from "@/lib/statement-period";
import { Alert, FormDrawer, SelectField, useAction } from "@/components/app";
import { Button } from "@/components/ui/button";

const KINDS = [
  { kind: "month", label: "Monthly", field: "Month" },
  { kind: "year", label: "Yearly", field: "Year" },
] as const;

export interface StatementPeriodDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  submitLabel: string;
  pendingLabel?: string;
  /** Statements already stored. One with exactly the chosen dates is opened instead of submitting. */
  existing?: { from: string; to: string; href: string }[];
  /** Says that a period that has not ended can only be approved from the day after it ends. */
  needsApproval?: boolean;
  /** Return an error message to show it and keep the drawer open; anything else closes it. */
  onSubmit: (period: StatementPeriod) => void | string | null | Promise<void | string | null>;
}

/** Picks a month or a year for a statement. Defaults to the last full month (or year). */
export function StatementPeriodDrawer({
  open,
  onOpenChange,
  title,
  submitLabel,
  pendingLabel = "Creating…",
  existing = [],
  needsApproval = false,
  onSubmit,
}: StatementPeriodDrawerProps) {
  const router = useRouter();
  const options = { month: monthOptions(), year: yearOptions() };
  const [kind, setKind] = useState<"month" | "year">("month");
  const [chosen, setChosen] = useState({ month: options.month[1].value, year: options.year[1].value });
  const { run, pending, error, reset } = useAction({ refresh: false, onSuccess: () => onOpenChange(false) });

  const period = parseStatementPeriod(chosen[kind])!;
  const match = existing.find((s) => s.from === period.from && s.to === period.to);

  function change(next: boolean) {
    if (!next) reset();
    onOpenChange(next);
  }

  async function submit() {
    if (match) {
      change(false);
      router.push(match.href);
      return;
    }
    await run(async () => {
      const message = await onSubmit(period);
      return { error: message ? { message } : null };
    });
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={change}
      title={title}
      submitLabel={match ? "Open statement" : submitLabel}
      pendingLabel={pendingLabel}
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <div role="group" aria-label="Statement type" className="grid grid-cols-2 gap-2">
        {KINDS.map((k) => (
          <Button
            key={k.kind}
            type="button"
            variant={kind === k.kind ? "default" : "outline"}
            aria-pressed={kind === k.kind}
            className="h-11"
            disabled={pending}
            onClick={() => {
              setKind(k.kind);
              reset();
            }}
          >
            {k.label}
          </Button>
        ))}
      </div>
      <SelectField
        // A fresh select per type, so it never holds a value from the other list.
        key={kind}
        label={KINDS.find((k) => k.kind === kind)!.field}
        value={chosen[kind]}
        options={options[kind]}
        disabled={pending}
        onValueChange={(value) => {
          if (!value) return;
          setChosen((current) => ({ ...current, [kind]: value }));
          reset();
        }}
      />
      {match ? (
        <Alert>A statement for {period.label} already exists.</Alert>
      ) : (
        needsApproval &&
        period.to >= todayIST() && (
          <Alert>
            {period.label} has not ended. You can view it as a draft, and approve it from {formatDate(nextDay(period.to))}.
          </Alert>
        )
      )}
    </FormDrawer>
  );
}
