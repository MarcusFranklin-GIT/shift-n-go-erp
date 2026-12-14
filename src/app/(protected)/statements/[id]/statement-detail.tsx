"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Statement, StatementLine, LedgerEntry, Party } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageHeader, Money } from "@/components/app";
import { ArrowLeft, Printer } from "lucide-react";

const TYPE_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  profit_share: "Profit Share",
  loss_share: "Loss Share",
  loss_absorbed: "Loss Absorbed",
  capital_in: "Capital In",
  capital_return: "Capital Return",
  payout: "Payout",
  reinvest: "Reinvest",
};

interface Row {
  id: string;
  date: string;
  type: string;
  description: string | null;
  amount: number;
}

export function StatementDetail({
  statement,
  party,
  frozenLines,
  ledgerEntries,
}: {
  statement: Statement;
  party: Party;
  frozenLines: StatementLine[];
  ledgerEntries: LedgerEntry[];
}) {
  const router = useRouter();
  const isApproved = statement.status === "approved";

  const rows: Row[] = isApproved
    ? frozenLines.map((l) => ({
        id: l.id,
        date: l.date,
        type: l.type,
        description: l.description,
        amount: Number(l.amount),
      }))
    : ledgerEntries.map((e) => ({
        id: e.id,
        date: e.date,
        type: e.type,
        description: e.ref,
        amount: Number(e.amount),
      }));

  const openingCapital = isApproved ? Number(statement.opening_total_capital ?? 0) : 0;

  const runningRows = rows.reduce<{ row: Row; balance: number }[]>((acc, row) => {
    const prev = acc.length > 0 ? acc[acc.length - 1].balance : openingCapital;
    acc.push({ row, balance: prev + row.amount });
    return acc;
  }, []);

  const closingBalance = isApproved
    ? Number(statement.closing_total_capital ?? 0)
    : (runningRows.length > 0 ? runningRows[runningRows.length - 1].balance : openingCapital);

  async function handleApprove() {
    const supabase = createClient();
    await supabase.rpc("approve_statement", { p_statement_id: statement.id });
    router.refresh();
  }

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex items-center gap-3 print:hidden">
        <Link href="/statements" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft size={20} />
        </Link>
        <PageHeader
          title={`Statement — ${party.name}`}
          action={
            <div className="flex gap-2">
              {!isApproved && (
                <Button size="sm" onClick={handleApprove}>
                  Approve
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => window.print()}>
                <Printer size={16} className="mr-1" />
                Print
              </Button>
            </div>
          }
          className="flex-1"
        />
      </div>

      <div className="border rounded-lg p-6 print:border-none print:p-0">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-bold print:text-2xl">Investor Statement</h1>
            <p className="text-lg font-semibold mt-1">{party.name}</p>
            {party.phone && (
              <p className="text-sm text-muted-foreground">{party.phone}</p>
            )}
          </div>
          <div className="text-right">
            <Badge variant={isApproved ? "default" : "secondary"}>
              {statement.status}
            </Badge>
            <p className="text-sm mt-1">
              {formatDate(statement.period_from)} – {formatDate(statement.period_to)}
            </p>
            {statement.approved_at && (
              <p className="text-xs text-muted-foreground">
                Approved: {formatDate(statement.approved_at)}
              </p>
            )}
          </div>
        </div>

        {isApproved && (
          <div className="mt-4 flex justify-between rounded-md border p-3 text-sm">
            <div>
              <span className="text-muted-foreground">Opening balance</span>
              <p className="font-medium"><Money amount={openingCapital} /></p>
            </div>
            <div className="text-right">
              <span className="text-muted-foreground">Closing balance</span>
              <p className="font-medium"><Money amount={closingBalance} /></p>
            </div>
          </div>
        )}

        <div className="mt-4">
          {rows.length === 0 ? (
            <p className="text-muted-foreground py-4 text-center text-sm">
              No transactions in this period.
            </p>
          ) : (
            <div className="flex flex-col divide-y rounded-lg border bg-card print:border-none">
              <div className="flex items-center px-4 py-2 text-xs font-medium text-muted-foreground bg-muted/50">
                <span className="flex-1">Date</span>
                <span className="w-28">Type</span>
                <span className="w-24 text-right">Amount</span>
                <span className="w-28 text-right">Balance</span>
              </div>
              {runningRows.map(({ row, balance }) => (
                <div key={row.id} className="flex items-center px-4 py-3 text-sm">
                  <span className="flex-1 text-muted-foreground">{formatDate(row.date)}</span>
                  <span className="w-28">
                    {TYPE_LABELS[row.type] ?? row.type}
                    {row.description && (
                      <span className="block text-xs text-muted-foreground truncate max-w-[120px]">
                        {row.description}
                      </span>
                    )}
                  </span>
                  <span className="w-24 text-right">
                    <Money amount={row.amount} sign className={row.amount < 0 ? "text-destructive" : ""} />
                  </span>
                  <span className="w-28 text-right font-medium">
                    <Money amount={balance} />
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex justify-end">
          <div className="text-right">
            <p className="text-sm text-muted-foreground">Closing Balance</p>
            <p className="text-xl font-bold"><Money amount={closingBalance} /></p>
          </div>
        </div>
      </div>
    </div>
  );
}
