import { useId } from "react";
import { cn } from "@/lib/utils";

interface SectionProps {
  title: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function Section({ title, action, children, className }: SectionProps) {
  const headingId = useId();

  return (
    <section aria-labelledby={headingId} className={cn("flex flex-col gap-3", className)}>
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 print:break-after-avoid">
        <h2 id={headingId} className="text-base font-semibold tracking-tight">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
