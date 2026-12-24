import Link from "next/link";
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
  className?: string;
}

export function StatCard({ label, value, sub, badge, tone, href, className }: StatCardProps) {
  const card = (
    <SurfaceCard
      tone={tone}
      className={cn(
        "@container flex flex-col gap-1",
        href && "h-full transition-[color,border-color,box-shadow] group-hover:border-primary group-hover:shadow-md",
        className,
      )}
    >
      <span className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        {badge}
      </span>
      {/* Shrinks with the card, so crore amounts fit two-up on a phone. */}
      <span className="text-[clamp(0.8125rem,11.5cqi,1.25rem)] font-bold tabular-nums">{value}</span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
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
