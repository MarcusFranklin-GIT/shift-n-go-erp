import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { SurfaceCard } from "./surface-card";

interface StatCardProps {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  badge?: React.ReactNode;
  tone?: Tone;
  href?: string;
  /** Decorative chip; above the label on narrow tiles, top right on wide ones. */
  icon?: LucideIcon;
  /** "hero" is the dark, large tile for the one headline figure on a screen. */
  variant?: "default" | "hero";
  className?: string;
}

export function StatCard({
  label,
  value,
  sub,
  badge,
  tone,
  href,
  icon: Icon,
  variant = "default",
  className,
}: StatCardProps) {
  const hero = variant === "hero";
  const muted = hero ? "text-sidebar-foreground" : "text-muted-foreground";

  const heading = (
    <span className="flex items-start justify-between gap-2">
      <span className={cn("text-xs font-medium", muted)}>{label}</span>
      {badge}
    </span>
  );

  const card = (
    <SurfaceCard
      tone={tone}
      className={cn(
        "@container flex flex-col gap-1",
        hero && "brand-hero border-sidebar-border bg-sidebar p-5 text-sidebar-foreground",
        href && "h-full transition-[color,border-color,box-shadow] group-hover:border-primary group-hover:shadow-md",
        className,
      )}
    >
      {Icon ? (
        // Reversed column on narrow tiles, so the chip never takes width from the label or badge.
        <span className="flex flex-col-reverse gap-2 @[11rem]:flex-row @[11rem]:items-start @[11rem]:justify-between">
          {heading}
          <span
            aria-hidden="true"
            className={cn(
              "flex size-8 shrink-0 items-center justify-center rounded-lg text-sidebar-primary",
              hero ? "bg-sidebar-accent" : "bg-sidebar",
            )}
          >
            <Icon size={16} />
          </span>
        </span>
      ) : (
        heading
      )}
      {/* Shrinks with the card, so crore amounts fit two-up on a phone. */}
      <span
        className={cn(
          "font-bold tabular-nums",
          hero
            ? "text-[clamp(0.8125rem,11.5cqi,1.75rem)] text-sidebar-accent-foreground"
            : "text-[clamp(0.8125rem,11.5cqi,1.25rem)]",
        )}
      >
        {value}
      </span>
      {sub && <span className={cn("text-xs", muted)}>{sub}</span>}
    </SurfaceCard>
  );

  if (!href) return card;
  return (
    <Link
      href={href}
      className="group block rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {card}
    </Link>
  );
}
