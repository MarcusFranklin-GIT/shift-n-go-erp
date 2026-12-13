"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Car, CarKind } from "@/lib/types";
import { formatINR } from "@/lib/format";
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

const KIND_LABELS: Record<CarKind, string> = {
  company_owned: "Company",
  investor_funded: "Investor-Funded",
};

export function CarsList({ initialData }: { initialData: Car[] }) {
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Car | null>(null);
  const router = useRouter();

  function handleNew() {
    setEditItem(null);
    setOpen(true);
  }

  function handleEdit(item: Car) {
    setEditItem(item);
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
          <h1 className="text-xl font-semibold">Cars</h1>
          <p className="text-sm text-muted-foreground">
            {initialData.length} car{initialData.length !== 1 && "s"}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button onClick={handleNew} />}>Add Car</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editItem ? "Edit Car" : "New Car"}</DialogTitle>
            </DialogHeader>
            <CarForm item={editItem} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No cars yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Vehicle</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Purchase</TableHead>
              <TableHead className="text-right">Listed</TableHead>
              <TableHead>Split (P/L)</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialData.map((car) => (
              <TableRow key={car.id}>
                <TableCell className="font-medium">
                  <Link href={`/cars/${car.id}`} className="hover:underline">
                    {[car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || "—"}
                  </Link>
                  {car.reg_no && (
                    <span className="ml-2 text-xs text-muted-foreground">{car.reg_no}</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant="secondary">{KIND_LABELS[car.kind]}</Badge>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      car.status === "Available"
                        ? "default"
                        : car.status === "Reserved"
                          ? "secondary"
                          : "destructive"
                    }
                  >
                    {car.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {formatINR(Number(car.purchase_price))}
                </TableCell>
                <TableCell className="text-right">
                  {car.listed_price ? formatINR(Number(car.listed_price)) : "—"}
                </TableCell>
                <TableCell>
                  {Number(car.profit_pct_company)}/{Number(car.loss_pct_company)}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    <Button variant="ghost" size="sm" onClick={() => handleEdit(car)}>
                      Edit
                    </Button>
                    <Link
                      href={`/cars/${car.id}`}
                      className="inline-flex items-center justify-center rounded-md border border-input bg-background px-3 h-8 text-sm hover:bg-accent hover:text-accent-foreground"
                    >
                      Detail
                    </Link>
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
          <SelectContent>
            <SelectItem value="company_owned">Company Owned</SelectItem>
            <SelectItem value="investor_funded">Investor Funded</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Registration No.</Label>
          <Input value={regNo} onChange={(e) => setRegNo(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Year</Label>
          <Input
            type="number"
            value={year}
            onChange={(e) => setYear(e.target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Make</Label>
          <Input value={make} onChange={(e) => setMake(e.target.value)} />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Model</Label>
          <Input value={model} onChange={(e) => setModel(e.target.value)} />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Purchase Price (₹)</Label>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(e.target.value)}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Listed Price (₹)</Label>
          <Input
            type="number"
            step="0.01"
            min="0.01"
            value={listedPrice}
            onChange={(e) => setListedPrice(e.target.value)}
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <Label>Company Profit %</Label>
          <Input
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={profitPct}
            onChange={(e) => setProfitPct(e.target.value)}
            required
          />
        </div>
        <div className="flex flex-col gap-2">
          <Label>Company Loss %</Label>
          <Input
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={lossPct}
            onChange={(e) => setLossPct(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Purchased On</Label>
        <Input
          type="date"
          value={purchasedOn}
          onChange={(e) => setPurchasedOn(e.target.value)}
          required
        />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add Car"}
      </Button>
    </form>
  );
}
