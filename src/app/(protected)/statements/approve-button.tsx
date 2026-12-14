"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatDate, formatINR } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { useAction } from "@/components/app/use-action";

export function ApproveButton({
  statementId,
  investor,
  from,
  to,
  closing,
}: {
  statementId: string;
  investor: string;
  from: string;
  to: string;
  closing: number | null;
}) {
  const [open, setOpen] = useState(false);
  const { run } = useAction();

  return (
    <>
      <Button className="h-11" onClick={() => setOpen(true)}>
        Approve
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Approve this statement?"
        description={`${investor}, ${formatDate(from)} to ${formatDate(to)}, closing balance ${formatINR(closing ?? 0)}. An approved statement is frozen and cannot be changed.`}
        confirmLabel="Approve statement"
        onConfirm={() =>
          run(() => createClient().rpc("approve_statement", { p_statement_id: statementId }))
        }
      />
    </>
  );
}
