"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { CarExpense } from "@/lib/types";
import { formatDate, formatINR } from "@/lib/format";
import { amountError } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { addCarExpense, removeCarExpense, updateCarExpense } from "@/server/cars/actions";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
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

export function ExpensesSection({
  carId,
  expenses,
  isSold,
  company,
  investors,
  names,
}: CarParties & { carId: string; expenses: CarExpense[]; isSold: boolean }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const [editing, setEditing] = useState<CarExpense | null>(null);
  const { run } = useAction();

  function openForm(row: CarExpense | null) {
    setEditing(row);
    setSession(session + 1);
    setOpen(true);
  }

  return (
    <Section
      title="Expenses"
      action={
        !isSold && (
          <Button variant="outline" className="h-11" onClick={() => openForm(null)}>
            <Plus />
            Add expense
          </Button>
        )
      }
    >
      {expenses.length === 0 ? (
        <EmptyState message="No expenses yet." />
      ) : (
        <div className="flex flex-col gap-2">
          {expenses.map((row) => {
            const party = names.get(row.paid_by_party_id) ?? "—";
            return (
              <ListCard
                key={row.id}
                title={row.category}
                subtitle={`${party} · ${formatDate(row.date)}`}
                meta={row.note}
                value={<Money amount={row.amount} />}
                actions={
                  !isSold && (
                    <RowActions
                      name={`${formatINR(row.amount)} ${row.category} expense`}
                      onEdit={() => openForm(row)}
                      removeDescription={`${formatINR(row.amount)} paid by ${party} will no longer count in this car's cost.`}
                      onRemove={() =>
                        run(() => removeCarExpense({ id: row.id }))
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
        <ExpenseDrawer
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

function ExpenseDrawer({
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
  editing: CarExpense | null;
}) {
  const [paidBy, setPaidBy] = useState(company.id);
  const [category, setCategory] = useState(editing?.category ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [date, setDate] = useState(() => todayIST());
  const [note, setNote] = useState(editing?.note ?? "");
  const [submitted, setSubmitted] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });
  // An all-cash row starts empty, so it follows the amount.
  const [split, setSplit] = useState(() =>
    Number(editing?.bank_amount) > 0 ? splitFrom(editing?.cash_amount, editing?.bank_amount) : EMPTY_SPLIT,
  );
  // Only a new entry is checked here: an edit already holds part of the investor's money.
  const available = editing ? undefined : investors.find((inv) => inv.party_id === paidBy);
  const amountMessage = amountError(amount);
  const splitMessage = splitError(split, amount, available);

  async function submit() {
    setSubmitted(true);
    if (amountMessage || !category.trim() || (!editing && !date)) return;
    if (splitMessage) return;
    // On an edit, an emptied split means all cash, not "keep the stored one".
    const money = splitValues(editing ? editSplit(split, amount) : split);
    await run(() =>
      editing
        ? updateCarExpense({
            id: editing.id,
            amount,
            category: category.trim(),
            note: note.trim() || null,
            ...money,
          })
        : addCarExpense({
            car_id: carId,
            paid_by_party_id: paidBy,
            category: category.trim(),
            amount,
            date,
            note: note.trim() || null,
            ...money,
          }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "Edit expense" : "Add expense"}
      description={
        editing ? `${names.get(editing.paid_by_party_id)}, ${formatDate(editing.date)}` : undefined
      }
      submitLabel={editing ? "Save changes" : "Save expense"}
      pending={pending}
      // The split is often scrolled out of view, so its error is also shown by the button.
      error={(submitted && !amountMessage ? splitMessage : null) ?? error}
      onSubmit={submit}
    >
      <TextField
        label="Category"
        placeholder="e.g. Repairs, transport, RTO"
        value={category}
        error={submitted && !category.trim() ? "Enter a category" : undefined}
        onChange={(e) => setCategory(e.target.value)}
      />
      {!editing && (
        <PartyField
          label="Paid by"
          value={paidBy}
          onChange={(next) => {
            setPaidBy(next);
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
      <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      <CashBankSplit total={amount} value={split} onChange={setSplit} available={available} />
    </FormDrawer>
  );
}
