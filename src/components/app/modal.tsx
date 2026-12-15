"use client";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { XIcon } from "lucide-react";

export interface ModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A single button element that opens the modal. */
  trigger?: React.ReactElement;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/** Short tasks. Create/edit forms go in <Drawer>. */
export function Modal({ open, onOpenChange, title, description, trigger, children, footer }: ModalProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogContent showCloseButton={false} className="flex max-h-[90dvh] flex-col sm:max-w-md">
        <DialogHeader className="pr-10">
          <DialogTitle className="leading-snug">{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <DialogClose render={<Button variant="ghost" className="absolute top-1 right-1 size-11" />}>
          <XIcon />
          <span className="sr-only">Close</span>
        </DialogClose>
        <div className="-mx-4 min-h-0 overflow-y-auto px-4 py-1">{children}</div>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
