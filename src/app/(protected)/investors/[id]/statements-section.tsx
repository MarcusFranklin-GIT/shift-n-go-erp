"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import type { StatementRow } from "@/server/statements/service";
import { createStatement } from "@/server/statements/actions";
import { periodTitle } from "@/lib/statement-period";
import { DataTable, Money, Section } from "@/components/app";
import { buttonVariants } from "@/components/ui/button";
import { StatementPeriodDrawer } from "@/components/statement-period-drawer";
import { ApproveButton } from "./statements/approve-button";
import { StatementStatus } from "./statements/status-badge";

const href = (row: StatementRow) => `/investors/${row.party_id}/statements/${row.id}`;

/** This investor's statements, newest first. */
export function StatementsSection({ rows }: { rows: StatementRow[] }) {
  return (
    <Section title="Statements">
      <DataTable
        label="Statements"
        rows={rows}
        getRowKey={(row) => row.id}
        emptyMessage="No statements yet. Create the first one with Create statement."
        columns={[
          {
            key: "period",
            header: "Period",
            cell: (row) => periodTitle(row.period_from, row.period_to),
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
            <Link href={href(row)} className={buttonVariants({ variant: "outline", className: "h-11" })}>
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
    </Section>
  );
}

export function CreateStatementDrawer({
  open,
  onOpenChange,
  partyId,
  rows,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  partyId: string;
  rows: StatementRow[];
}) {
  const router = useRouter();

  return (
    <StatementPeriodDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Create statement"
      submitLabel="Create draft"
      needsApproval
      existing={rows.map((row) => ({ from: row.period_from, to: row.period_to, href: href(row) }))}
      onSubmit={async (period) => {
        const result = await createStatement({
          party_id: partyId,
          period_from: period.from,
          period_to: period.to,
        });
        if (result.error) return result.error.message;
        router.push(`/investors/${partyId}/statements/${result.data}`);
      }}
    />
  );
}
