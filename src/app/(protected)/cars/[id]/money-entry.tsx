"use client";

import { useState } from "react";
import type { InvestorFreeBalance, Party } from "@/lib/types";
import { formatINR } from "@/lib/format";
import { SelectField } from "@/components/app/select-field";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/confirm-dialog";

export interface CarParties {
  company: Party;
  investors: InvestorFreeBalance[];
  names: Map<string, string>;
}

/** Who paid: the company or one of the given investors, each shown with their free amount. */
export function PartyField({
  label,
  value,
  onChange,
  company,
  investors,
}: {
  label: string;
  value: string;
  onChange: (partyId: string) => void;
  company: Party;
  investors: InvestorFreeBalance[];
}) {
  const free = investors.find((inv) => inv.party_id === value)?.free_balance;

  return (
    <SelectField
      label={label}
      value={value}
      onValueChange={onChange}
      hint={free === undefined ? undefined : `Free balance ${formatINR(free)}`}
      options={[
        { value: company.id, label: `${company.name} (company)` },
        ...investors.map((inv) => ({
          value: inv.party_id,
          label: `${inv.party_name} (${formatINR(inv.free_balance)} free)`,
        })),
      ]}
    />
  );
}

/** Edit and remove buttons for a funding or expense row. */
export function RowActions({
  name,
  onEdit,
  removeDescription,
  onRemove,
}: {
  /** What the row is, e.g. "₹5,000.00 RTO expense". */
  name: string;
  onEdit: () => void;
  removeDescription: string;
  onRemove: () => Promise<string | null>;
}) {
  const [confirming, setConfirming] = useState(false);

  return (
    <>
      <Button variant="outline" className="h-11" aria-label={`Edit ${name}`} onClick={onEdit}>
        Edit
      </Button>
      <Button
        variant="outline"
        className="h-11"
        aria-label={`Remove ${name}`}
        onClick={() => setConfirming(true)}
      >
        Remove
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        tone="danger"
        title={`Remove ${name}?`}
        description={removeDescription}
        confirmLabel="Remove"
        onConfirm={onRemove}
      />
    </>
  );
}
