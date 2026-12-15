"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { todayIST } from "@/lib/date";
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
  // SQL refuses this too: entries could still be added to an unfinished period.
  const unfinished = to > todayIST();

  return (
    <>
      <div className="flex flex-col gap-1">
        <Button className="h-11" disabled={unfinished} onClick={() => setOpen(true)}>
          Approve
        </Button>
        {unfinished && (
          <p className="text-xs text-muted-foreground">Can approve on {formatDate(to)}</p>
        )}
      </div>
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
