"use client";

import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { type ComponentProps } from "react";

type MoneyInputProps = Omit<ComponentProps<typeof Input>, "type"> & {
  currency?: string;
};

export function MoneyInput({ currency = "₹", className, ...props }: MoneyInputProps) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm pointer-events-none">
        {currency}
      </span>
      <Input
        type="text"
        inputMode="decimal"
        className={cn("pl-7 tabular-nums text-[16px]", className)}
        {...props}
      />
    </div>
  );
}
