"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { OfficeExpense, OfficeExpenseTemplate } from "@/lib/types";
import { formatDate, parseINR, todayIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Money, MoneyInput, FormError } from "@/components/app";
import { CashBankSplit, SplitConfirmForm, splitFrom, splitValues } from "@/components/cash-bank-split";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Separator } from "@/components/ui/separator";

export function ExpensesList({
  initialExpenses,
  initialTemplates,
  totalUnpaid,
}: {
  initialExpenses: OfficeExpense[];
  initialTemplates: OfficeExpenseTemplate[];
  totalUnpaid: number;
}) {
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [editExpense, setEditExpense] = useState<OfficeExpense | null>(null);
  const router = useRouter();
  const [paying, setPaying] = useState<OfficeExpense | null>(null);

  const unpaid = initialExpenses.filter((e) => !e.paid);
  const paid = initialExpenses.filter((e) => e.paid);

  function closeExpense() {
    setExpenseOpen(false);
    setEditExpense(null);
    router.refresh();
  }

  function closeTemplate() {
    setTemplateOpen(false);
    router.refresh();
  }

  function markedPaid() {
    setPaying(null);
    router.refresh();
  }

  function openEdit(item: OfficeExpense) {
    setEditExpense(item);
    setExpenseOpen(true);
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Office Expenses</h1>
          {unpaid.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Unpaid: <Money amount={totalUnpaid} className="text-sm" /> ({unpaid.length} items)
            </p>
          )}
        </div>
        <div className="flex gap-2">
          <Dialog open={templateOpen} onOpenChange={setTemplateOpen}>
            <DialogTrigger render={<Button variant="outline" />}>
              Manage Templates
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Expense Templates</DialogTitle>
              </DialogHeader>
              <TemplateManager templates={initialTemplates} onDone={closeTemplate} />
            </DialogContent>
          </Dialog>
          <Dialog open={expenseOpen} onOpenChange={setExpenseOpen}>
            <DialogTrigger
              render={
                <Button
                  onClick={() => {
                    setEditExpense(null);
                    setExpenseOpen(true);
                  }}
                />
              }
            >
              Add Expense
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>{editExpense ? "Edit Expense" : "New Expense"}</DialogTitle>
              </DialogHeader>
              <ExpenseForm
                key={editExpense?.id ?? "new"}
                item={editExpense}
                templates={initialTemplates}
                onDone={closeExpense}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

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

      {unpaid.length > 0 && (
        <>
          <h2 className="text-lg font-medium">Unpaid</h2>
          <ExpenseTable
            items={unpaid}
            onMarkPaid={setPaying}
            onEdit={openEdit}
          />
        </>
      )}

      {paid.length > 0 && (
        <>
          <Separator />
          <h2 className="text-lg font-medium">Paid</h2>
          <ExpenseTable items={paid} onEdit={openEdit} />
        </>
      )}

      {initialExpenses.length === 0 && (
        <p className="text-muted-foreground">No expenses yet.</p>
      )}
    </div>
  );
}

