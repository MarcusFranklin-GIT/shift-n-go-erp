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
import { SelectField } from "@/components/app/select-field";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { splitError, CashBankSplit, splitFrom, splitValues } from "@/components/cash-bank-split";
import { Button } from "@/components/ui/button";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Commission, CommissionKind } from "@/lib/types";

const KIND_LABELS: Record<CommissionKind, string> = {
  car_deal_buyer: "Car deal (buyer)",
  car_deal_seller: "Car deal (seller)",
  loan: "Loan",
};

const KIND_OPTIONS = Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label }));

export function CommissionsList({ commissions, total }: { commissions: Commission[]; total: number }) {
  const form = useDialog<Commission>();
  const deleting = useDialog<Commission>();
  const { run } = useAction();

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Commissions"
        className="pb-0"
        actions={
          <Button className="h-11 px-4" onClick={() => form.show()}>
            Add commission
          </Button>
        }
      />
      <StatCard label="Total received" value={<Money amount={total} />} />

      <DataTable
        label="Commissions"
        rows={commissions}
        getRowKey={(c) => c.id}
        emptyMessage="No commissions yet. Add one when you receive it."
        columns={[
          { key: "date", header: "Date", mobile: "subtitle", cell: (c) => formatDate(c.received_on) },
          {
            key: "type",
            header: "Type",
            mobile: "title",
            cell: (c) => <ToneBadge>{KIND_LABELS[c.kind]}</ToneBadge>,
          },
          { key: "description", header: "Description", cell: (c) => c.description ?? "—" },
          {
            key: "amount",
            header: "Amount",
            align: "right",
            mobile: "value",
            cell: (c) => <Money amount={c.amount} />,
          },
        ]}
        rowActions={(c) => (
          <>
            <Button variant="outline" className="h-11 lg:h-8" onClick={() => form.show(c)}>
              Edit
            </Button>
            <Button variant="destructive" className="h-11 lg:h-8" onClick={() => deleting.show(c)}>
              Delete
            </Button>
          </>
        )}
      />

      <Drawer
        open={form.open}
        onOpenChange={form.onOpenChange}
        title={form.item ? "Edit commission" : "Add commission"}
      >
        <CommissionForm key={form.item?.id ?? "new"} item={form.item} onDone={form.close} />
      </Drawer>

      <ConfirmDialog
        open={deleting.open}
        onOpenChange={deleting.onOpenChange}
        tone="danger"
        title="Delete commission?"
        description={
          deleting.item &&
          `${KIND_LABELS[deleting.item.kind]}, ${formatINR(deleting.item.amount)}, received ${formatDate(deleting.item.received_on)}. It will be removed from the total.`
        }
        confirmLabel="Delete commission"
        onConfirm={() =>
          run(() =>
            createClient()
              .from("commissions")
              .update({ deleted_at: new Date().toISOString() })
              .eq("id", deleting.item!.id),
          )
        }
      />
    </div>
  );
}

function CommissionForm({ item, onDone }: { item: Commission | null; onDone: () => void }) {
  const [kind, setKind] = useState<string>(item?.kind ?? "car_deal_buyer");
  const [description, setDescription] = useState(item?.description ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [receivedOn, setReceivedOn] = useState(item?.received_on ?? todayIST());
  const [amountError, setAmountError] = useState<string>();
  const [split, setSplit] = useState(splitFrom(item?.cash_amount, item?.bank_amount));
  const { run, pending, error } = useAction({ onSuccess: onDone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = positiveRupees(amount);
    setAmountError(value ? undefined : AMOUNT_ERROR);
    if (!value || splitError(split, amount)) return;

    const { cash, bank } = splitValues(split);
    const row = {
      cash_amount: cash,
      bank_amount: bank,
      kind,
      description: description.trim() || null,
      amount: value,
      received_on: receivedOn,
    };
    const table = createClient().from("commissions");
    await run(() =>
      item
        ? table.update({ ...row, updated_at: new Date().toISOString() }).eq("id", item.id)
        : table.insert(row),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <SelectField label="Type" options={KIND_OPTIONS} value={kind} onValueChange={setKind} />
      <TextField label="Description" value={description} onChange={(e) => setDescription(e.target.value)} />
      <MoneyField
        label="Amount"
        value={amount}
        error={amountError}
        onChange={(e) => setAmount(e.target.value)}
        required
      />
      <CashBankSplit total={amount} value={split} onChange={setSplit} />
      <DateField label="Received on" value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} required />
      <FormActions submitLabel={item ? "Save changes" : "Add commission"} pending={pending} onCancel={onDone} />
    </form>
  );
}
