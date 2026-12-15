"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Statement, Party, InvestorBalance } from "@/lib/types";
import { formatDate, parseAmount, todayIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Money, MoneyInput, FormError } from "@/components/app";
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

export function StatementsList({
  initialData,
  investors,
  balances,
}: {
  initialData: Statement[];
  investors: Party[];
  balances: InvestorBalance[];
}) {
  const [open, setOpen] = useState(false);
  const [payoutOpen, setPayoutOpen] = useState(false);
  const router = useRouter();
  const investorMap = new Map(investors.map((i) => [i.id, i]));

  function handleClose() {
    setOpen(false);
    setPayoutOpen(false);
    router.refresh();
  }

  async function handleApprove(id: string) {
    const supabase = createClient();
    await supabase.rpc("approve_statement", { p_statement_id: id });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Investor Statements</h1>
        <div className="flex gap-2">
          <Dialog open={payoutOpen} onOpenChange={setPayoutOpen}>
            <DialogTrigger render={<Button variant="outline" onClick={() => setPayoutOpen(true)} />}>
              Record Payout
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Record Payout</DialogTitle>
              </DialogHeader>
              <PayoutForm investors={investors} balances={balances} onDone={handleClose} />
            </DialogContent>
          </Dialog>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button onClick={() => setOpen(true)} />}>
              New Statement
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Statement</DialogTitle>
              </DialogHeader>
              <StatementForm investors={investors} onDone={handleClose} />
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No statements yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Investor</TableHead>
              <TableHead>Period</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialData.map((stmt) => (
              <TableRow key={stmt.id}>
                <TableCell className="font-medium">
                  {investorMap.get(stmt.party_id)?.name ?? "—"}
                </TableCell>
                <TableCell>
                  {formatDate(stmt.period_from)} – {formatDate(stmt.period_to)}
                </TableCell>
                <TableCell>
                  <Badge variant={stmt.status === "approved" ? "default" : "secondary"}>
                    {stmt.status}
                  </Badge>
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Link
                      href={`/statements/${stmt.id}`}
                      className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 h-8 text-sm hover:bg-accent hover:text-accent-foreground"
                    >
                      View
                    </Link>
                    {stmt.status === "draft" && (
                      <Button size="sm" onClick={() => handleApprove(stmt.id)}>
                        Approve
                      </Button>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function applyPreset(preset: string): { from: string; to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  if (preset === "month") {
    const prev = m === 0 ? 11 : m - 1;
    const prevY = m === 0 ? y - 1 : y;
    const lastDay = new Date(prevY, prev + 1, 0).getDate();
    return {
      from: `${prevY}-${String(prev + 1).padStart(2, "0")}-01`,
      to: `${prevY}-${String(prev + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`,
    };
  }
  if (preset === "year") {
    return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  }
  return { from: `${y}-01-01`, to: now.toISOString().slice(0, 10) };
}

function StatementForm({
  investors,
  onDone,
}: {
  investors: Party[];
  onDone: () => void;
}) {
  const [partyId, setPartyId] = useState(investors[0]?.id ?? "");
  const [periodFrom, setPeriodFrom] = useState("");
  const [periodTo, setPeriodTo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handlePreset(preset: string) {
    const { from, to } = applyPreset(preset);
    setPeriodFrom(from);
    setPeriodTo(to);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("create_statement", {
      p_party_id: partyId,
      p_period_from: periodFrom,
      p_period_to: periodTo,
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <p className="text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">{error}</p>
      )}
      <div className="flex flex-col gap-2">
        <Label>Investor</Label>
        <Select value={partyId} onValueChange={(v) => v && setPartyId(v)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {investors.map((inv) => (
              <SelectItem key={inv.id} value={inv.id}>
                {inv.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Quick period</Label>
        <div className="flex gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => handlePreset("month")}>
            Last month
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => handlePreset("year")}>
            Last year
          </Button>
          <Button type="button" size="sm" variant="outline" onClick={() => handlePreset("all")}>
            Year to date
          </Button>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Period from</Label>
        <Input type="date" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} required className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Period to</Label>
        <Input type="date" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} required className="text-[16px]" />
      </div>
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Creating…" : "Create draft"}
      </Button>
    </form>
  );
}

function PayoutForm({
  investors,
  balances,
  onDone,
}: {
  investors: Party[];
  balances: InvestorBalance[];
  onDone: () => void;
}) {
  const balanceMap = new Map(balances.map((b) => [b.party_id, Number(b.balance)]));
  const [partyId, setPartyId] = useState(investors[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [loading, setLoading] = useState(false);

  const selectedBalance = balanceMap.get(partyId) ?? 0;

  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = parseAmount(amount);
    if (!value) {
      setError("Enter an amount like 4,00,000");
      return;
    }
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("record_investor_withdrawal", {
      p_party_id: partyId,
      p_amount: value,
      p_date: date,
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <FormError message={error} />
      <div className="flex flex-col gap-2">
        <Label>Investor</Label>
        <Select value={partyId} onValueChange={(v) => v && setPartyId(v)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {investors.map((inv) => (
              <SelectItem key={inv.id} value={inv.id}>
                {inv.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">
          Balance: <Money amount={selectedBalance} className="text-xs" />
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Amount</Label>
        <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Recording…" : "Record Payout"}
      </Button>
    </form>
  );
}
