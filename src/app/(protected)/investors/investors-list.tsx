"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { InvestorPosition } from "@/lib/types";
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
import { Plus, AlertTriangle } from "lucide-react";
import { PageHeader, Money, MoneyInput, FormError } from "@/components/app";
import { parseAmount, todayIST } from "@/lib/format";

export function InvestorsList({ positions }: { positions: InvestorPosition[] }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function handleClose() {
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Investors"
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button size="sm" onClick={() => setOpen(true)} />}>
              <Plus size={16} className="mr-1" />
              Add investor
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>New investor</DialogTitle>
              </DialogHeader>
              <CreateInvestorForm onDone={handleClose} />
            </DialogContent>
          </Dialog>
        }
      />

      {positions.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-muted-foreground">No investors yet. Add your first investor to get started.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {positions.map((inv) => (
            <Link
              key={inv.party_id}
              href={`/investors/${inv.party_id}`}
              className="flex items-center justify-between gap-3 rounded-lg border bg-card p-4 hover:border-primary/30 transition-colors"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-sm">{inv.party_name}</p>
                  {Number(inv.free_balance) < 0 && (
                    <AlertTriangle size={14} className="text-warning shrink-0" />
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Free: <Money amount={Number(inv.free_balance)} className="text-xs" />
                  {" · "}
                  In cars: <Money amount={Number(inv.in_cars)} className="text-xs" />
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="text-sm font-medium tabular-nums">
                  <Money amount={Number(inv.net_value)} />
                </p>
                <p className="text-xs text-muted-foreground">Net value</p>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function CreateInvestorForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [notes, setNotes] = useState("");
  const [initialAmount, setInitialAmount] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amount = initialAmount.trim() === "" ? 0 : parseAmount(initialAmount);
    if (amount === null) {
      setError("Enter an amount like 4,00,000");
      return;
    }
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("create_investor", {
      p_name: name.trim(),
      p_phone: phone || null,
      p_notes: notes || null,
      p_initial_amount: amount,
      p_date: todayIST(),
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
        <Label>Name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} required className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Phone</Label>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Notes</Label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Initial investment</Label>
        <MoneyInput
          value={initialAmount}
          onChange={(e) => setInitialAmount(e.target.value)}
          placeholder="0"
        />
      </div>
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : "Add investor"}
      </Button>
    </form>
  );
}
