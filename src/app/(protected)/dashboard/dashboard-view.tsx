"use client";

import { ArrowLeftRight, Car, ParkingCircle, Receipt, Wallet } from "lucide-react";
import Link from "next/link";
import { Alert } from "@/components/app/alert";
import { Drawer } from "@/components/app/drawer";
import { EmptyState } from "@/components/app/empty-state";
import { ListCard } from "@/components/app/list-card";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { StatCard } from "@/components/app/stat-card";
import { useDialog } from "@/components/app/use-dialog";
import { SplitConfirmForm } from "@/components/cash-bank-split";
import { Button, buttonVariants } from "@/components/ui/button";
import { todayIST } from "@/lib/date";
import { formatDate } from "@/lib/format";
import { markExpensePaid } from "@/server/office-expenses/actions";
import type { CompanyCapitalAccounts, DashboardSummary, InvestorPosition } from "@/lib/types";
import { useRouter } from "next/navigation";

type DueExpense = DashboardSummary["due_expenses"][number];

export function DashboardView({
  capital,
  summary: s,
  investors,
  remindersFailed,
}: {
  /** null when it could not be loaded. */
  capital: CompanyCapitalAccounts | null;
  summary: DashboardSummary;
  investors: InvestorPosition[];
  remindersFailed: boolean;
}) {
  const paying = useDialog<DueExpense>();
  const router = useRouter();
  const today = todayIST();
  const dueExpenses = [...(s.due_expenses ?? [])].sort((a, b) => a.due_on.localeCompare(b.due_on));

  const money = (amount: number) => <Money amount={amount} decimals={false} />;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Home" className="pb-0" />

      {remindersFailed && (
        <Alert tone="warning">
          This month&apos;s expense reminders could not be created. Reload the page to try again.
        </Alert>
      )}

      <StatCard
        variant="hero"
        href="/capital"
        label="Company free balance"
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

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          href="/cars"
          label="Cars in stock"
          icon={Car}
          value={`${s.cars_available} available`}
          sub={
            <>
              {s.cars_reserved} reserved · {money(s.money_in_stock)} invested
            </>
          }
        />
        <StatCard href="/cars" label="Sold this month" icon={Car} value={s.sold_this_month} sub={`${s.cars_sold} sold in total`} />
        <StatCard
          href="/park-sell"
          label="Park & sell income"
          icon={ParkingCircle}
          value={money(s.ps_income)}
          sub={`${s.ps_available} available · ${s.ps_sold} sold`}
        />
        <StatCard href="/commissions" label="Commissions" icon={Wallet} value={money(s.commissions_total)} />
        <StatCard
          href="/expenses"
          label="Expenses unpaid"
          icon={Receipt}
          value={money(s.expenses_unpaid)}
          tone={Number(s.expenses_unpaid) > 0 ? "warning" : "neutral"}
        />
        <StatCard href="/expenses" label="Expenses paid" icon={Receipt} value={money(s.expenses_paid)} />
        <StatCard href="/receivables-payables" label="To receive" icon={ArrowLeftRight} value={money(s.receivables)} />
        <StatCard href="/receivables-payables" label="To pay" icon={ArrowLeftRight} value={money(s.payables)} />
      </div>

      {dueExpenses.length > 0 && (
        <Section title="Due expenses">
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {dueExpenses.map((expense) => (
              <li key={expense.id}>
                <ListCard
                  title={expense.name}
                  subtitle={`${expense.due_on < today ? "Overdue since" : "Due"} ${formatDate(expense.due_on)}`}
                  value={<Money amount={expense.amount} />}
                  tone={expense.due_on < today ? "warning" : "neutral"}
                  actions={
                    <Button variant="outline" className="h-11" onClick={() => paying.show(expense)}>
                      Mark paid
                    </Button>
                  }
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Investors">
        {investors.length === 0 ? (
          <EmptyState
            message="No investors yet."
            action={
              <Link href="/investors" className={buttonVariants({ className: "h-11 px-4" })}>
                Add an investor
              </Link>
            }
          />
        ) : (
          <ul className="flex flex-col gap-2">
            {investors.map((investor) => (
              <li key={investor.party_id}>
                <ListCard
                  href={`/investors/${investor.party_id}`}
                  title={investor.party_name}
                  value={<Money amount={investor.total_capital} />}
                  badge={<span className="text-xs text-muted-foreground">Total capital</span>}
                  meta={
                    <span className="flex flex-col gap-1">
                      {(
                        [
                          ["Cash available", investor.cash],
                          ["Bank available", investor.bank],
                          ["Invested in cars", investor.in_cars],
                        ] as const
                      ).map(([label, amount]) => (
                        <span key={label} className="flex flex-wrap justify-between gap-x-3">
                          <span>{label}</span>
                          <span className="font-medium text-foreground tabular-nums">
                            <Money amount={amount} />
                          </span>
                        </span>
                      ))}
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Drawer
        open={paying.open}
        onOpenChange={paying.onOpenChange}
        title="Mark expense as paid"
        description={paying.item && `${paying.item.name}, recorded as paid today.`}
      >
        {paying.item && (
          <SplitConfirmForm
            key={paying.item.id}
            total={String(paying.item.amount)}
            action="Mark paid"
            onDone={() => {
              paying.close();
              router.refresh();
            }}
            write={({ cash, bank }) => markExpensePaid({ id: paying.item!.id, cash, bank })}
          />
        )}
      </Drawer>
    </div>
  );
}
