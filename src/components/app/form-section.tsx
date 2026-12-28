import { cn } from "@/lib/utils";

interface FormSectionProps {
  title?: string;
  children: React.ReactNode;
  className?: string;
}

export function FormSection({ title, children, className }: FormSectionProps) {
  return (
    <fieldset className={cn("flex flex-col gap-4", className)}>
      {title && (
        <legend className="text-sm font-semibold text-foreground pb-1">{title}</legend>
      )}
      {children}
    </fieldset>
  );
}
