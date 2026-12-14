"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Car, CarKind } from "@/lib/types";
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
import { Plus } from "lucide-react";
import { PageHeader, Money, StatusChip } from "@/components/app";

const KIND_LABELS: Record<CarKind, string> = {
  company_owned: "Company",
  investor_funded: "Investor",
};

export function CarsList({ initialData }: { initialData: Car[] }) {
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Car | null>(null);
  const router = useRouter();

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
      <PageHeader
        title="Cars"
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button size="sm" onClick={handleNew} />}>
              <Plus size={16} className="mr-1" />
              Add car
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editItem ? "Edit car" : "New car"}</DialogTitle>
              </DialogHeader>
              <CarForm item={editItem} onDone={handleClose} />
            </DialogContent>
          </Dialog>
        }
      />

      {initialData.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-muted-foreground">No cars yet. Add your first car to get started.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {initialData.map((car) => (
            <Link
              key={car.id}
              href={`/cars/${car.id}`}
              className="flex flex-col gap-2 rounded-lg border bg-card p-4 hover:border-primary/30 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate">
                    {[car.year, car.make, car.model].filter(Boolean).join(" ") || "—"}
                  </p>
                  {car.reg_no && (
                    <p className="text-xs text-muted-foreground font-mono">{car.reg_no}</p>
                  )}
                </div>
                <StatusChip status={car.status} />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-xs text-muted-foreground">
                  {KIND_LABELS[car.kind]}
                </span>
                <Money amount={Number(car.purchase_price)} decimals={false} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function CarForm({
  item,
  onDone,
}: {
  item: Car | null;
  onDone: () => void;
}) {
  const [kind, setKind] = useState<CarKind>(item?.kind ?? "company_owned");
  const [regNo, setRegNo] = useState(item?.reg_no ?? "");
  const [make, setMake] = useState(item?.make ?? "");
  const [model, setModel] = useState(item?.model ?? "");
  const [year, setYear] = useState(item?.year ? String(item.year) : "");
  const [purchasePrice, setPurchasePrice] = useState(
    item ? String(item.purchase_price) : ""
  );
  const [listedPrice, setListedPrice] = useState(
    item?.listed_price ? String(item.listed_price) : ""
  );
  const [profitPct, setProfitPct] = useState(
    item ? String(item.profit_pct_company) : "50"
  );
  const [lossPct, setLossPct] = useState(
    item ? String(item.loss_pct_company) : "50"
  );
  const [purchasedOn, setPurchasedOn] = useState(
    item?.purchased_on ?? new Date().toISOString().slice(0, 10)
  );
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();

    const row = {
      kind,
      reg_no: regNo || null,
      make: make || null,
      model: model || null,
      year: year ? parseInt(year) : null,
      purchase_price: parseFloat(purchasePrice),
      listed_price: listedPrice ? parseFloat(listedPrice) : null,
      profit_pct_company: parseFloat(profitPct),
      loss_pct_company: parseFloat(lossPct),
      purchased_on: purchasedOn,
    };

    if (item) {
      await supabase
        .from("cars")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", item.id);
    } else {
      await supabase.from("cars").insert(row);
    }

    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-h-[70vh] overflow-y-auto">
      <div className="flex flex-col gap-2">
        <Label>Type</Label>
        <Select value={kind} onValueChange={(v) => v && setKind(v as CarKind)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-[60]">
            <SelectItem value="company_owned">Company owned</SelectItem>
            <SelectItem value="investor_funded">Investor funded</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Registration no.</Label>
          <Input value={regNo} onChange={(e) => setRegNo(e.target.value)} className="text-[16px]" />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Year</Label>
          <Input
            type="number"
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="text-[16px]"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Make</Label>
          <Input value={make} onChange={(e) => setMake(e.target.value)} className="text-[16px]" />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Model</Label>
          <Input value={model} onChange={(e) => setModel(e.target.value)} className="text-[16px]" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Purchase price (₹)</Label>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(e.target.value)}
            required
            className="text-[16px]"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Listed price (₹)</Label>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            value={listedPrice}
            onChange={(e) => setListedPrice(e.target.value)}
            className="text-[16px]"
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Company profit %</Label>
          <Input
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={profitPct}
            onChange={(e) => setProfitPct(e.target.value)}
            required
            className="text-[16px]"
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Company loss %</Label>
          <Input
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={lossPct}
            onChange={(e) => setLossPct(e.target.value)}
            required
            className="text-[16px]"
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Purchased on</Label>
        <Input
          type="date"
          value={purchasedOn}
          onChange={(e) => setPurchasedOn(e.target.value)}
          required
          className="text-[16px]"
        />
      </div>
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : item ? "Update" : "Add car"}
      </Button>
    </form>
  );
}
