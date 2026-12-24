"use client";

import { cn } from "cn";

interface BrandMarkProps {
  variant?: "light" | "dark";
  className?: string;
}

export function BrandMark({ variant = "light", className }: BrandMarkProps) {
  const isOnDark = variant === "dark";

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <div
        className={cn(
          "flex flex-col leading-tight",
          isOnDark ? "text-sidebar-primary" : "text-primary",
        )}
      >
        <span className="text-base font-bold tracking-tight">
          SHIFT N&apos; GO
        </span>
        <span
          className={cn(
            "text-[10px] font-medium tracking-widest uppercase",
            isOnDark ? "text-sidebar-foreground" : "text-muted-foreground",
          )}
        >
          The car shop
        </span>
      </div>
    </div>
  );
}
