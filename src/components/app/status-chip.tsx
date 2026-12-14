import { cn } from "@/lib/utils";

const styles: Record<string, string> = {
  Available: "bg-success/10 text-success border-success/20",
  Reserved: "bg-warning/10 text-warning-foreground border-warning/30",
  Sold: "bg-muted text-muted-foreground border-border",
  Unavailable: "bg-background text-destructive border-destructive/30",
};

interface StatusChipProps {
  status: string;
  className?: string;
}

export function StatusChip({ status, className }: StatusChipProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[status] ?? "bg-muted text-muted-foreground border-border",
        className,
      )}
    >
      {status}
    </span>
  );
}
