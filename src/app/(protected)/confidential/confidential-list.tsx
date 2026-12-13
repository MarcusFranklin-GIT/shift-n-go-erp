"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { ConfidentialProfit, Car } from "@/lib/types";
import { formatINR, formatDate } from "@/lib/format";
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

type CarOption = Pick<Car, "id" | "make" | "model" | "year" | "reg_no">;

function carLabel(car: CarOption): string {
  return [car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || car.id.slice(0, 8);
}

export function ConfidentialList({
  initialData,
  cars,
}: {
  initialData: ConfidentialProfit[];
  cars: CarOption[];
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function handleClose() {
    setOpen(false);
    router.refresh();
  }

  async function handleRemove(id: string) {
    const supabase = createClient();
    await supabase.rpc("remove_confidential_profit", { p_id: id });
    router.refresh();
  }

  const carMap = new Map(cars.map((c) => [c.id, c]));
  const total = initialData.reduce((sum, p) => sum + Number(p.amount), 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Confidential Profit</h1>
          <p className="text-sm text-muted-foreground">
            Owner-only earnings · Total: {formatINR(total)}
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

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No confidential earnings yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Car</TableHead>
              <TableHead>Note</TableHead>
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
                  <TableCell className="text-right">{formatINR(Number(p.amount))}</TableCell>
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
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [carId, setCarId] = useState<string>("none");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();
    await supabase.rpc("record_confidential_profit", {
      p_amount: parseFloat(amount),
      p_date: date,
      p_car_id: carId === "none" ? null : carId,
      p_note: note || null,
    });
    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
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
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : "Record"}
      </Button>
    </form>
  );
}
