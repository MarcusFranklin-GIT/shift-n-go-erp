"use client";

import { useState } from "react";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { FormActions } from "@/components/app/form-actions";
import { MoneyField, TextField } from "@/components/app/form-field";
import { ListCard } from "@/components/app/list-card";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/section";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { Button } from "@/components/ui/button";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/amount";
import { createClient } from "@/lib/supabase/client";
import type { OfficeExpenseTemplate } from "@/lib/types";

export function TemplateManager({ templates }: { templates: OfficeExpenseTemplate[] }) {
  const [editing, setEditing] = useState<OfficeExpenseTemplate | null>(null);
  const [formKey, setFormKey] = useState(0);
  const deleting = useDialog<OfficeExpenseTemplate>();
  const toggle = useAction();
  const remove = useAction();

  function resetForm(next: OfficeExpenseTemplate | null) {
    setEditing(next);
    setFormKey((key) => key + 1);
  }

  return (
    <div className="flex flex-col gap-6">
      {toggle.error && <Alert tone="danger">{toggle.error}</Alert>}

      {templates.length === 0 ? (
        <EmptyState message="No templates yet. Add rent or salaries below." />
      ) : (
        <ul className="flex flex-col gap-2">
          {templates.map((t) => (
            <li key={t.id}>
              <ListCard
                title={t.name}
                subtitle={`Day ${t.day_of_month} of each month`}
                value={<Money amount={t.amount} />}
                badge={<ToneBadge tone={t.active ? "success" : "neutral"}>{t.active ? "Active" : "Disabled"}</ToneBadge>}
                actions={
                  <>
                    <Button variant="outline" className="h-11" onClick={() => resetForm(t)}>
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      className="h-11"
                      disabled={toggle.pending}
                      onClick={() =>
                        toggle.run(() =>
                          createClient()
                            .from("office_expense_templates")
                            .update({ active: !t.active, updated_at: new Date().toISOString() })
                            .eq("id", t.id),
                        )
                      }
                    >
                      {t.active ? "Disable" : "Enable"}
                    </Button>
                    <Button variant="destructive" className="h-11" onClick={() => deleting.show(t)}>
                      Delete
                    </Button>
                  </>
                }
              />
            </li>
          ))}
        </ul>
      )}

      <Section title={editing ? `Edit ${editing.name}` : "Add template"}>
        <TemplateForm key={formKey} item={editing} onDone={() => resetForm(null)} />
      </Section>

      <ConfirmDialog
        open={deleting.open}
        onOpenChange={deleting.onOpenChange}
        tone="danger"
        title="Delete template?"
        description={
          deleting.item &&
          `${deleting.item.name} will stop creating monthly expenses. Expenses already created stay.`
        }
        confirmLabel="Delete template"
        onConfirm={async () => {
          const id = deleting.item!.id;
          const message = await remove.run(() =>
            createClient()
              .from("office_expense_templates")
              .update({ deleted_at: new Date().toISOString(), active: false })
              .eq("id", id),
          );
          if (message === null && editing?.id === id) resetForm(null);
          return message;
        }}
      />
    </div>
  );
}

function TemplateForm({ item, onDone }: { item: OfficeExpenseTemplate | null; onDone: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [day, setDay] = useState(item ? String(item.day_of_month) : "1");
  const [errors, setErrors] = useState<{ name?: string; amount?: string; day?: string }>({});
  const { run, pending, error } = useAction({ onSuccess: onDone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = positiveRupees(amount);
    const trimmed = name.trim();
    const dayOfMonth = /^\d{1,2}$/.test(day.trim()) ? Number(day) : 0;
    const validDay = dayOfMonth >= 1 && dayOfMonth <= 31;
    setErrors({
      name: trimmed ? undefined : "Enter a name.",
      amount: value ? undefined : AMOUNT_ERROR,
      day: validDay ? undefined : "Enter a day from 1 to 31.",
    });
    if (!value || !trimmed || !validDay) return;

    const row = { name: trimmed, amount: value, day_of_month: dayOfMonth };
    const table = createClient().from("office_expense_templates");
    await run(() =>
      item
        ? table.update({ ...row, updated_at: new Date().toISOString() }).eq("id", item.id)
        : table.insert(row),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <TextField label="Name" value={name} error={errors.name} onChange={(e) => setName(e.target.value)} required />
      <MoneyField
        label="Amount"
        value={amount}
        error={errors.amount}
        onChange={(e) => setAmount(e.target.value)}
        required
      />
      <TextField
        label="Day of month"
        inputMode="numeric"
        value={day}
        error={errors.day}
        hint="Shorter months use their last day."
        onChange={(e) => setDay(e.target.value)}
        required
      />
      <FormActions
        submitLabel={item ? "Save template" : "Add template"}
        pending={pending}
        onCancel={item ? onDone : undefined}
        cancelLabel="Cancel edit"
      />
    </form>
  );
}
