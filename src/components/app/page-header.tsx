import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  description?: React.ReactNode;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  /** Old name for `actions`; remove once all screens use `actions`. */
  action?: React.ReactNode;
  className?: string;
}

export function PageHeader({
  title,
  description,
  backHref,
  backLabel = "Back",
  actions,
  action,
  className,
}: PageHeaderProps) {
  const trailing = actions ?? action;

  return (
    <div className={cn("flex flex-col pb-5", className)}>
      {backHref && (
        <Link
          href={backHref}
          className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1 rounded-md pr-2 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <ChevronLeft size={16} aria-hidden />
          {backLabel}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight break-words lg:text-2xl">{title}</h1>
          <div className="mt-2 h-1 w-10 rounded-full bg-primary" />
          {description && <p className="mt-2 text-sm text-muted-foreground">{description}</p>}
        </div>
        {trailing && <div className="flex flex-wrap items-center gap-2">{trailing}</div>}
      </div>
    </div>
  );
}
