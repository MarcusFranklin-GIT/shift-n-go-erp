"use client";

import { useState } from "react";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable } from "@/components/app/data-table";
import { Drawer } from "@/components/app/drawer";
import { FormActions } from "@/components/app/form-actions";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { SelectField } from "@/components/app/select-field";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { Button } from "@/components/ui/button";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/amount";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { ReceivablePayable, RPDirection } from "@/lib/types";

type Action = { kind: "settle" | "unsettle" | "delete"; entry: ReceivablePayable };

const ACTIONS = {
  settle: { title: "Mark as settled?", label: "Mark settled", effect: "It is recorded as settled today and leaves the open total." },
  unsettle: { title: "Reopen entry?", label: "Reopen entry", effect: "It goes back into the open total." },
  delete: { title: "Delete entry?", label: "Delete entry", effect: "It is removed from this list and the totals." },
};

export function RPList({
  entries,
  totalReceivable,
  totalPayable,
}: {
  entries: ReceivablePayable[];
  totalReceivable: number;
  totalPayable: number;
}) {
  const form = useDialog<ReceivablePayable>();
  const confirming = useDialog<Action>();
  const { run } = useAction();
  const today = todayIST();
  const overdue = (r: ReceivablePayable) => !r.settled && !!r.due_on && r.due_on < today;

  function apply({ kind, entry }: Action) {
    const now = new Date().toISOString();
    const patch =
      kind === "delete"
        ? { deleted_at: now }
        : kind === "settle"
          ? { settled: true, settled_on: todayIST(), updated_at: now }
          : { settled: false, settled_on: null, updated_at: now };
    return run(() => createClient().from("receivables_payables").update(patch).eq("id", entry.id));
  }

  const table = (title: string, direction: RPDirection) => (
    <Section title={title}>
      <DataTable
        label={title}
        rows={entries.filter((r) => r.direction === direction)}
        getRowKey={(r) => r.id}
        rowTone={(r) => (overdue(r) ? "warning" : "neutral")}
        emptyMessage={direction === "receivable" ? "Nothing to receive." : "Nothing to pay."}
        columns={[
          { key: "who", header: "Counterparty", cell: (r) => r.counterparty },
          { key: "description", header: "Description", mobile: "subtitle", cell: (r) => r.description ?? "—" },
          { key: "due", header: "Due", cell: (r) => (r.due_on ? formatDate(r.due_on) : "—") },
          { key: "amount", header: "Amount", align: "right", mobile: "value", cell: (r) => <Money amount={r.amount} /> },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (r) =>
              r.settled ? (
                <ToneBadge>Settled {r.settled_on ? formatDate(r.settled_on) : ""}</ToneBadge>
              ) : (
                <ToneBadge tone={overdue(r) ? "warning" : "info"}>{overdue(r) ? "Overdue" : "Open"}</ToneBadge>
              ),
          },
        ]}
        rowActions={(r) => (
          <>
            <Button
              variant="outline"
              className="h-11 lg:h-8"
              onClick={() => confirming.show({ kind: r.settled ? "unsettle" : "settle", entry: r })}
            >
              {r.settled ? "Reopen" : "Mark settled"}
            </Button>
            <Button variant="outline" className="h-11 lg:h-8" onClick={() => form.show(r)}>
              Edit
            </Button>
            <Button
              variant="destructive"
              className="h-11 lg:h-8"
              onClick={() => confirming.show({ kind: "delete", entry: r })}
            >
              Delete
            </Button>
          </>
        )}
      />
    </Section>
  );

  const action = confirming.item;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Receivables and payables"
        className="pb-0"
        actions={
          <Button className="h-11 px-4" onClick={() => form.show()}>
            Add entry
          </Button>
        }
      />
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="To receive" value={<Money amount={totalReceivable} />} />
        <StatCard label="To pay" value={<Money amount={totalPayable} />} />
      </div>

      {table("Receivables", "receivable")}
      {table("Payables", "payable")}

      <Drawer open={form.open} onOpenChange={form.onOpenChange} title={form.item ? "Edit entry" : "Add entry"}>
        <RPForm key={form.item?.id ?? "new"} item={form.item} onDone={form.close} />
      </Drawer>

      <ConfirmDialog
        open={confirming.open}
        onOpenChange={confirming.onOpenChange}
        tone={action?.kind === "delete" ? "danger" : "primary"}
        title={action && ACTIONS[action.kind].title}
        description={
          action &&
          `${action.entry.direction === "receivable" ? "To receive from" : "To pay"} ${action.entry.counterparty}: ${formatINR(action.entry.amount)}. ${ACTIONS[action.kind].effect}`
        }
        confirmLabel={action ? ACTIONS[action.kind].label : "Confirm"}
        onConfirm={() => apply(action!)}
      />
    </div>
  );
}

function RPForm({ item, onDone }: { item: ReceivablePayable | null; onDone: () => void }) {
  const [direction, setDirection] = useState<string>(item?.direction ?? "receivable");
  const [counterparty, setCounterparty] = useState(item?.counterparty ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [dueOn, setDueOn] = useState(item?.due_on ?? "");
  const [errors, setErrors] = useState<{ counterparty?: string; amount?: string }>({});
  const { run, pending, error } = useAction({ onSuccess: onDone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = positiveRupees(amount);
    const name = counterparty.trim();
    setErrors({
      counterparty: name ? undefined : "Enter a name.",
      amount: value ? undefined : AMOUNT_ERROR,
    });
    if (!value || !name) return;

    const row = {
      direction,
      counterparty: name,
      description: description.trim() || null,
      amount: value,
      due_on: dueOn || null,
    };
    const table = createClient().from("receivables_payables");
    await run(() =>
      item
        ? table.update({ ...row, updated_at: new Date().toISOString() }).eq("id", item.id)
        : table.insert(row),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <SelectField
        label="Direction"
        options={[
          { value: "receivable", label: "Receivable (owed to us)" },
          { value: "payable", label: "Payable (we owe)" },
        ]}
        value={direction}
        onValueChange={setDirection}
      />
      <TextField
        label="Counterparty"
        value={counterparty}
        error={errors.counterparty}
        onChange={(e) => setCounterparty(e.target.value)}
        required
      />
      <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
      <MoneyField
        label="Amount"
        value={amount}
        error={errors.amount}
        onChange={(e) => setAmount(e.target.value)}
        required
      />
      <DateField label="Due on (optional)" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
      <FormActions submitLabel={item ? "Save changes" : "Add entry"} pending={pending} onCancel={onDone} />
    </form>
  );
}
