"use client";

import type { DashboardSummary, InvestorBalance } from "@/lib/types";
import { formatINR } from "@/lib/format";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function StatCard({ title, value }: { title: string; value: string }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-bold">{value}</p>
      </CardContent>
    </Card>
  );
}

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
      <h1 className="text-xl font-semibold">Dashboard</h1>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard
          title="Cars"
          value={`${Number(s.cars_available)} avail / ${Number(s.cars_reserved)} res / ${Number(s.cars_sold)} sold`}
        />
        <StatCard
          title="Park & Sell"
          value={`${Number(s.ps_available)} avail / ${Number(s.ps_sold)} sold`}
        />
        <StatCard title="P&S Income" value={formatINR(Number(s.ps_income))} />
        <StatCard title="Commissions" value={formatINR(Number(s.commissions_total))} />
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <StatCard title="Expenses Unpaid" value={formatINR(Number(s.expenses_unpaid))} />
        <StatCard title="Expenses Paid" value={formatINR(Number(s.expenses_paid))} />
        <StatCard title="Receivables" value={formatINR(Number(s.receivables))} />
        <StatCard title="Payables" value={formatINR(Number(s.payables))} />
      </div>

      <div className="space-y-2">
        <h2 className="text-lg font-semibold">Investor Balances</h2>
        {investorBalances.length === 0 ? (
          <p className="text-sm text-muted-foreground">No investors yet.</p>
        ) : (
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
                  <TableCell className="text-right">{formatINR(Number(inv.balance))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    </div>
  );
}
