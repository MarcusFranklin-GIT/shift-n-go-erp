import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  action?: React.ReactNode;
  className?: string;
}

export function PageHeader({ title, action, className }: PageHeaderProps) {
  return (
    <div className={cn("flex items-center justify-between gap-4 pb-4", className)}>
      <h1 className="text-lg font-semibold">{title}</h1>
      {action}
    </div>
  );
}
