"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Commission, CommissionKind } from "@/lib/types";
import { formatDate, parseINR, todayIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Money, MoneyInput, FormError } from "@/components/app";
import { CashBankSplit, splitFrom, splitValues } from "@/components/cash-bank-split";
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

const KIND_LABELS: Record<CommissionKind, string> = {
  car_deal_buyer: "Car Deal (Buyer)",
  car_deal_seller: "Car Deal (Seller)",
  loan: "Loan",
};

export function CommissionsList({ initialData, total }: { initialData: Commission[]; total: number }) {
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Commission | null>(null);
  const router = useRouter();

  function handleEdit(item: Commission) {
    setEditItem(item);
    setOpen(true);
  }

  function handleNew() {
    setEditItem(null);
    setOpen(true);
  }

  function handleClose() {
    setOpen(false);
    setEditItem(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Commissions</h1>
          <p className="text-sm text-muted-foreground">Total: <Money amount={total} className="text-sm" /></p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button onClick={handleNew} />}>
            Add Commission
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{editItem ? "Edit Commission" : "New Commission"}</DialogTitle>
            </DialogHeader>
            <CommissionForm key={editItem?.id ?? "new"} item={editItem} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No commissions yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Description</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialData.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{formatDate(c.received_on)}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{KIND_LABELS[c.kind]}</Badge>
                </TableCell>
                <TableCell>{c.description ?? "—"}</TableCell>
                <TableCell className="text-right"><Money amount={Number(c.amount)} /></TableCell>
                <TableCell>
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(c)}>
                    Edit
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function CommissionForm({
  item,
  onDone,
}: {
  item: Commission | null;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<CommissionKind>(item?.kind ?? "car_deal_buyer");
  const [description, setDescription] = useState(item?.description ?? "");
  const [amount, setAmount] = useState(item ? String(item.amount) : "");
  const [receivedOn, setReceivedOn] = useState(
    item?.received_on ?? todayIST()
  );
  const [split, setSplit] = useState(splitFrom(item?.cash_amount, item?.bank_amount));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();

    const { cash, bank } = splitValues(split);
    const row = {
      cash_amount: cash,
      bank_amount: bank,
      kind,
      description: description || null,
      amount: parseINR(amount),
      received_on: receivedOn,
    };

    const { error: writeError } = item
      ? await supabase
          .from("commissions")
          .update({ ...row, updated_at: new Date().toISOString() })
          .eq("id", item.id)
      : await supabase.from("commissions").insert(row);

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
        <Label>Type</Label>
        <Select value={kind} onValueChange={(v) => v && setKind(v as CommissionKind)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="car_deal_buyer">Car Deal (Buyer)</SelectItem>
            <SelectItem value="car_deal_seller">Car Deal (Seller)</SelectItem>
            <SelectItem value="loan">Loan</SelectItem>
          </SelectContent>
        </Select>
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
        <Label>Received On</Label>
        <Input
          type="date"
          value={receivedOn}
          onChange={(e) => setReceivedOn(e.target.value)}
          required
        />
      </div>
      <CashBankSplit total={amount} value={split} onChange={setSplit} />
      <FormError message={error} />
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add"}
      </Button>
    </form>
  );
}
