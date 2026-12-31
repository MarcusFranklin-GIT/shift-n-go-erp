"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Opens the browser's print dialog. */
export function PrintButton({ className }: { className?: string }) {
  return (
    <Button variant="outline" className={cn("h-11", className)} onClick={() => window.print()}>
      <Printer />
      Print
    </Button>
  );
}
