"use client";

import { useState } from "react";
import Link from "next/link";
import type { InvestorPosition, Statement } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { Button, buttonVariants } from "@/components/ui/button";
import { DataTable } from "@/components/app/data-table";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { MoneyMovementDrawer } from "../investors/money-movement-drawer";
import { ApproveButton } from "./approve-button";
import { StatementDrawer } from "./statement-drawer";
import { StatementStatus } from "./status-badge";

export type StatementRow = Statement & { investor: string; closing: number | null };

export function StatementsList({
  rows,
  investors,
}: {
  rows: StatementRow[];
  investors: InvestorPosition[];
}) {
  const [form, setForm] = useState<"statement" | "payout" | null>(null);
  const [sessions, setSessions] = useState({ statement: 0, payout: 0 });
  const payable = investors.filter((i) => Number(i.free_balance) > 0);
  const close = (open: boolean) => !open && setForm(null);

  function openForm(next: "statement" | "payout") {
    setSessions({ ...sessions, [next]: sessions[next] + 1 });
    setForm(next);
  }

  return (
    <div>
      <PageHeader
        title="Investor statements"
        actions={
          <>
            <Button
              variant="outline"
              className="h-11"
              disabled={payable.length === 0}
              onClick={() => openForm("payout")}
            >
              Record payout
            </Button>
            <Button
              className="h-11"
              disabled={investors.length === 0}
              onClick={() => openForm("statement")}
            >
              New statement
            </Button>
          </>
        }
      />

      <DataTable
        label="Statements"
        rows={rows}
        getRowKey={(row) => row.id}
        emptyMessage={
          investors.length === 0
            ? "No statements yet. Add an investor first."
            : "No statements yet. Create the first one with New statement."
        }
        columns={[
          { key: "investor", header: "Investor", cell: (row) => row.investor },
          {
            key: "period",
            header: "Period",
            mobile: "subtitle",
            cell: (row) => `${formatDate(row.period_from)} – ${formatDate(row.period_to)}`,
          },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (row) => <StatementStatus status={row.status} />,
          },
          {
            key: "closing",
            header: "Closing balance",
            align: "right",
            mobile: "value",
            cell: (row) => <Money amount={row.closing ?? 0} />,
          },
        ]}
        rowActions={(row) => (
          <>
            <Link
              href={`/statements/${row.id}`}
              className={buttonVariants({ variant: "outline", className: "h-11" })}
            >
              View
            </Link>
            {row.status === "draft" && (
              <ApproveButton
                statementId={row.id}
                investor={row.investor}
                from={row.period_from}
                to={row.period_to}
                closing={row.closing}
              />
            )}
          </>
        )}
      />

      <StatementDrawer
        key={`statement-${sessions.statement}`}
        open={form === "statement"}
        onOpenChange={close}
        investors={investors}
      />
      <MoneyMovementDrawer
        key={`payout-${sessions.payout}`}
        open={form === "payout"}
        onOpenChange={close}
        kind="payout"
        investors={payable}
      />
    </div>
  );
}
