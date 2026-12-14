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
        autoComplete="off"
        className={cn("h-11 pl-7 text-base tabular-nums md:text-base", className)}
        {...props}
      />
    </div>
  );
}
