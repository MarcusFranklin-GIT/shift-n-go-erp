"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { InvestorPosition } from "@/lib/types";
import { toRupeeString } from "@/lib/format";
import { amountError } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/app/data-table";
import { FormDrawer } from "@/components/app/form-drawer";
import { MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";

function pct(value: number, base: number): string | null {
  return base > 0 ? `${(value / base * 100).toFixed(1)}%` : null;
}

export function InvestorsList({ positions }: { positions: InvestorPosition[] }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);

  const totals = positions.reduce(
    (acc, p) => ({
      deposited: acc.deposited + Number(p.deposited),
      withdrawn: acc.withdrawn + Number(p.withdrawn),
      profit: acc.profit + Number(p.profit),
      loss: acc.loss + Number(p.loss),
    }),
    { deposited: 0, withdrawn: 0, profit: 0, loss: 0 },
  );
  const netReturn = totals.profit - totals.loss;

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
            tone={netReturn >= 0 ? "success" : "danger"}
            value={<Money amount={netReturn} sign />}
            sub={pct(netReturn, totals.deposited)}
          />
          <StatCard
            label="Total profit"
            tone="success"
            value={<Money amount={totals.profit} />}
            sub={pct(totals.profit, totals.deposited)}
          />
          <StatCard
            label="Total loss"
            tone="danger"
            value={<Money amount={totals.loss} />}
            sub={pct(totals.loss, totals.deposited)}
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
            cell: (row) => {
              const p = pct(Number(row.profit), Number(row.deposited));
              return (
                <>
                  <Money amount={row.profit} />
                  {p && <span className="ml-1 text-xs text-muted-foreground">{p}</span>}
                </>
              );
            },
          },
          {
            key: "loss",
            header: "Loss",
            align: "right",
            cell: (row) => {
              const p = pct(Number(row.loss), Number(row.deposited));
              return (
                <>
                  <Money amount={row.loss} />
                  {p && <span className="ml-1 text-xs text-muted-foreground">{p}</span>}
                </>
              );
            },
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
            key: "net",
            header: "Net value",
            align: "right",
            mobile: "value",
            cell: (row) => <Money amount={row.net_value} />,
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
  const [submitted, setSubmitted] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });
  // Blank or zero means no opening deposit.
  const initialValue = initial.trim() === "" ? "0" : toRupeeString(initial);
  const initialError = initialValue === null ? amountError(initial) : undefined;

  async function submit() {
    setSubmitted(true);
    if (!name.trim() || initialError) return;
    await run(() =>
      createClient().rpc("create_investor", {
        p_name: name.trim(),
        p_phone: phone.trim() || null,
        p_notes: notes.trim() || null,
        p_initial_amount: initialValue,
        p_date: todayIST(),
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
      error={error}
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
    </FormDrawer>
  );
}
