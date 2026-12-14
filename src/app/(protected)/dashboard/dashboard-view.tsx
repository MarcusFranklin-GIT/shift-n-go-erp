"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { CompanyCapitalAccounts, DashboardSummary, InvestorBalance } from "@/lib/types";
import { formatDate, todayIST } from "@/lib/format";
import { PageHeader, StatCard, Money } from "@/components/app";
import { SplitConfirmForm } from "@/components/cash-bank-split";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function DashboardView({
  summary,
  investorBalances,
  capital,
}: {
  capital: CompanyCapitalAccounts | null;
  summary: DashboardSummary;
  investorBalances: InvestorBalance[];
}) {
  const router = useRouter();
  const [paying, setPaying] = useState<DashboardSummary["due_expenses"][number] | null>(null);
  const s = summary;
  const dueExpenses = s.due_expenses ?? [];

  function markedPaid() {
    setPaying(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Home" />

      <Link href="/capital" className="block rounded-lg transition-colors hover:bg-accent/50">
        <StatCard
          label="Company capital"
          value={capital === null ? "—" : <Money amount={capital.total} />}
          sub={
            capital === null ? (
              "Could not load. Open to try again."
            ) : (
              <>
                <span className="block">
                  Cash <Money amount={capital.cash} />
                </span>
                <span className="block">
                  Bank <Money amount={capital.bank} />
                </span>
                <span className="block">View the capital log</span>
              </>
            )
          }
        />
      </Link>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Cars in stock"
          value={`${Number(s.cars_available)} avail · ${Number(s.cars_reserved)} res`}
          sub={<><Money amount={Number(s.money_in_stock)} decimals={false} /> invested</>}
        />
        <StatCard
          label="Sold this month"
          value={String(Number(s.sold_this_month))}
          sub={`${Number(s.cars_sold)} total sold`}
        />
        <StatCard
          label="Park & Sell"
          value={`${Number(s.ps_available)} avail · ${Number(s.ps_sold)} sold`}
          sub={<>Income: <Money amount={Number(s.ps_income)} decimals={false} /></>}
        />
        <StatCard
          label="Commissions"
          value={<Money amount={Number(s.commissions_total)} decimals={false} />}
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Expenses unpaid"
          value={<Money amount={Number(s.expenses_unpaid)} decimals={false} />}
        />
        <StatCard
          label="Expenses paid"
          value={<Money amount={Number(s.expenses_paid)} decimals={false} />}
        />
        <StatCard
          label="Receivables"
          value={<Money amount={Number(s.receivables)} decimals={false} />}
        />
        <StatCard
          label="Payables"
          value={<Money amount={Number(s.payables)} decimals={false} />}
        />
      </div>

      {dueExpenses.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-medium text-muted-foreground">Due expenses — Paid?</h2>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dueExpenses.map((exp) => (
              <div
                key={exp.id}
                className="flex items-center justify-between rounded-lg border bg-card px-4 py-3"
              >
                <div>
                  <p className="text-sm font-medium">{exp.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <Money amount={Number(exp.amount)} decimals={false} className="text-xs" />
                    {" · due "}
                    {formatDate(exp.due_on)}
                  </p>
                </div>
                <Button size="sm" variant="outline" className="min-h-[44px]" onClick={() => setPaying(exp)}>
                  Paid
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      <Dialog open={!!paying} onOpenChange={(o) => !o && setPaying(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Mark {paying?.name} paid</DialogTitle>
          </DialogHeader>
          {paying && (
            <SplitConfirmForm
              total={String(paying.amount)}
              action="Mark paid"
              onDone={markedPaid}
              write={({ cash, bank }) =>
                createClient()
                  .from("office_expenses")
                  .update({
                    paid: true,
                    paid_on: todayIST(),
                    cash_amount: cash,
                    bank_amount: bank,
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", paying.id)
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <div className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">Investor balances</h2>
        {investorBalances.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No investors yet.</p>
        ) : (
          <div className="flex flex-col divide-y rounded-lg border bg-card">
            {investorBalances.map((inv) => (
              <Link
                key={inv.party_id}
                href={`/investors/${inv.party_id}`}
                className="flex items-center justify-between px-4 py-3 hover:bg-accent/50 transition-colors"
              >
                <span className="text-sm font-medium">{inv.party_name}</span>
                <Money amount={Number(inv.balance)} className="text-sm" />
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
