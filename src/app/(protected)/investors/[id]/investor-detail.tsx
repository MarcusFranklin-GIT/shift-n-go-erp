"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { InvestorPosition, LedgerEntry, Party } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { ArrowLeft, Plus, Minus, AlertTriangle } from "lucide-react";
import Link from "next/link";
import { PageHeader, StatCard, Money, MoneyInput, FormError } from "@/components/app";
import { formatDate, parseAmount, todayIST } from "@/lib/format";

const TYPE_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  profit_share: "Profit share",
  loss_share: "Loss share",
  capital_in: "Capital in",
  capital_return: "Capital return",
  loss_absorbed: "Loss absorbed",
  payout: "Payout",
  reinvest: "Reinvest",
};

interface Props {
  party: Party;
  position: InvestorPosition | null;
  ledgerEntries: LedgerEntry[];
}

export function InvestorDetail({ party, position, ledgerEntries }: Props) {
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const router = useRouter();
  const pos = position;

  function handleDone() {
    setDepositOpen(false);
    setWithdrawOpen(false);
    router.refresh();
  }

  const freeBalance = pos ? Number(pos.free_balance) : 0;
  const canWithdraw = freeBalance > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/investors" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft size={20} />
        </Link>
        <PageHeader
          title={party.name}
          action={
            <div className="flex gap-2">
              <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
                <DialogTrigger render={<Button size="sm" variant="outline" />}>
                  <Plus size={16} className="mr-1" />
                  Deposit
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Add investment</DialogTitle>
                  </DialogHeader>
                  <TransactionForm
                    partyId={party.id}
                    type="deposit"
                    onDone={handleDone}
                  />
                </DialogContent>
              </Dialog>
              <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
                <DialogTrigger disabled={!canWithdraw} render={<Button size="sm" variant="outline" />}>
                  <Minus size={16} className="mr-1" />
                  Withdraw
                </DialogTrigger>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle>Withdraw</DialogTitle>
                  </DialogHeader>
                  <TransactionForm
                    partyId={party.id}
                    type="withdrawal"
                    maxAmount={freeBalance}
                    onDone={handleDone}
                  />
                </DialogContent>
              </Dialog>
            </div>
          }
          className="flex-1"
        />
      </div>

      {party.phone && (
        <p className="text-sm text-muted-foreground -mt-4">{party.phone}</p>
      )}

      {/* Balance card */}
      {pos && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Total capital" value={<Money amount={Number(pos.total_capital)} />} />
          <StatCard label="In cars" value={<Money amount={Number(pos.in_cars)} />} />
          <StatCard
            label="Free balance"
            value={
              <span className="flex items-center gap-1">
                <Money amount={freeBalance} />
                {freeBalance < 0 && <AlertTriangle size={14} className="text-warning" />}
              </span>
            }
          />
          <StatCard label="Net value" value={<Money amount={Number(pos.net_value)} />} />
        </div>
      )}

      {pos && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Deposited" value={<Money amount={Number(pos.deposited)} />} />
          <StatCard label="Withdrawn" value={<Money amount={Number(pos.withdrawn)} />} />
          <StatCard label="Profit" value={<Money amount={Number(pos.profit)} />} />
          <StatCard label="Loss" value={<Money amount={Number(pos.loss)} />} />
        </div>
      )}

      {freeBalance < 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
          <AlertTriangle size={16} className="text-warning shrink-0 mt-0.5" />
          <span>Free balance is negative. This investor cannot invest or withdraw until it recovers.</span>
        </div>
      )}

      {/* Ledger history */}
      <div className="space-y-3">
        <h2 className="text-sm font-medium text-muted-foreground">History</h2>
        {ledgerEntries.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4 text-center">No transactions yet.</p>
        ) : (
          <div className="flex flex-col divide-y rounded-lg border bg-card">
            {ledgerEntries.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{TYPE_LABELS[entry.type] ?? entry.type}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(entry.date)}
                    {entry.ref && entry.ref !== entry.type && ` · ${entry.ref}`}
                  </p>
                </div>
                <Money amount={Number(entry.amount)} sign className="text-sm font-medium" />
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function TransactionForm({
  partyId,
  type,
  maxAmount,
  onDone,
}: {
  partyId: string;
  type: "deposit" | "withdrawal";
  maxAmount?: number;
  onDone: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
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
    const rpcName = type === "deposit" ? "record_investor_deposit" : "record_investor_withdrawal";
    const { error: rpcError } = await supabase.rpc(rpcName, {
      p_party_id: partyId,
      p_amount: value,
      p_date: todayIST(),
      p_note: note || null,
    });

    setLoading(false);
    if (rpcError) {
      setError(rpcError.message);
    } else {
      onDone();
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <FormError message={error} />
      <div className="flex flex-col gap-2">
        <Label>Amount</Label>
        <MoneyInput
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
        {type === "withdrawal" && maxAmount !== undefined && (
          <p className="text-xs text-muted-foreground">
            Available: <Money amount={maxAmount} className="text-xs" />
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label>Note</Label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} className="text-[16px]" />
      </div>
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading
          ? "Saving…"
          : type === "deposit"
            ? "Record deposit"
            : "Record withdrawal"}
      </Button>
    </form>
  );
}
