"use client";

import { useId, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cleanRegNo } from "@/lib/reg-no";
import { cn } from "@/lib/utils";
import { MoneyInput } from "./money-input";

export interface FieldProps {
  label: React.ReactNode;
  hint?: React.ReactNode;
  error?: React.ReactNode;
  /** Classes for the wrapper around label, control and messages. */
  className?: string;
}

export interface FieldControlProps {
  id: string;
  "aria-describedby": string | undefined;
  "aria-invalid": true | undefined;
}

export function FormField({
  label,
  hint,
  error,
  className,
  id: givenId,
  children,
}: FieldProps & { id?: string; children: (control: FieldControlProps) => React.ReactNode }) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const messageId = `${id}-message`;
  const message = error || hint;

  return (
    <div className={cn("flex min-w-0 flex-col gap-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      {children({
        id,
        "aria-describedby": message ? messageId : undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {message && (
        <p id={messageId} className={cn("text-xs", error ? "text-destructive" : "text-muted-foreground")}>
          {message}
        </p>
      )}
    </div>
  );
}

type TextFieldProps = FieldProps & Omit<ComponentProps<typeof Input>, "className">;

export function TextField({ label, hint, error, className, id, ...props }: TextFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error} className={className} id={id}>
      {(control) => <Input {...props} {...control} className="h-11 md:text-base" />}
    </FormField>
  );
}

type TextAreaFieldProps = FieldProps & Omit<ComponentProps<typeof Textarea>, "className">;

export function TextAreaField({ label, hint, error, className, id, ...props }: TextAreaFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error} className={className} id={id}>
      {(control) => <Textarea rows={3} {...props} {...control} className="md:text-base" />}
    </FormField>
  );
}

export function DateField(props: Omit<TextFieldProps, "type">) {
  return <TextField {...props} type="date" />;
}

type RegNoFieldProps = Omit<TextFieldProps, "value" | "onChange" | "onCompositionEnd" | "type"> & {
  value: string;
  onValueChange: (value: string) => void;
};

/** Registration number: only capitals and digits stay in the field. */
export function RegNoField({ onValueChange, ...props }: RegNoFieldProps) {
  function clean(input: HTMLInputElement) {
    const raw = input.value;
    const next = cleanRegNo(raw);
    if (next !== raw) {
      // Set text and cursor here, or React moves the cursor to the end.
      const cursor = cleanRegNo(raw.slice(0, input.selectionStart ?? raw.length)).length;
      input.value = next;
      input.setSelectionRange(cursor, cursor);
    }
    onValueChange(next);
  }

  return (
    <TextField
      {...props}
      autoCapitalize="characters"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      onChange={(e) => {
        // Rewriting text the keyboard is still composing doubles letters on Android.
        if ((e.nativeEvent as InputEvent).isComposing) onValueChange(e.target.value);
        else clean(e.target);
      }}
      onCompositionEnd={(e) => clean(e.currentTarget)}
    />
  );
}

type MoneyFieldProps = FieldProps & Omit<ComponentProps<typeof MoneyInput>, "className">;

/** Text input; convert the value with `toRupeeString` before sending it anywhere. */
export function MoneyField({ label, hint, error, className, id, ...props }: MoneyFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error} className={className} id={id}>
      {(control) => <MoneyInput {...props} {...control} />}
    </FormField>
  );
}
