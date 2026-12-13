"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { OfficeExpense, OfficeExpenseTemplate } from "@/lib/types";
import { formatINR, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
}: {
  initialExpenses: OfficeExpense[];
  initialTemplates: OfficeExpenseTemplate[];
}) {
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [editExpense, setEditExpense] = useState<OfficeExpense | null>(null);
  const router = useRouter();

  const unpaid = initialExpenses.filter((e) => !e.paid);
  const paid = initialExpenses.filter((e) => e.paid);
  const totalUnpaid = unpaid.reduce((s, e) => s + Number(e.amount), 0);

  function closeExpense() {
    setExpenseOpen(false);
    setEditExpense(null);
    router.refresh();
  }

  function closeTemplate() {
    setTemplateOpen(false);
    router.refresh();
  }

  async function markPaid(id: string) {
    const supabase = createClient();
    await supabase
      .from("office_expenses")
      .update({ paid: true, paid_on: new Date().toISOString().slice(0, 10), updated_at: new Date().toISOString() })
      .eq("id", id);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Office Expenses</h1>
          {unpaid.length > 0 && (
            <p className="text-sm text-muted-foreground">
              Unpaid: {formatINR(totalUnpaid)} ({unpaid.length} items)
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
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editExpense ? "Edit Expense" : "New Expense"}</DialogTitle>
              </DialogHeader>
              <ExpenseForm
                item={editExpense}
                templates={initialTemplates}
                onDone={closeExpense}
              />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {unpaid.length > 0 && (
        <>
          <h2 className="text-lg font-medium">Unpaid</h2>
          <ExpenseTable
            items={unpaid}
            onMarkPaid={markPaid}
            onEdit={(e) => {
              setEditExpense(e);
              setExpenseOpen(true);
            }}
          />
        </>
      )}

      {paid.length > 0 && (
        <>
          <Separator />
          <h2 className="text-lg font-medium">Paid</h2>
          <ExpenseTable items={paid} />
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
  onMarkPaid?: (id: string) => void;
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
            <TableCell className="text-right">{formatINR(Number(e.amount))}</TableCell>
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
                  <Button variant="outline" size="sm" onClick={() => onMarkPaid(e.id)}>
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
  const [dueOn, setDueOn] = useState(item?.due_on ?? new Date().toISOString().slice(0, 10));
  const [templateId, setTemplateId] = useState(item?.template_id ?? "none");
  const [loading, setLoading] = useState(false);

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
    const supabase = createClient();

    const row = {
      name,
      amount: parseFloat(amount),
      due_on: dueOn,
      template_id: templateId === "none" ? null : templateId,
    };

    if (item) {
      await supabase
        .from("office_expenses")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", item.id);
    } else {
      await supabase.from("office_expenses").insert(row);
    }

    setLoading(false);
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
                  {t.name} — {formatINR(Number(t.amount))}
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
        <Label>Amount (₹)</Label>
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Due On</Label>
        <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} required />
      </div>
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

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();
    await supabase.from("office_expense_templates").insert({
      name,
      amount: parseFloat(amount),
      day_of_month: parseInt(dayOfMonth),
    });
    setName("");
    setAmount("");
    setDayOfMonth("1");
    setLoading(false);
    onDone();
  }

  async function toggleActive(id: string, active: boolean) {
    const supabase = createClient();
    await supabase
      .from("office_expense_templates")
      .update({ active: !active, updated_at: new Date().toISOString() })
      .eq("id", id);
    onDone();
  }

  return (
    <div className="space-y-4">
      {templates.length > 0 && (
        <div className="space-y-2">
          {templates.map((t) => (
            <div key={t.id} className="flex items-center justify-between text-sm">
              <span className={t.active ? "" : "line-through text-muted-foreground"}>
                {t.name} — {formatINR(Number(t.amount))} (day {t.day_of_month})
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
          <Input
            type="number"
            step="0.01"
            min="0.01"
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
        <Button type="submit" size="sm" disabled={loading}>
          {loading ? "Adding…" : "Add Template"}
        </Button>
      </form>
    </div>
  );
}
