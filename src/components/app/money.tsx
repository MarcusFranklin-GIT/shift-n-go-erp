"use client";

import { formatINR, formatINRCompact } from "@/lib/format";
import { cn } from "@/lib/utils";

interface MoneyProps {
  amount: number | string;
  compact?: boolean;
  decimals?: boolean;
  sign?: boolean;
  className?: string;
}

export function Money({ amount, compact, decimals = true, sign, className }: MoneyProps) {
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  const formatted = compact ? formatINRCompact(n) : formatINR(n, decimals);
  const display = sign && n > 0 ? `+${formatted}` : formatted;

  return (
    <span
      className={cn(
        "tabular-nums whitespace-nowrap",
        sign && n > 0 && "text-success",
        sign && n < 0 && "text-destructive",
        className,
      )}
    >
      {display}
    </span>
  );
}