function ExpenseTable({
  items,
  onMarkPaid,
  onEdit,
}: {
  items: OfficeExpense[];
  onMarkPaid?: (item: OfficeExpense) => void;
  onEdit?: (item: OfficeExpense) => void;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Due</TableHead>
          <TableHead>Name</TableHead>
          <TableHead className="text-right">Amount</TableHead>
          <TableHead>Status</TableHead>
          {(onMarkPaid || onEdit) && <TableHead />}
        </TableRow>
      </TableHeader>
      <TableBody>
        {items.map((e) => (
          <TableRow key={e.id}>
            <TableCell>{formatDate(e.due_on)}</TableCell>
            <TableCell>{e.name}</TableCell>
            <TableCell className="text-right"><Money amount={Number(e.amount)} /></TableCell>
            <TableCell>
              {e.paid ? (
                <Badge variant="secondary">Paid {e.paid_on ? formatDate(e.paid_on) : ""}</Badge>
              ) : (
                <Badge variant="destructive">Unpaid</Badge>
              )}
            </TableCell>
            {(onMarkPaid || onEdit) && (
              <TableCell className="flex gap-1">
                {onMarkPaid && (
                  <Button variant="outline" size="sm" onClick={() => onMarkPaid(e)}>
                    Mark Paid
                  </Button>
                )}
                {onEdit && (
                  <Button variant="ghost" size="sm" onClick={() => onEdit(e)}>
                    Edit
                  </Button>
                )}
              </TableCell>
            )}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function ExpenseForm({
  item,
  templates,
  onDone,
}: {
  item: OfficeExpense | null;
  templates: OfficeExpenseTemplate[];
  onDone: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [dueOn, setDueOn] = useState(item?.due_on ?? todayIST());
  const [templateId, setTemplateId] = useState(item?.template_id ?? "none");
  const [split, setSplit] = useState(splitFrom(item?.cash_amount, item?.bank_amount));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function applyTemplate(id: string) {
    setTemplateId(id);
    if (id !== "none") {
      const t = templates.find((t) => t.id === id);
      if (t) {
        setName(t.name);
        setAmount(String(t.amount));
      }
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();

    const row = {
      name,
      amount: parseINR(amount),
      due_on: dueOn,
      template_id: templateId === "none" ? null : templateId,
    };
    const { cash, bank } = splitValues(split);

    const { error: writeError } = item
      ? await supabase
          .from("office_expenses")
          .update({
            ...row,
            ...(item.paid && { cash_amount: cash, bank_amount: bank }),
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id)
      : await supabase.from("office_expenses").insert(row);

    setLoading(false);
    if (writeError) {
      setError(writeError.message);
      return;
    }
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {templates.length > 0 && (
        <div className="flex flex-col gap-2">
          <Label>Template</Label>
          <Select value={templateId ?? "none"} onValueChange={(v) => v && applyTemplate(v)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="none">None</SelectItem>
              {templates.map((t) => (
                <SelectItem key={t.id} value={t.id}>
                  {t.name} — <Money amount={Number(t.amount)} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      <div className="flex flex-col gap-2">
        <Label>Name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Amount</Label>
        <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Due On</Label>
        <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} required />
      </div>
      {item?.paid && <CashBankSplit total={amount} value={split} onChange={setSplit} />}
      <FormError message={error} />
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add"}
      </Button>
    </form>
  );
}

function TemplateManager({
  templates,
  onDone,
}: {
  templates: OfficeExpenseTemplate[];
  onDone: () => void;
}) {
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [dayOfMonth, setDayOfMonth] = useState("1");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: writeError } = await supabase.from("office_expense_templates").insert({
      name,
      amount: parseINR(amount),
      day_of_month: parseInt(dayOfMonth),
    });
    setLoading(false);
    if (writeError) {
      setError(writeError.message);
      return;
    }
    setName("");
    setAmount("");
    setDayOfMonth("1");
    onDone();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    setError(null);
    const { error: writeError } = await supabase
      .from("office_expense_templates")
      .update({ active: !active, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (writeError) setError(writeError.message);
    else onDone();
  }

  return (
    <div className="space-y-4">
      {templates.length > 0 && (
        <div className="space-y-2">
          {templates.map((t) => (
            <div key={t.id} className="flex items-center justify-between text-sm">
              <span className={t.active ? "" : "line-through text-muted-foreground"}>
                {t.name} — <Money amount={Number(t.amount)} /> (day {t.day_of_month})
              </span>
              <Button variant="ghost" size="sm" onClick={() => toggleActive(t.id, t.active)}>
                {t.active ? "Disable" : "Enable"}
              </Button>
            </div>
          ))}
        </div>
      )}
      <Separator />
      <form onSubmit={handleAdd} className="flex flex-col gap-3">
        <Label className="text-sm font-medium">Add Template</Label>
        <Input placeholder="Name (e.g. Rent)" value={name} onChange={(e) => setName(e.target.value)} required />
        <div className="flex gap-2">
          <MoneyInput
            aria-label="Amount"
            placeholder="Amount"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
          <Input
            type="number"
            min="1"
            max="31"
            placeholder="Day"
            value={dayOfMonth}
            onChange={(e) => setDayOfMonth(e.target.value)}
            required
            className="w-20"
          />
        </div>
        <FormError message={error} />
        <Button type="submit" size="sm" disabled={loading}>
          {loading ? "Adding…" : "Add Template"}
        </Button>
      </form>
    </div>
  );
}
