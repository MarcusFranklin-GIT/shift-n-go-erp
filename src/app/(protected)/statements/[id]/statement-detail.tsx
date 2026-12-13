"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Statement, LedgerEntry, Party } from "@/lib/types";
import { formatINR, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const TYPE_LABELS: Record<string, string> = {
  capital_in: "Capital In",
  capital_return: "Capital Return",
  profit_share: "Profit Share",
  loss_share: "Loss Share",
  loss_absorbed: "Loss Absorbed",
  payout: "Payout",
  reinvest: "Reinvest",
};

export function StatementDetail({
  statement,
  party,
  ledgerEntries,
}: {
  statement: Statement;
  party: Party;
  ledgerEntries: LedgerEntry[];
}) {
  const router = useRouter();

  async function handleApprove() {
    const supabase = createClient();
    await supabase.rpc("approve_statement", { p_statement_id: statement.id });
    router.refresh();
  }

  const rows = ledgerEntries.reduce<{ entry: LedgerEntry; balance: number }[]>(
    (acc, entry) => {
      const prev = acc.length > 0 ? acc[acc.length - 1].balance : 0;
      acc.push({ entry, balance: prev + Number(entry.amount) });
      return acc;
    },
    []
  );

  const closingBalance = rows.length > 0 ? rows[rows.length - 1].balance : 0;

  return (
    <div className="space-y-6 print:space-y-4">
      <div className="flex items-center gap-4 print:hidden">
        <Link
          href="/statements"
          className="inline-flex items-center justify-center rounded-md px-3 h-8 text-sm hover:bg-accent hover:text-accent-foreground"
        >
          &larr; Back
        </Link>
        {statement.status === "draft" && (
          <Button size="sm" onClick={handleApprove}>
            Approve Statement
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          Print / PDF
        </Button>
      </div>

      <div className="border rounded-lg p-6 print:border-none print:p-0">
        <div className="flex justify-between items-start">
          <div>
            <h1 className="text-xl font-bold">Investor Statement</h1>
            <p className="text-lg font-semibold mt-1">{party.name}</p>
            {party.phone && (
              <p className="text-sm text-muted-foreground">{party.phone}</p>
            )}
          </div>
          <div className="text-right">
            <Badge variant={statement.status === "approved" ? "default" : "secondary"}>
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

        <Separator className="my-4" />

        {ledgerEntries.length === 0 ? (
          <p className="text-muted-foreground">No transactions in this period.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Ref</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead className="text-right">Balance</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ entry, balance }) => (
                <TableRow key={entry.id}>
                  <TableCell>{formatDate(entry.date)}</TableCell>
                  <TableCell>{TYPE_LABELS[entry.type] ?? entry.type}</TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    {entry.ref ? entry.ref.slice(0, 8) : "—"}
                  </TableCell>
                  <TableCell className="text-right">
                    <span className={Number(entry.amount) < 0 ? "text-red-600" : ""}>
                      {formatINR(Number(entry.amount))}
                    </span>
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatINR(balance)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}

        <Separator className="my-4" />

        <div className="flex justify-end">
          <div className="text-right">
            <p className="text-sm text-muted-foreground">Closing Balance</p>
            <p className="text-xl font-bold">{formatINR(closingBalance)}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
