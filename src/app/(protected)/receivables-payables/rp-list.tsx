"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ReceivablePayable, RPDirection } from "@/lib/types";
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

export function RPList({
  initialData,
  totalReceivable,
  totalPayable,
}: {
  initialData: ReceivablePayable[];
  totalReceivable: number;
  totalPayable: number;
}) {
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<ReceivablePayable | null>(null);
  const router = useRouter();
  const [settling, setSettling] = useState<ReceivablePayable | null>(null);

  const receivables = initialData.filter((r) => r.direction === "receivable");
  const payables = initialData.filter((r) => r.direction === "payable");

  function handleClose() {
    setOpen(false);
    setEditItem(null);
    router.refresh();
  }

  function settled() {
    setSettling(null);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Receivables & Payables</h1>
          <p className="text-sm text-muted-foreground">
            To receive: <Money amount={totalReceivable} className="text-sm" /> · To pay: <Money amount={totalPayable} className="text-sm" />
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
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editItem ? "Edit Entry" : "New Entry"}</DialogTitle>
            </DialogHeader>
            <RPForm key={editItem?.id ?? "new"} item={editItem} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      <Dialog open={!!settling} onOpenChange={(o) => !o && setSettling(null)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Settle {settling?.direction} ({settling?.counterparty})
            </DialogTitle>
          </DialogHeader>
          {settling && (
            <SplitConfirmForm
              total={String(settling.amount)}
              action="Settle"
              onDone={settled}
              write={({ cash, bank }) =>
                createClient()
                  .from("receivables_payables")
                  .update({
                    settled: true,
                    settled_on: todayIST(),
                    cash_amount: cash,
                    bank_amount: bank,
                    updated_at: new Date().toISOString(),
                  })
                  .eq("id", settling.id)
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Section
        title="Receivables"
        items={receivables}
        onSettle={setSettling}
        onEdit={(item) => {
          setEditItem(item);
          setOpen(true);
        }}
      />

      <Separator />

      <Section
        title="Payables"
        items={payables}
        onSettle={setSettling}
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
  onSettle: (item: ReceivablePayable) => void;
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
              <TableCell className="text-right"><Money amount={Number(r.amount)} /></TableCell>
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
                  <Button variant="outline" size="sm" onClick={() => onSettle(r)}>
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
  const [split, setSplit] = useState(splitFrom(item?.cash_amount, item?.bank_amount));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();

    const row = {
      direction,
      counterparty,
      description: description || null,
      amount: parseINR(amount),
      due_on: dueOn || null,
    };
    const { cash, bank } = splitValues(split);

    const { error: writeError } = item
      ? await supabase
          .from("receivables_payables")
          .update({
            ...row,
            ...(item.settled && { cash_amount: cash, bank_amount: bank }),
            updated_at: new Date().toISOString(),
          })
          .eq("id", item.id)
      : await supabase.from("receivables_payables").insert(row);

    setLoading(false);
    if (writeError) {
      setError(writeError.message);
      return;
    }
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
        <Label>Amount</Label>
        <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Due On</Label>
        <Input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} />
      </div>
      {item?.settled && <CashBankSplit total={amount} value={split} onChange={setSplit} />}
      <FormError message={error} />
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add"}
      </Button>
    </form>
  );
}
