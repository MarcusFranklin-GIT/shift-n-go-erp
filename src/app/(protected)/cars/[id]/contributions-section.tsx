"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { CarContribution } from "@/lib/types";
import { formatDate, formatINR } from "@/lib/format";
import { amountError } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import {
  addCarContribution,
  removeCarContribution,
  updateCarContribution,
} from "@/server/cars/actions";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField } from "@/components/app/form-field";
import { ListCard } from "@/components/app/list-card";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/section";
import { useAction } from "@/components/app/use-action";
import {
  CashBankSplit,
  EMPTY_SPLIT,
  editSplit,
  splitError,
  splitFrom,
  splitValues,
} from "@/components/cash-bank-split";
import { PartyField, RowActions, type CarParties } from "./money-entry";

export function ContributionsSection({
  carId,
  contributions,
  isSold,
  company,
  investors,
  names,
}: CarParties & { carId: string; contributions: CarContribution[]; isSold: boolean }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [editing, setEditing] = useState<CarContribution | null>(null);
  const { run } = useAction();

  function openForm(row: CarContribution | null) {
    setEditing(row);
    setSession(session + 1);
    setOpen(true);
  }

  return (
    <Section
      title="Contributions"
      action={
        !isSold && (
          <Button variant="outline" className="h-11" onClick={() => openForm(null)}>
            <Plus />
            Add contribution
          </Button>
        )
      }
    >
      {contributions.length === 0 ? (
        <EmptyState message="No contributions yet." />
      ) : (
        <div className="flex flex-col gap-2">
          {contributions.map((row) => {
            const party = names.get(row.party_id) ?? "—";
            const name = `${formatINR(row.amount)} contribution by ${party}`;
            return (
              <ListCard
                key={row.id}
                title={party}
                meta={formatDate(row.date)}
                value={<Money amount={row.amount} />}
                actions={
                  !isSold && (
                    <RowActions
                      name={name}
                      onEdit={() => openForm(row)}
                      removeDescription={`${formatINR(row.amount)} will no longer count in this car's cost.`}
                      onRemove={() =>
                        run(() => removeCarContribution({ id: row.id }))
                      }
                    />
                  )
                }
              />
            );
          })}
        </div>
      )}
      {!isSold && (
        <ContributionDrawer
          key={session}
          open={open}
          onOpenChange={setOpen}
          carId={carId}
          editing={editing}
          company={company}
          investors={investors}
          names={names}
        />
      )}
    </Section>
  );
}

function ContributionDrawer({
  open,
  onOpenChange,
  carId,
  editing,
  company,
  investors,
  names,
}: CarParties & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  carId: string;
  editing: CarContribution | null;
}) {
  const [partyId, setPartyId] = useState(company.id);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [date, setDate] = useState(() => todayIST());
  const [submitted, setSubmitted] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });
  // An all-cash row starts empty, so it follows the amount.
  const [split, setSplit] = useState(() =>
    Number(editing?.bank_amount) > 0 ? splitFrom(editing?.cash_amount, editing?.bank_amount) : EMPTY_SPLIT,
  );
  // Only a new entry is checked here: an edit already holds part of the investor's money.
  const available = editing ? undefined : investors.find((inv) => inv.party_id === partyId);
  const amountMessage = amountError(amount);
  const splitMessage = splitError(split, amount, available);

  async function submit() {
    setSubmitted(true);
    if (amountMessage || (!editing && !date)) return;
    if (splitMessage) return;
    // On an edit, an emptied split means all cash, not "keep the stored one".
    const money = splitValues(editing ? editSplit(split, amount) : split);
    await run(() =>
      editing
        ? updateCarContribution({ id: editing.id, amount, ...money })
        : addCarContribution({ car_id: carId, party_id: partyId, amount, date, ...money }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "Edit contribution" : "Add contribution"}
      description={editing ? `${names.get(editing.party_id)}, ${formatDate(editing.date)}` : undefined}
      submitLabel={editing ? "Save changes" : "Save contribution"}
      pending={pending}
      // The split is often scrolled out of view, so its error is also shown by the button.
      error={(submitted && !amountMessage ? splitMessage : null) ?? error}
      onSubmit={submit}
    >
      {!editing && (
        <PartyField
          label="Party"
          value={partyId}
          onChange={(next) => {
            setPartyId(next);
            setSplit(EMPTY_SPLIT);
          }}
          company={company}
          investors={investors}
        />
      )}
      <MoneyField
        label="Amount"
        value={amount}
        error={submitted ? amountMessage : undefined}
        onChange={(e) => setAmount(e.target.value)}
      />
      {!editing && (
        <DateField
          label="Date"
          value={date}
          error={submitted && !date ? "Choose a date" : undefined}
          onChange={(e) => setDate(e.target.value)}
        />
      )}
      <CashBankSplit total={amount} value={split} onChange={setSplit} available={available} />
    </FormDrawer>
  );
}
