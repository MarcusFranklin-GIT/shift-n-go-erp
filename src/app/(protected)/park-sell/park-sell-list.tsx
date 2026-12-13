"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { PsCar, PsCarStatus } from "@/lib/types";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const STATUS_COLORS: Record<PsCarStatus, string> = {
  Available: "default",
  Reserved: "secondary",
  Sold: "destructive",
  Unavailable: "outline",
};

export function ParkSellList({ initialData }: { initialData: PsCar[] }) {
  const [addOpen, setAddOpen] = useState(false);
  const [editItem, setEditItem] = useState<PsCar | null>(null);
  const [saleItem, setSaleItem] = useState<PsCar | null>(null);
  const router = useRouter();

  function handleNew() {
    setEditItem(null);
    setAddOpen(true);
  }

  function handleEdit(item: PsCar) {
    setEditItem(item);
    setAddOpen(true);
  }

  function handleClose() {
    setAddOpen(false);
    setEditItem(null);
    setSaleItem(null);
    router.refresh();
  }

  async function handleStatusChange(car: PsCar, newStatus: PsCarStatus) {
    const supabase = createClient();
    await supabase
      .from("ps_cars")
      .update({ status: newStatus, updated_at: new Date().toISOString() })
      .eq("id", car.id);
    router.refresh();
  }

  async function handleCancelSale(car: PsCar) {
    const supabase = createClient();
    await supabase.rpc("cancel_ps_sale", { p_car_id: car.id });
    router.refresh();
  }

  const soldCars = initialData.filter((c) => c.status === "Sold");
  const totalIncome = soldCars.reduce(
    (sum, c) => sum + (Number(c.final_price) - Number(c.owner_price)),
    0
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Park & Sell</h1>
          <p className="text-sm text-muted-foreground">
            {initialData.length} car{initialData.length !== 1 && "s"} ·{" "}
            Income from sold: {formatINR(totalIncome)}
          </p>
        </div>
        <Dialog open={addOpen} onOpenChange={setAddOpen}>
          <DialogTrigger render={<Button onClick={handleNew} />}>Add Car</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editItem ? "Edit Car" : "New Car"}</DialogTitle>
            </DialogHeader>
            <CarForm item={editItem} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      <Dialog open={!!saleItem} onOpenChange={(o) => !o && setSaleItem(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record Sale</DialogTitle>
          </DialogHeader>
          {saleItem && <SaleForm car={saleItem} onDone={handleClose} />}
        </DialogContent>
      </Dialog>

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No cars listed yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Owner</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead className="text-right">Owner Price</TableHead>
              <TableHead className="text-right">Listed Price</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Final Price</TableHead>
              <TableHead className="text-right">Income</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialData.map((car) => (
              <TableRow key={car.id}>
                <TableCell className="font-medium">{car.owner_name}</TableCell>
                <TableCell>{car.owner_phone ?? "—"}</TableCell>
                <TableCell className="text-right">
                  {formatINR(Number(car.owner_price))}
                </TableCell>
                <TableCell className="text-right">
                  {formatINR(Number(car.listed_price))}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={STATUS_COLORS[car.status] as "default" | "secondary" | "destructive" | "outline"}
                  >
                    {car.status}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {car.final_price ? formatINR(Number(car.final_price)) : "—"}
                </TableCell>
                <TableCell className="text-right">
                  {car.status === "Sold" && car.final_price
                    ? formatINR(Number(car.final_price) - Number(car.owner_price))
                    : "—"}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    {car.status === "Available" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleStatusChange(car, "Reserved")}
                        >
                          Reserve
                        </Button>
                        <Button size="sm" onClick={() => setSaleItem(car)}>
                          Sell
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => handleStatusChange(car, "Unavailable")}
                        >
                          Unavailable
                        </Button>
                      </>
                    )}
                    {car.status === "Reserved" && (
                      <>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleStatusChange(car, "Available")}
                        >
                          Unreserve
                        </Button>
                        <Button size="sm" onClick={() => setSaleItem(car)}>
                          Sell
                        </Button>
                      </>
                    )}
                    {car.status === "Sold" && (
                      <Button variant="outline" size="sm" onClick={() => handleCancelSale(car)}>
                        Cancel Sale
                      </Button>
                    )}
                    {car.status === "Unavailable" && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleStatusChange(car, "Available")}
                      >
                        Relist
                      </Button>
                    )}
                    {car.status !== "Sold" && (
                      <Button variant="ghost" size="sm" onClick={() => handleEdit(car)}>
                        Edit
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

function CarForm({ item, onDone }: { item: PsCar | null; onDone: () => void }) {
  const [ownerName, setOwnerName] = useState(item?.owner_name ?? "");
  const [ownerPhone, setOwnerPhone] = useState(item?.owner_phone ?? "");
  const [ownerPrice, setOwnerPrice] = useState(item ? String(item.owner_price) : "");
  const [listedPrice, setListedPrice] = useState(item ? String(item.listed_price) : "");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();

    const row = {
      owner_name: ownerName,
      owner_phone: ownerPhone || null,
      owner_price: parseFloat(ownerPrice),
      listed_price: parseFloat(listedPrice),
    };

    if (item) {
      await supabase
        .from("ps_cars")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", item.id);
    } else {
      await supabase.from("ps_cars").insert(row);
    }

    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Owner Name</Label>
        <Input value={ownerName} onChange={(e) => setOwnerName(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Owner Phone</Label>
        <Input value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Owner Price (₹)</Label>
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={ownerPrice}
          onChange={(e) => setOwnerPrice(e.target.value)}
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
          required
        />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add Car"}
      </Button>
    </form>
  );
}

function SaleForm({ car, onDone }: { car: PsCar; onDone: () => void }) {
  const [finalPrice, setFinalPrice] = useState(String(car.listed_price));
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();

    await supabase.rpc("record_ps_sale", {
      p_car_id: car.id,
      p_final_price: parseFloat(finalPrice),
    });

    setLoading(false);
    onDone();
  }

  const income = parseFloat(finalPrice) - Number(car.owner_price);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Owner: {car.owner_name} · Owner price: {formatINR(Number(car.owner_price))}
      </p>
      <div className="flex flex-col gap-2">
        <Label>Final Sale Price (₹)</Label>
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={finalPrice}
          onChange={(e) => setFinalPrice(e.target.value)}
          required
        />
      </div>
      {!isNaN(income) && (
        <p className="text-sm">
          Income: <span className={income >= 0 ? "text-green-600" : "text-red-600"}>{formatINR(income)}</span>
        </p>
      )}
      <Button type="submit" disabled={loading}>
        {loading ? "Recording…" : "Confirm Sale"}
      </Button>
    </form>
  );
}
