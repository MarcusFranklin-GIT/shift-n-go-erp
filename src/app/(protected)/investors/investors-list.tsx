"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { createInvestor } from "@/server/investors/actions";
import type { InvestorPosition, InvestorTotals } from "@/lib/types";
import { toRupeeString } from "@/lib/format";
import { amountError, toPaise } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { Button } from "@/components/ui/button";
import {
  CashBankSplit,
  EMPTY_SPLIT,
  splitError,
  splitValues,
  type Split,
} from "@/components/cash-bank-split";
import { DataTable } from "@/components/app/data-table";
import { FormDrawer } from "@/components/app/form-drawer";
import { MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { PercentBadge } from "@/components/app/percent-badge";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";

export function InvestorsList({
  positions,
  totals,
}: {
  positions: InvestorPosition[];
  totals: InvestorTotals;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);
  const netTone = Number(totals.net_return) >= 0 ? "success" : "danger";

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Investors"
        actions={
          <Button
            className="h-11"
            onClick={() => {
              setSession(session + 1);
              setOpen(true);
            }}
          >
            <Plus />
            Add investor
          </Button>
        }
      />

      {positions.length > 0 && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard
            label="Total deposited"
            value={<Money amount={totals.deposited} />}
          />
          <StatCard
            label="Net return"
            tone={netTone}
            value={<Money amount={totals.net_return} sign />}
            badge={<PercentBadge value={totals.net_return} base={totals.deposited} tone={netTone} />}
          />
          <StatCard
            label="Total profit"
            tone="success"
            value={<Money amount={totals.profit} />}
            badge={<PercentBadge value={totals.profit} base={totals.deposited} tone="success" />}
          />
          <StatCard
            label="Total loss"
            tone="danger"
            value={<Money amount={totals.loss} />}
            badge={<PercentBadge value={totals.loss} base={totals.deposited} tone="danger" />}
          />
        </div>
      )}

      <DataTable
        label="Investors"
        rows={positions}
        getRowKey={(row) => row.party_id}
        rowHref={(row) => `/investors/${row.party_id}`}
        emptyMessage="No investors yet. Add your first investor to get started."
        columns={[
          { key: "name", header: "Investor", cell: (row) => row.party_name },
          {
            key: "flag",
            header: "Status",
            mobile: "badge",
            cell: (row) =>
              Number(row.free_balance) < 0 && <ToneBadge tone="warning">Negative balance</ToneBadge>,
          },
          {
            key: "profit",
            header: "Profit",
            align: "right",
            cell: (row) => (
              <>
                <Money amount={row.profit} />
                <PercentBadge value={row.profit} base={row.deposited} tone="success" className="ml-1" />
              </>
            ),
          },
          {
            key: "loss",
            header: "Loss",
            align: "right",
            cell: (row) => (
              <>
                <Money amount={row.loss} />
                <PercentBadge value={row.loss} base={row.deposited} tone="danger" className="ml-1" />
              </>
            ),
          },
          {
            key: "cash",
            header: "Cash available",
            align: "right",
            cell: (row) => <Money amount={row.cash} />,
          },
          {
            key: "bank",
            header: "Bank available",
            align: "right",
            cell: (row) => <Money amount={row.bank} />,
          },
          {
            key: "free",
            header: "Free balance",
            align: "right",
            cell: (row) => <Money amount={row.free_balance} />,
          },
          {
            key: "in_cars",
            header: "In cars",
            align: "right",
            cell: (row) => <Money amount={row.in_cars} />,
          },
          {
            key: "total",
            header: "Total capital",
            align: "right",
            mobile: "value",
            cell: (row) => <Money amount={row.total_capital} />,
          },
        ]}
      />

      <AddInvestorDrawer key={session} open={open} onOpenChange={setOpen} />
    </div>
  );
}

function AddInvestorDrawer({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [initial, setInitial] = useState("");
  const [split, setSplit] = useState<Split>(EMPTY_SPLIT);
  const [submitted, setSubmitted] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });
  // Blank or zero means no opening deposit.
  const initialValue = initial.trim() === "" ? "0" : toRupeeString(initial);
  const initialError = initialValue === null ? amountError(initial) : undefined;
  const hasInitial = initialValue !== null && toPaise(initialValue) > 0;
  const splitMessage = hasInitial ? splitError(split, initialValue) : undefined;

  async function submit() {
    setSubmitted(true);
    if (!name.trim() || initialError) return;
    if (splitMessage) return;
    await run(() =>
      createInvestor({
        name,
        phone,
        notes,
        initial: initialValue ?? "",
        date: todayIST(),
        ...splitValues(hasInitial ? split : EMPTY_SPLIT),
      }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="New investor"
      submitLabel="Save investor"
      pending={pending}
      // The split is often scrolled out of view, so its error is also shown by the button.
      error={(submitted ? splitMessage : null) ?? error}
      onSubmit={submit}
    >
      <TextField
        label="Name"
        value={name}
        error={submitted && !name.trim() ? "Enter a name" : undefined}
        onChange={(e) => setName(e.target.value)}
      />
      <TextField label="Phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <TextField label="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <MoneyField
        label="Initial investment"
        placeholder="0"
        value={initial}
        error={submitted ? initialError : undefined}
        onChange={(e) => setInitial(e.target.value)}
      />
      {hasInitial && <CashBankSplit total={initialValue} value={split} onChange={setSplit} />}
    </FormDrawer>
  );
}
