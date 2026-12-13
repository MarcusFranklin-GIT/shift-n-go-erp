"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ReceivablePayable, RPDirection } from "@/lib/types";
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

export function RPList({ initialData }: { initialData: ReceivablePayable[] }) {
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<ReceivablePayable | null>(null);
  const router = useRouter();

  const receivables = initialData.filter((r) => r.direction === "receivable");
  const payables = initialData.filter((r) => r.direction === "payable");
  const openReceivables = receivables.filter((r) => !r.settled);
  const openPayables = payables.filter((r) => !r.settled);
  const totalReceivable = openReceivables.reduce((s, r) => s + Number(r.amount), 0);
  const totalPayable = openPayables.reduce((s, r) => s + Number(r.amount), 0);

  function handleClose() {
    setOpen(false);
    setEditItem(null);
    router.refresh();
  }

  async function markSettled(id: string) {
    const supabase = createClient();
    await supabase
      .from("receivables_payables")
      .update({
        settled: true,
        settled_on: new Date().toISOString().slice(0, 10),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Receivables & Payables</h1>
          <p className="text-sm text-muted-foreground">
            To receive: {formatINR(totalReceivable)} · To pay: {formatINR(totalPayable)}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger
            render={
              <Button
                onClick={() => {
                  setEditItem(null);
                  setOpen(true);
                }}
              />
            }
          >
            Add Entry
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editItem ? "Edit Entry" : "New Entry"}</DialogTitle>
            </DialogHeader>
            <RPForm item={editItem} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      <Section
        title="Receivables"
        items={receivables}
        onSettle={markSettled}
        onEdit={(item) => {
          setEditItem(item);
          setOpen(true);
        }}
      />

      <Separator />

      <Section
        title="Payables"
        items={payables}
        onSettle={markSettled}
        onEdit={(item) => {
          setEditItem(item);
          setOpen(true);
        }}
      />

      {initialData.length === 0 && (
        <p className="text-muted-foreground">No entries yet.</p>
      )}
    </div>
  );
}

function Section({
  title,
  items,
  onSettle,
  onEdit,
}: {
  title: string;
  items: ReceivablePayable[];
  onSettle: (id: string) => void;
  onEdit: (item: ReceivablePayable) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div>
      <h2 className="text-lg font-medium mb-2">{title}</h2>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Counterparty</TableHead>
            <TableHead>Description</TableHead>
            <TableHead>Due</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead>Status</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((r) => (
            <TableRow key={r.id}>
              <TableCell>{r.counterparty}</TableCell>
              <TableCell>{r.description ?? "—"}</TableCell>
              <TableCell>{r.due_on ? formatDate(r.due_on) : "—"}</TableCell>
              <TableCell className="text-right">{formatINR(Number(r.amount))}</TableCell>
              <TableCell>
                {r.settled ? (
                  <Badge variant="secondary">
                    Settled {r.settled_on ? formatDate(r.settled_on) : ""}
                  </Badge>
                ) : (
                  <Badge variant="destructive">Open</Badge>
                )}
              </TableCell>
              <TableCell className="flex gap-1">
                {!r.settled && (
                  <Button variant="outline" size="sm" onClick={() => onSettle(r.id)}>
                    Settle
                  </Button>
                )}
                <Button variant="ghost" size="sm" onClick={() => onEdit(r)}>
                  Edit
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function RPForm({
  item,
  onDone,
}: {
  item: ReceivablePayable | null;
  onDone: () => void;
}) {
  const [direction, setDirection] = useState<RPDirection>(item?.direction ?? "receivable");
  const [counterparty, setCounterparty] = useState(item?.counterparty ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [dueOn, setDueOn] = useState(item?.due_on ?? "");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();

    const row = {
      direction,
      counterparty,
      description: description || null,
      amount: parseFloat(amount),
      due_on: dueOn || null,
    };

    if (item) {
      await supabase
        .from("receivables_payables")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", item.id);
    } else {
      await supabase.from("receivables_payables").insert(row);
    }

    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Direction</Label>
        <Select value={direction} onValueChange={(v) => v && setDirection(v as RPDirection)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="receivable">Receivable (owed to us)</SelectItem>
            <SelectItem value="payable">Payable (we owe)</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Counterparty</Label>
        <Input value={counterparty} onChange={(e) => setCounterparty(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Description</Label>
        <Input value={description} onChange={(e) => setDescription(e.target.value)} />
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
        <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add"}
      </Button>
    </form>
  );
}
