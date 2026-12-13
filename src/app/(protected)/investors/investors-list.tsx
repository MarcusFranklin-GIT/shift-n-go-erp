"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Party } from "@/lib/types";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function InvestorsList({ initialData }: { initialData: Party[] }) {
  const [open, setOpen] = useState(false);
  const [editItem, setEditItem] = useState<Party | null>(null);
  const router = useRouter();

  function handleNew() {
    setEditItem(null);
    setOpen(true);
  }

  function handleEdit(item: Party) {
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
          <h1 className="text-xl font-semibold">Investors</h1>
          <p className="text-sm text-muted-foreground">
            {initialData.length} investor{initialData.length !== 1 && "s"}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button onClick={handleNew} />}>Add Investor</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editItem ? "Edit Investor" : "New Investor"}</DialogTitle>
            </DialogHeader>
            <InvestorForm item={editItem} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>

      {initialData.length === 0 ? (
        <p className="text-muted-foreground">No investors yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Phone</TableHead>
              <TableHead>Notes</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialData.map((inv) => (
              <TableRow key={inv.id}>
                <TableCell className="font-medium">{inv.name}</TableCell>
                <TableCell>{inv.phone ?? "—"}</TableCell>
                <TableCell>{inv.notes ?? "—"}</TableCell>
                <TableCell>
                  <Button variant="ghost" size="sm" onClick={() => handleEdit(inv)}>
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

function InvestorForm({ item, onDone }: { item: Party | null; onDone: () => void }) {
  const [name, setName] = useState(item?.name ?? "");
  const [phone, setPhone] = useState(item?.phone ?? "");
  const [notes, setNotes] = useState(item?.notes ?? "");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();

    const row = {
      kind: "investor" as const,
      name,
      phone: phone || null,
      notes: notes || null,
    };

    if (item) {
      await supabase
        .from("parties")
        .update({ ...row, updated_at: new Date().toISOString() })
        .eq("id", item.id);
    } else {
      await supabase.from("parties").insert(row);
    }

    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Name</Label>
        <Input value={name} onChange={(e) => setName(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Phone</Label>
        <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Notes</Label>
        <Input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : item ? "Update" : "Add Investor"}
      </Button>
    </form>
  );
}
