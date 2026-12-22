"use client";

import { useState } from "react";
import { Minus, Plus } from "lucide-react";
import type { InvestorPosition, LedgerEntry, Party } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { ledgerLabel, ledgerNote } from "@/lib/ledger";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/app/alert";
import { DataTable } from "@/components/app/data-table";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { StatCard } from "@/components/app/stat-card";
import { MoneyMovementDrawer } from "../money-movement-drawer";

export type HistoryEntry = LedgerEntry & { cars: { reg_no: string | null } | null };

export function InvestorDetail({
  party,
  position,
  ledgerEntries,
}: {
  party: Party;
  position: InvestorPosition;
  ledgerEntries: HistoryEntry[];
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"deposit" | "withdrawal">("deposit");
  const [session, setSession] = useState(0);
  const free = Number(position.free_balance);
  const deposited = Number(position.deposited);
  const profit = Number(position.profit);
  const loss = Number(position.loss);
  const netReturn = profit - loss;
  const pct = (v: number) => deposited > 0 ? `${(v / deposited * 100).toFixed(1)}%` : null;

  function openForm(next: "deposit" | "withdrawal") {
    setKind(next);
    setSession(session + 1);
    setOpen(true);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={party.name}
        description={party.phone}
        backHref="/investors"
        backLabel="Investors"
        className="pb-0"
        actions={
          <>
            <Button variant="outline" className="h-11" onClick={() => openForm("deposit")}>
              <Plus />
              Deposit
            </Button>
            <Button
              variant="outline"
              className="h-11"
              disabled={free <= 0}
              onClick={() => openForm("withdrawal")}
            >
              <Minus />
              Withdraw
            </Button>
          </>
        }
      />

      {free < 0 && (
        <Alert tone="warning" title="Free balance is negative">
          This investor cannot invest or withdraw until it is back above zero.
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total capital" value={<Money amount={position.total_capital} />} />
        <StatCard label="In cars" value={<Money amount={position.in_cars} />} />
        <StatCard
          label="Free balance"
          tone={free < 0 ? "warning" : undefined}
          value={<Money amount={free} />}
        />
        <StatCard label="Net value" value={<Money amount={position.net_value} />} />
        <StatCard label="Deposited" value={<Money amount={position.deposited} />} />
        <StatCard label="Withdrawn" value={<Money amount={position.withdrawn} />} />
        <StatCard
          label="Profit"
          tone="success"
          value={<Money amount={position.profit} />}
          sub={pct(profit)}
        />
        <StatCard
          label="Loss"
          tone="danger"
          value={<Money amount={position.loss} />}
          sub={pct(loss)}
        />
      </div>

      {deposited > 0 && (
        <div className="grid grid-cols-3 gap-3">
          <StatCard
            label="Net return"
            tone={netReturn >= 0 ? "success" : "danger"}
            value={<Money amount={netReturn} sign />}
            sub={pct(netReturn)}
          />
          <StatCard label="Total earnings" value={<Money amount={profit} />} sub={pct(profit)} />
          <StatCard label="Total loss" tone="danger" value={<Money amount={loss} />} sub={pct(loss)} />
        </div>
      )}

      <Section title="History">
        <DataTable
          label="History"
          rows={ledgerEntries}
          getRowKey={(entry) => entry.id}
          emptyMessage="No transactions yet."
          columns={[
            { key: "type", header: "Type", cell: (e) => ledgerLabel(e.type, e.amount) },
            {
              key: "note",
              header: "Car or note",
              mobile: "subtitle",
              cell: (e) => e.cars?.reg_no ?? ledgerNote(e.ref),
            },
            { key: "date", header: "Date", cell: (e) => formatDate(e.date) },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              mobile: "value",
              cell: (e) => <Money amount={e.amount} sign />,
            },
          ]}
        />
      </Section>

      <MoneyMovementDrawer
        key={session}
        open={open}
        onOpenChange={setOpen}
        kind={kind}
        investors={[{ party_id: party.id, party_name: party.name, free_balance: free }]}
      />
    </div>
  );
}
