"use client";

import type { DashboardSummary, InvestorBalance } from "@/lib/types";
import { PageHeader, StatCard, Money } from "@/components/app";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function DashboardView({
  summary,
  investorBalances,
}: {
  summary: DashboardSummary;
  investorBalances: InvestorBalance[];
}) {
  const s = summary;

  return (
    <div className="space-y-6">
      <PageHeader title="Home" />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Cars in stock"
          value={`${Number(s.cars_available)} avail · ${Number(s.cars_reserved)} res`}
          sub={`${Number(s.cars_sold)} sold`}
        />
        <StatCard
          label="Park & Sell"
          value={`${Number(s.ps_available)} avail · ${Number(s.ps_sold)} sold`}
        />
        <StatCard
          label="P&S income"
          value={<Money amount={Number(s.ps_income)} />}
        />
        <StatCard
          label="Commissions"
          value={<Money amount={Number(s.commissions_total)} />}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Expenses unpaid"
          value={<Money amount={Number(s.expenses_unpaid)} />}
        />
        <StatCard
          label="Expenses paid"
          value={<Money amount={Number(s.expenses_paid)} />}
        />
        <StatCard
          label="Receivables"
          value={<Money amount={Number(s.receivables)} />}
        />
        <StatCard
          label="Payables"
          value={<Money amount={Number(s.payables)} />}
        />
      </div>

      <div className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Investor balances</h2>
        {investorBalances.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No investors yet.</p>
        ) : (
          <div className="rounded-lg border bg-card overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Investor</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {investorBalances.map((inv) => (
                  <TableRow key={inv.party_id}>
                    <TableCell className="font-medium">{inv.party_name}</TableCell>
                    <TableCell className="text-right">
                      <Money amount={Number(inv.balance)} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>
    </div>
  );
}
