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
import { Plus } from "lucide-react";
import { PageHeader } from "@/components/app";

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
      <PageHeader
        title="Investors"
        action={
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button size="sm" onClick={handleNew} />}>
              <Plus size={16} className="mr-1" />
              Add investor
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editItem ? "Edit investor" : "New investor"}</DialogTitle>
              </DialogHeader>
              <InvestorForm item={editItem} onDone={handleClose} />
            </DialogContent>
          </Dialog>
        }
      />

      {initialData.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-muted-foreground">No investors yet. Add your first investor to get started.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {initialData.map((inv) => (
            <button
              key={inv.id}
              onClick={() => handleEdit(inv)}
              className="flex items-center justify-between gap-3 rounded-lg border bg-card p-4 text-left hover:border-primary/30 transition-colors"
            >
              <div className="min-w-0">
                <p className="font-medium text-sm">{inv.name}</p>
                {inv.phone && (
                  <p className="text-xs text-muted-foreground">{inv.phone}</p>
                )}
              </div>
              {inv.notes && (
                <span className="text-xs text-muted-foreground truncate max-w-[150px]">{inv.notes}</span>
              )}
            </button>
          ))}
        </div>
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
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : item ? "Update" : "Add investor"}
      </Button>
    </form>
  );
}
