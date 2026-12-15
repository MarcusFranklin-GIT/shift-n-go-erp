"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { periodIST, todayIST, type DateRange } from "@/lib/date";
import { Button } from "@/components/ui/button";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField } from "@/components/app/form-field";
import { SelectField } from "@/components/app/select-field";
import { useAction } from "@/components/app/use-action";

function lastYear(): DateRange {
  const year = Number(todayIST().slice(0, 4)) - 1;
  return { from: `${year}-01-01`, to: `${year}-12-31` };
}

const PRESETS: { label: string; range: () => DateRange }[] = [
  { label: "Last month", range: () => periodIST("last_month") },
  { label: "Last year", range: lastYear },
  { label: "Year to date", range: () => periodIST("this_year") },
];

export function StatementDrawer({
  open,
  onOpenChange,
  investors,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  investors: { party_id: string; party_name: string }[];
}) {
  const [partyId, setPartyId] = useState(investors[0]?.party_id ?? "");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });
  const toError = !to
    ? "Choose a date"
    : from && to < from
      ? "Must be on or after the start date"
      : undefined;

  async function submit() {
    setSubmitted(true);
    if (!partyId || !from || toError) return;
    await run(() =>
      createClient().rpc("create_statement", {
        p_party_id: partyId,
        p_period_from: from,
        p_period_to: to,
      }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="New statement"
      submitLabel="Create draft"
      pendingLabel="Creating…"
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <SelectField
        label="Investor"
        value={partyId}
        onValueChange={setPartyId}
        options={investors.map((i) => ({ value: i.party_id, label: i.party_name }))}
      />
      <div role="group" aria-label="Quick period" className="flex flex-wrap gap-2">
        {PRESETS.map((preset) => (
          <Button
            key={preset.label}
            type="button"
            variant="outline"
            className="h-11"
            onClick={() => {
              const range = preset.range();
              setFrom(range.from);
              setTo(range.to);
            }}
          >
            {preset.label}
          </Button>
        ))}
      </div>
      <DateField
        label="Period from"
        value={from}
        error={submitted && !from ? "Choose a date" : undefined}
        onChange={(e) => setFrom(e.target.value)}
      />
      <DateField
        label="Period to"
        value={to}
        error={submitted ? toError : undefined}
        onChange={(e) => setTo(e.target.value)}
      />
    </FormDrawer>
  );
}
