import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface FormActionsProps {
  submitLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  disabled?: boolean;
  /** Set when the row sits outside its <form>, e.g. in a Drawer footer. */
  formId?: string;
  onCancel?: () => void;
  cancelLabel?: string;
  className?: string;
}

/** Stacked with submit on top on phone; submit on the right from sm. */
export function FormActions({
  submitLabel,
  pendingLabel = "Saving…",
  pending = false,
  disabled = false,
  formId,
  onCancel,
  cancelLabel = "Cancel",
  className,
}: FormActionsProps) {
  return (
    <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)}>
      {onCancel && (
        <Button type="button" variant="outline" className="h-11 px-4" disabled={pending} onClick={onCancel}>
          {cancelLabel}
        </Button>
      )}
      <Button type="submit" form={formId} className="h-auto min-h-11 px-4 py-2 whitespace-normal" disabled={pending || disabled} aria-busy={pending}>
        {pending ? pendingLabel : submitLabel}
      </Button>
    </div>
  );
}
