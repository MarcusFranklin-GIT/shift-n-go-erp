"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { Tone } from "@/lib/tones";
import { Alert } from "./alert";

const confirmClass: Record<Tone, string> = {
  neutral: "",
  primary: "",
  info: "",
  success: "bg-success text-success-foreground hover:bg-success/85",
  warning: "bg-warning text-warning-foreground hover:bg-warning/85",
  danger:
    "bg-destructive text-primary-foreground hover:bg-destructive/85 dark:bg-destructive dark:hover:bg-destructive/85",
};

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A single button element that opens the dialog. */
  trigger?: React.ReactElement;
  tone?: Tone;
  title: React.ReactNode;
  /** Say what happens and name the amounts. */
  description: React.ReactNode;
  /** A verb, e.g. "Record sale". */
  confirmLabel: string;
  cancelLabel?: string;
  /** Resolve to an error message to keep the dialog open, or null to close it. */
  onConfirm: () => Promise<string | null>;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  trigger,
  tone = "primary",
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  onConfirm,
}: ConfirmDialogProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);

  if (!open && error && !pending) setError(null);

  async function confirm() {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(null);
    let message: string | null;
    try {
      message = await onConfirm();
    } catch {
      message = "Could not complete this. Check your connection and try again.";
    }
    running.current = false;
    setPending(false);
    setError(message);
    if (message === null) onOpenChange(false);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // No dismissing while the write is in flight.
        if (!running.current) onOpenChange(next);
      }}
    >
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {error && <Alert tone="danger">{error}</Alert>}
        <DialogFooter>
          <Button variant="outline" className="h-11" disabled={pending} onClick={() => onOpenChange(false)}>
            {cancelLabel}
          </Button>
          <Button className={`h-auto min-h-11 py-2 whitespace-normal ${confirmClass[tone]}`} disabled={pending} aria-busy={pending} onClick={confirm}>
            {pending ? "Working…" : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
