"use client";

import { useRouter } from "next/navigation";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable } from "@/components/app/data-table";
import { Drawer } from "@/components/app/drawer";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { SplitConfirmForm } from "@/components/cash-bank-split";
import { Button } from "@/components/ui/button";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { OfficeExpense, OfficeExpenseTemplate } from "@/lib/types";
import { ExpenseForm } from "./expense-form";
import { TemplateManager } from "./template-manager";

export function ExpensesList({
  expenses,
  templates,
  totalUnpaid,
  totalPaid,
  remindersFailed,
}: {
  expenses: OfficeExpense[];
  templates: OfficeExpenseTemplate[];
  totalUnpaid: number;
  totalPaid: number;
  remindersFailed: boolean;
}) {
  const form = useDialog<OfficeExpense>();
  const manager = useDialog();
  const unmarking = useDialog<OfficeExpense>();
  const paying = useDialog<OfficeExpense>();
  const router = useRouter();
  const { run } = useAction();
  const today = todayIST();
  const overdue = (e: OfficeExpense) => !e.paid && e.due_on < today;

  function markUnpaid(expense: OfficeExpense) {
    return run(() =>
      createClient()
        .from("office_expenses")
        .update({ paid: false, paid_on: null, updated_at: new Date().toISOString() })
        .eq("id", expense.id)
        .eq("paid", true),
    );
  }

  const table = (title: string, paid: boolean) => (
    <Section title={title}>
      <DataTable
        label={`${title} expenses`}
        // Unpaid: oldest due first.
        rows={paid ? expenses.filter((e) => e.paid) : expenses.filter((e) => !e.paid).reverse()}
        getRowKey={(e) => e.id}
        rowTone={(e) => (overdue(e) ? "warning" : "neutral")}
        emptyMessage={paid ? "Nothing paid yet." : "No unpaid expenses."}
        columns={[
          { key: "name", header: "Name", mobile: "title", cell: (e) => e.name },
          { key: "due", header: "Due", mobile: "subtitle", cell: (e) => formatDate(e.due_on) },
          { key: "amount", header: "Amount", align: "right", mobile: "value", cell: (e) => <Money amount={e.amount} /> },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (e) =>
              e.paid ? (
                <ToneBadge tone="success">Paid {e.paid_on ? formatDate(e.paid_on) : ""}</ToneBadge>
              ) : (
                <ToneBadge tone={overdue(e) ? "warning" : "info"}>{overdue(e) ? "Overdue" : "Unpaid"}</ToneBadge>
              ),
          },
        ]}
        rowActions={(e) => (
          <>
            <Button variant="outline" className="h-11 lg:h-8" onClick={() => (e.paid ? unmarking.show(e) : paying.show(e))}>
              {e.paid ? "Mark unpaid" : "Mark paid"}
            </Button>
            <Button variant="outline" className="h-11 lg:h-8" onClick={() => form.show(e)}>
              Edit
            </Button>
          </>
        )}
      />
    </Section>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Office expenses"
        className="pb-0"
        actions={
          <>
            <Button variant="outline" className="h-11 px-4" onClick={() => manager.show()}>
              Monthly templates
            </Button>
            <Button className="h-11 px-4" onClick={() => form.show()}>
              Add expense
            </Button>
          </>
        }
      />
      {remindersFailed && (
        <Alert tone="warning">
          This month&apos;s expense reminders could not be created. Reload the page to try again.
        </Alert>
      )}
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Unpaid" value={<Money amount={totalUnpaid} />} />
        <StatCard label="Paid" value={<Money amount={totalPaid} />} />
      </div>

      {table("Unpaid", false)}
      {table("Paid", true)}

      <Drawer open={form.open} onOpenChange={form.onOpenChange} title={form.item ? "Edit expense" : "Add expense"}>
        <ExpenseForm
          key={form.item?.id ?? "new"}
          item={form.item}
          expenses={expenses}
          templates={templates}
          onDone={form.close}
        />
      </Drawer>

      <Drawer
        open={manager.open}
        onOpenChange={manager.onOpenChange}
        title="Monthly templates"
        description="Each active template creates one unpaid expense a month. Changes apply to expenses not yet created."
      >
        <TemplateManager templates={templates} />
      </Drawer>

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
                .eq("id", paying.item!.id)
                .eq("paid", false)
            }
          />
        )}
      </Drawer>

      <ConfirmDialog
        open={unmarking.open}
        onOpenChange={unmarking.onOpenChange}
        title="Mark expense as unpaid?"
        description={
          unmarking.item && `${unmarking.item.name}, ${formatINR(unmarking.item.amount)}, goes back to unpaid.`
        }
        confirmLabel="Mark unpaid"
        onConfirm={() => markUnpaid(unmarking.item!)}
      />
    </div>
  );
}
