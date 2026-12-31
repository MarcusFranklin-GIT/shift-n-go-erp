"use client";

import { useState } from "react";
import { Alert } from "@/components/app/alert";
import { FormActions } from "@/components/app/form-actions";
import { DateField, MoneyField, TextAreaField, TextField } from "@/components/app/form-field";
import { SelectField } from "@/components/app/select-field";
import { useAction } from "@/components/app/use-action";
import { splitError, CashBankSplit, splitFrom, splitValues } from "@/components/cash-bank-split";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { formatINR } from "@/lib/format";
import { createExpense, updateExpense } from "@/server/office-expenses/actions";
import type { OfficeExpense, OfficeExpenseTemplate } from "@/lib/types";

export function ExpenseForm({
  item,
  expenses,
  templates,
  onDone,
}: {
  item: OfficeExpense | null;
  expenses: OfficeExpense[];
  templates: OfficeExpenseTemplate[];
  onDone: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [dueOn, setDueOn] = useState(item?.due_on ?? todayIST());
  const [paidTo, setPaidTo] = useState(item?.paid_to ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [templateId, setTemplateId] = useState("none");
  const [split, setSplit] = useState(splitFrom(item?.cash_amount, item?.bank_amount));
  const [errors, setErrors] = useState<{ name?: string; amount?: string; template?: string }>({});
  const { run, pending, error } = useAction({ onSuccess: onDone });

  function applyTemplate(id: string) {
    setTemplateId(id);
    const template = templates.find((t) => t.id === id);
    if (template) {
      setName(template.name);
      setAmount(String(template.amount));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = positiveRupees(amount);
    const trimmed = name.trim();
    // One row per template per month.
    const taken =
      templateId !== "none" &&
      expenses.some((x) => x.template_id === templateId && x.due_on.slice(0, 7) === dueOn.slice(0, 7));
    setErrors({
      name: trimmed ? undefined : "Enter the purpose.",
      amount: value ? undefined : AMOUNT_ERROR,
      template: taken ? "This template already has an expense in that month. Edit that one instead." : undefined,
    });
    if (!value || !trimmed || taken) return;
    if (item?.paid && splitError(split, amount)) return;

    const row = {
      name: trimmed,
      amount: value,
      due_on: dueOn,
      paid_to: paidTo.trim() || null,
      description: description.trim() || null,
    };
    await run(() =>
      item
        ? updateExpense({ ...row, id: item.id, ...(item.paid && splitValues(split)) })
        : createExpense({ ...row, template_id: templateId === "none" ? null : templateId }),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {!item && templates.length > 0 && (
        <SelectField
          label="Template (optional)"
          error={errors.template}
          options={[
            { value: "none", label: "None" },
            ...templates.map((t) => ({ value: t.id, label: `${t.name} (${formatINR(t.amount)})` })),
          ]}
          value={templateId}
          onValueChange={applyTemplate}
        />
      )}
      <TextField label="Purpose" value={name} error={errors.name} onChange={(e) => setName(e.target.value)} required />
      <MoneyField
        label="Amount"
        value={amount}
        error={errors.amount}
        onChange={(e) => setAmount(e.target.value)}
        required
      />
      {item?.paid && <CashBankSplit total={amount} value={split} onChange={setSplit} />}
      <DateField label="Due on" value={dueOn} onChange={(e) => setDueOn(e.target.value)} required />
      <TextField label="Paid to (optional)" value={paidTo} onChange={(e) => setPaidTo(e.target.value)} />
      <TextAreaField
        label="Description (optional)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
      />
      <FormActions submitLabel={item ? "Save changes" : "Add expense"} pending={pending} onCancel={onDone} />
    </form>
  );
}
