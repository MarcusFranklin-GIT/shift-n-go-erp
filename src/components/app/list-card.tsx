import Link from "next/link";
import type { Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { SurfaceCard } from "./surface-card";

interface ListCardProps {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  meta?: React.ReactNode;
  /** Trailing value, usually <Money>. */
  value?: React.ReactNode;
  badge?: React.ReactNode;
  href?: string;
  /** Needs a client component parent. Ignored when href is set. */
  onClick?: () => void;
  tone?: Tone;
  /** Buttons below the content; kept outside the clickable area. */
  actions?: React.ReactNode;
  className?: string;
}

const clickable =
  "w-full rounded-xl text-left transition-[color,background-color,border-color,box-shadow] outline-none active:bg-muted hover:border-primary hover:shadow-md focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50";

export function ListCard({
  title,
  subtitle,
  meta,
  value,
  badge,
  href,
  onClick,
  tone,
  actions,
  className,
}: ListCardProps) {
  const body = (
    <span className="flex min-h-11 items-start justify-between gap-3 p-4">
      <span className="flex min-w-0 flex-col gap-1">
        <span className="text-sm font-semibold break-words">{title}</span>
        {subtitle && <span className="text-sm text-muted-foreground">{subtitle}</span>}
        {meta && <span className="text-xs text-muted-foreground">{meta}</span>}
      </span>
      {(value || badge) && (
        <span className="flex shrink-0 flex-col items-end gap-1">
          {value && <span className="text-sm font-bold tabular-nums">{value}</span>}
          {badge}
        </span>
      )}
    </span>
  );

  return (
    <SurfaceCard tone={tone} className={cn("p-0", className)}>
      {href ? (
        <Link href={href} className={cn("block", clickable)}>
          {body}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cn("block", clickable)}>
          {body}
        </button>
      ) : (
        body
      )}
      {actions && (
        <div className="flex flex-wrap justify-end gap-2 border-t px-4 py-2">{actions}</div>
      )}
    </SurfaceCard>
  );
}
