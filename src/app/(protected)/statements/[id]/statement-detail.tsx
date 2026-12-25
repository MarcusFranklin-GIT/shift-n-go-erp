"use client";

import { Printer } from "lucide-react";
import type { Party, Statement } from "@/lib/types";
import type { StatementDetailRow } from "@/server/statements/service";
import { formatDate } from "@/lib/format";
import { ledgerLabel } from "@/lib/ledger";
import { fromPaise, toPaise } from "@/lib/paise";
import { Button } from "@/components/ui/button";
import { BrandMark } from "@/components/app/brand-mark";
import { BrandWatermark } from "@/components/app/brand-watermark";
import { DataTable } from "@/components/app/data-table";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { SurfaceCard } from "@/components/app/surface-card";
import { ApproveButton } from "../approve-button";
import { StatementStatus } from "../status-badge";

export function StatementDetail({
  statement,
  party,
  rows,
  opening,
  closing,
}: {
  statement: Statement;
  party: Party;
  rows: StatementDetailRow[];
  opening: number;
  closing: number;
}) {
  // Per-row running balance for display, in whole paise; both end totals come from SQL.
  const running = rows.reduce<(StatementDetailRow & { balance: string })[]>((acc, row) => {
    const previous = toPaise(acc.at(-1)?.balance ?? opening);
    acc.push({ ...row, balance: fromPaise(previous + toPaise(row.amount)) });
    return acc;
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Statement for ${party.name}`}
        backHref="/statements"
        backLabel="Statements"
        className="pb-0 print:hidden"
        actions={
          <>
            {statement.status === "draft" && (
              <ApproveButton
                statementId={statement.id}
                investor={party.name}
                from={statement.period_from}
                to={statement.period_to}
                closing={closing}
              />
            )}
            <Button variant="outline" className="h-11" onClick={() => window.print()}>
              <Printer />
              Print
            </Button>
          </>
        }
      />

      {/* Nothing inside has its own background, so the watermark shows through. */}
      <SurfaceCard className="relative isolate flex flex-col gap-4 print:isolation-auto print:border-none print:bg-transparent print:p-0">
        <BrandWatermark />
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex items-start gap-3">
            <BrandMark size="lg" className="h-auto w-20" />
            <div>
              <h2 className="text-lg font-semibold">Investor statement</h2>
              <p className="font-medium">{party.name}</p>
              {party.phone && <p className="text-sm text-muted-foreground">{party.phone}</p>}
            </div>
          </div>
          <div className="flex flex-col items-end gap-1 text-sm">
            <StatementStatus status={statement.status} />
            <p>
              {formatDate(statement.period_from)} – {formatDate(statement.period_to)}
            </p>
            {statement.approved_at && (
              <p className="text-xs text-muted-foreground">
                Approved {formatDate(statement.approved_at)}
              </p>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <StatCard
            label="Opening balance"
            value={<Money amount={opening} />}
            className="bg-transparent"
          />
          <StatCard
            label="Closing balance"
            value={<Money amount={closing} />}
            className="bg-transparent"
          />
        </div>

        <DataTable
          label="Transactions"
          // Paper is narrower than `lg`, so force the table when printing.
          // The first `bg-transparent` is for the empty state, which takes this class itself.
          className="bg-transparent [&_li>div]:bg-transparent [&_thead]:bg-transparent [&>div]:bg-transparent print:[&_tr]:break-inside-avoid print:[&>div]:block print:[&>ul]:hidden"
          rows={running}
          getRowKey={(row) => row.id}
          emptyMessage="No transactions in this period."
          columns={[
            { key: "date", header: "Date", cell: (row) => formatDate(row.date) },
            {
              key: "type",
              header: "Type",
              mobile: "subtitle",
              cell: (row) => ledgerLabel(row.type, row.amount),
            },
            { key: "note", header: "Car or note", cell: (row) => row.note ?? "—" },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              mobile: "value",
              cell: (row) => <Money amount={row.amount} sign />,
            },
            {
              key: "balance",
              header: "Balance",
              align: "right",
              cell: (row) => <Money amount={row.balance} />,
            },
          ]}
        />
      </SurfaceCard>
    </div>
  );
}
