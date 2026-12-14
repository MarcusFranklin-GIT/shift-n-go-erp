"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { CapitalAccount, ConfidentialProfit, Car } from "@/lib/types";
import { formatDate, parseINR, todayIST } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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

const ACCOUNTS: Record<CapitalAccount, string> = { cash: "Cash", bank: "Bank" };

type CarOption = Pick<Car, "id" | "make" | "model" | "year" | "reg_no">;

function carLabel(car: CarOption): string {
  return [car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || car.id.slice(0, 8);
}

export function ConfidentialList({
  initialData,
  cars,
  total,
}: {
  initialData: ConfidentialProfit[];
  cars: CarOption[];
  total: number;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const [removeError, setRemoveError] = useState<string | null>(null);

  function handleClose() {
    setOpen(false);
    router.refresh();
  }

  async function handleRemove(id: string) {
    const supabase = createClient();
    setRemoveError(null);
    const { error: writeError } = await supabase.rpc("remove_confidential_profit", { p_id: id });
    if (writeError) setRemoveError(writeError.message);
    else router.refresh();
  }

  const carMap = new Map(cars.map((c) => [c.id, c]));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Confidential Profit</h1>
          <p className="text-sm text-muted-foreground">
            Owner-only earnings · Total: <Money amount={total} className="text-sm" />
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button onClick={() => setOpen(true)} />}>
            Add Earning
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Confidential Profit</DialogTitle>
            </DialogHeader>
            <ProfitForm cars={cars} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      <FormError message={removeError} />

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No confidential earnings yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Car</TableHead>
              <TableHead>Note</TableHead>
              <TableHead>Account</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialData.map((p) => {
              const car = p.car_id ? carMap.get(p.car_id) : null;
              return (
                <TableRow key={p.id}>
                  <TableCell>{formatDate(p.date)}</TableCell>
                  <TableCell>{car ? carLabel(car) : "—"}</TableCell>
                  <TableCell>{p.note ?? "—"}</TableCell>
                  <TableCell>{ACCOUNTS[p.account]}</TableCell>
                  <TableCell className="text-right"><Money amount={Number(p.amount)} /></TableCell>
                  <TableCell>
                    <Button variant="ghost" size="sm" onClick={() => handleRemove(p.id)}>
                      Remove
                    </Button>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function ProfitForm({ cars, onDone }: { cars: CarOption[]; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [carId, setCarId] = useState<string>("none");
  const [note, setNote] = useState("");
  const [account, setAccount] = useState<CapitalAccount>("cash");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: writeError } = await supabase.rpc("record_confidential_profit", {
      p_amount: parseINR(amount),
      p_date: date,
      p_car_id: carId === "none" ? null : carId,
      p_note: note || null,
      p_account: account,
    });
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
        <Label>Amount</Label>
        <MoneyInput value={amount} onChange={(e) => setAmount(e.target.value)} required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Account</Label>
        <Select items={ACCOUNTS} value={account} onValueChange={(v) => v && setAccount(v as CapitalAccount)}>
          <SelectTrigger aria-label="Account" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(ACCOUNTS).map(([v, label]) => (
              <SelectItem key={v} value={v}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Car (optional)</Label>
        <Select value={carId} onValueChange={(v) => v && setCarId(v)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No car</SelectItem>
            {cars.map((c) => (
              <SelectItem key={c.id} value={c.id}>
                {carLabel(c)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Note</Label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <FormError message={error} />
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : "Record"}
      </Button>
    </form>
  );
}
