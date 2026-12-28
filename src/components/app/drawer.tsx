"use client";

import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const widths = {
  sm: "lg:w-96",
  md: "lg:w-[30rem]",
  lg: "lg:w-[40rem]",
};

export interface DrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A single button element that opens the drawer. */
  trigger?: React.ReactElement;
  children: React.ReactNode;
  /** Stays pinned below the scrolling body. */
  footer?: React.ReactNode;
  size?: keyof typeof widths;
}

/** Default container for create/edit forms: bottom sheet on phone, right panel at lg+. */
export function Drawer({
  open,
  onOpenChange,
  title,
  description,
  trigger,
  children,
  footer,
  size = "md",
}: DrawerProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => onOpenChange(next)}>
      {trigger && <DialogTrigger render={trigger} />}
      <DialogPortal>
        <DialogOverlay />
        <DialogPrimitive.Popup
          data-slot="drawer-content"
          className={cn(
            "fixed inset-x-0 bottom-0 z-50 flex max-h-[92dvh] flex-col rounded-t-xl border-t bg-popover text-sm text-popover-foreground shadow-lg outline-none",
            "lg:inset-y-0 lg:right-0 lg:left-auto lg:max-h-none lg:rounded-none lg:border-t-0 lg:border-l",
            "duration-200 motion-reduce:animate-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-10 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-10",
            "lg:data-open:slide-in-from-bottom-0 lg:data-open:slide-in-from-right-10 lg:data-closed:slide-out-to-bottom-0 lg:data-closed:slide-out-to-right-10",
            widths[size],
          )}
        >
          <div className="flex shrink-0 items-start gap-2 border-b py-2 pr-2 pl-4">
            <div className="flex min-w-0 flex-1 flex-col gap-1 py-2">
              <DialogTitle>{title}</DialogTitle>
              <span aria-hidden="true" className="h-1 w-10 rounded-full bg-primary" />
              {description && <DialogDescription>{description}</DialogDescription>}
            </div>
            <DialogClose render={<Button variant="ghost" className="size-11" />}>
              <XIcon />
              <span className="sr-only">Close</span>
            </DialogClose>
          </div>
          <div
            className={cn(
              "min-h-0 flex-1 overflow-y-auto overscroll-contain p-4",
              !footer && "pb-[max(1rem,env(safe-area-inset-bottom))]",
            )}
          >
            {children}
          </div>
          {footer && (
            <div className="shrink-0 border-t bg-popover p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {footer}
            </div>
          )}
        </DialogPrimitive.Popup>
      </DialogPortal>
    </Dialog>
  );
}
