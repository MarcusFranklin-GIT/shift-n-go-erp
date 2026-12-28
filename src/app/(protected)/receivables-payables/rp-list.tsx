"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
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
import { splitError, CashBankSplit, SplitConfirmForm, splitFrom, splitValues } from "@/components/cash-bank-split";
import { Button } from "@/components/ui/button";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import type { HoldingCharge, ReceivablePayable, RPDirection } from "@/lib/types";
import { reopenHoldingCharge } from "@/server/holding-charges/actions";
import {
  createEntry,
  deleteEntry,
  reopenEntry,
  settleEntry,
  updateEntry,
} from "@/server/receivables-payables/actions";
import { ReceiveHoldingDrawer } from "./receive-holding-drawer";

type Action = { kind: "unsettle" | "delete"; entry: ReceivablePayable };

const ACTIONS = {
  unsettle: { title: "Reopen entry?", label: "Reopen entry", effect: "It goes back into the open total." },
  delete: { title: "Delete entry?", label: "Delete entry", effect: "It is removed from this list and the totals." },
};

function HoldingBadge({ charge }: { charge: HoldingCharge }) {
  if (charge.received_on) {
    return (
      // Wraps, so a long name does not squeeze the phone card.
      <ToneBadge className="max-w-40 text-right whitespace-normal">
        Received {formatDate(charge.received_on)} by {charge.received_by}
      </ToneBadge>
    );
  }
  return (
    <ToneBadge tone={charge.sold_on ? "info" : "neutral"}>
      {charge.sold_on ? "Ready to receive" : "Waiting for sale"}
    </ToneBadge>
  );
}

export function RPList({
  entries,
  charges,
  totalReceivable,
  totalPayable,
}: {
  entries: ReceivablePayable[];
  /** Entries with a car_id are these; they change on the car's page. */
  charges: HoldingCharge[];
  totalReceivable: number;
  totalPayable: number;
}) {
  const form = useDialog<ReceivablePayable>();
  const confirming = useDialog<Action>();
  const settling = useDialog<ReceivablePayable>();
  const router = useRouter();
  const { run } = useAction();
  const receiving = useDialog<HoldingCharge>();
  const reopening = useDialog<HoldingCharge>();
  // A new key per opening, so the drawer starts empty.
  const [opening, setOpening] = useState(0);
  const chargeById = new Map(charges.map((c) => [c.id, c]));
  const today = todayIST();
  const overdue = (r: ReceivablePayable) => !r.settled && !!r.due_on && r.due_on < today;

  function apply({ kind, entry }: Action) {
    const write = kind === "delete" ? deleteEntry : reopenEntry;
    return run(() => write({ id: entry.id }));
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
          {
            key: "description",
            header: "Description",
            mobile: "subtitle",
            cell: (r) =>
              r.car_id ? (
                <Link
                  href={`/cars/${r.car_id}`}
                  className="inline-flex min-h-11 items-center underline underline-offset-4 lg:min-h-0"
                >
                  {r.description ?? "View car"}
                </Link>
              ) : (
                (r.description ?? "—")
              ),
          },
          { key: "due", header: "Due", cell: (r) => (r.due_on ? formatDate(r.due_on) : "—") },
          { key: "amount", header: "Amount", align: "right", mobile: "value", cell: (r) => <Money amount={r.amount} /> },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (r) => {
              const charge = chargeById.get(r.id);
              if (charge) return <HoldingBadge charge={charge} />;
              return r.settled ? (
                <ToneBadge>Settled {r.settled_on ? formatDate(r.settled_on) : ""}</ToneBadge>
              ) : (
                <ToneBadge tone={overdue(r) ? "warning" : "info"}>{overdue(r) ? "Overdue" : "Open"}</ToneBadge>
              );
            },
          },
        ]}
        rowActions={(r) => {
          if (r.car_id) {
            const charge = chargeById.get(r.id);
            if (!charge || (!charge.received_on && !charge.sold_on)) return null;
            return (
              <Button
                variant="outline"
                className="h-11 lg:h-8"
                onClick={() => {
                  if (charge.received_on) return reopening.show(charge);
                  setOpening(opening + 1);
                  receiving.show(charge);
                }}
              >
                {charge.received_on ? "Reopen" : "Mark received"}
              </Button>
            );
          }
          return (
            <>
              <Button
                variant="outline"
                className="h-11 lg:h-8"
                onClick={() => (r.settled ? confirming.show({ kind: "unsettle", entry: r }) : settling.show(r))}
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
          );
        }}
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
        <StatCard icon={ArrowDownLeft} label="To receive" value={<Money amount={totalReceivable} />} />
        <StatCard icon={ArrowUpRight} label="To pay" value={<Money amount={totalPayable} />} />
      </div>

      {table("Receivables", "receivable")}
      {table("Payables", "payable")}

      <Drawer open={form.open} onOpenChange={form.onOpenChange} title={form.item ? "Edit entry" : "Add entry"}>
        <RPForm key={form.item?.id ?? "new"} item={form.item} onDone={form.close} />
      </Drawer>

      <Drawer
        open={settling.open}
        onOpenChange={settling.onOpenChange}
        title="Mark as settled"
        description={
          settling.item &&
          `${settling.item.direction === "receivable" ? "To receive from" : "To pay"} ${settling.item.counterparty}, recorded as settled today.`
        }
      >
        {settling.item && (
          <SplitConfirmForm
            key={settling.item.id}
            total={String(settling.item.amount)}
            action="Mark settled"
            onDone={() => {
              settling.close();
              router.refresh();
            }}
            write={({ cash, bank }) => settleEntry({ id: settling.item!.id, cash, bank })}
          />
        )}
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

      {receiving.item && (
        <ReceiveHoldingDrawer
          key={opening}
          charge={receiving.item}
          open={receiving.open}
          onOpenChange={receiving.onOpenChange}
        />
      )}

      <ConfirmDialog
        open={reopening.open}
        onOpenChange={reopening.onOpenChange}
        title="Reopen holding charge?"
        description={
          reopening.item &&
          `${formatINR(reopening.item.amount)} is taken out of ${reopening.item.received_by}'s capital and shows as to receive again.`
        }
        confirmLabel={
          reopening.item
            ? `Take ${formatINR(reopening.item.amount)} out of ${reopening.item.received_by}'s capital`
            : "Confirm"
        }
        onConfirm={() => run(() => reopenHoldingCharge({ id: reopening.item!.id }))}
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
  const [split, setSplit] = useState(splitFrom(item?.cash_amount, item?.bank_amount));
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
    if (item?.settled && splitError(split, amount)) return;

    const row = {
      direction: direction as RPDirection,
      counterparty: name,
      description: description.trim() || null,
      amount: value,
      due_on: dueOn || null,
    };
    const { cash, bank } = splitValues(split);
    await run(() =>
      item
        ? updateEntry({ ...row, id: item.id, ...(item.settled && { cash, bank }) })
        : createEntry(row),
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
      {item?.settled && <CashBankSplit total={amount} value={split} onChange={setSplit} />}
      <DateField label="Due on (optional)" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
      <FormActions submitLabel={item ? "Save changes" : "Add entry"} pending={pending} onCancel={onDone} />
    </form>
  );
}
