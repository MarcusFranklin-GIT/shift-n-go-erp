import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";
import { BrandWatermark } from "./brand-watermark";
import { DataTable } from "./data-table";
import { StatCard } from "./stat-card";
import { SurfaceCard } from "./surface-card";

/** The printable A4 look of a statement. Nothing inside has its own background, so the watermark shows through. */

interface StatementSheetProps {
  /** Kind of statement, e.g. "Investor statement". */
  title: string;
  /** Who or what it is about. */
  subject?: React.ReactNode;
  /** Small muted line under the subject, e.g. a phone or reg no. */
  subtitle?: React.ReactNode;
  /** Right-hand column: status, period, approval date. One element per line. */
  details?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function StatementSheet({
  title,
  subject,
  subtitle,
  details,
  children,
  className,
}: StatementSheetProps) {
  return (
    <SurfaceCard
      className={cn(
        "relative isolate flex flex-col gap-4 print:isolation-auto print:border-none print:bg-transparent print:p-0",
        className,
      )}
    >
      <BrandWatermark />
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex items-start gap-3">
          <BrandMark size="lg" className="h-auto w-20" />
          <div>
            <h2 className="text-lg font-semibold">{title}</h2>
            {subject && <p className="font-medium">{subject}</p>}
            {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
          </div>
        </div>
        {details && <div className="flex flex-col items-end gap-1 text-sm">{details}</div>}
      </div>
      {children}
    </SurfaceCard>
  );
}

/** A `DataTable` that is transparent on screen and stays a table on paper. */
export function StatementTable<T>({
  className,
  ...props
}: React.ComponentProps<typeof DataTable<T>>) {
  return (
    <DataTable<T>
      {...props}
      // Paper is narrower than `lg`, so force the table when printing.
      // Smaller text and padding keep seven money columns inside an A4 page.
      // The first `bg-transparent` is for the empty state, which takes this class itself.
      className={cn(
        "bg-transparent [&_li>div]:bg-transparent [&_thead]:bg-transparent [&>div]:bg-transparent print:[&_tr]:break-inside-avoid print:[&_table]:text-xs print:[&_td]:px-1.5 print:[&_th]:px-1.5 print:[&_th]:whitespace-normal print:[&>div]:block print:[&>ul]:hidden",
        className,
      )}
    />
  );
}

/** One headline figure or total on a statement. */
export function StatementFigure({
  className,
  ...props
}: React.ComponentProps<typeof StatCard>) {
  return <StatCard {...props} className={cn("bg-transparent print:break-inside-avoid", className)} />;
}
