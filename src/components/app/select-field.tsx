"use client";

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FormField, type FieldProps } from "./form-field";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectFieldProps extends FieldProps {
  options: SelectOption[];
  /** "" means nothing selected. */
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  name?: string;
  id?: string;
  required?: boolean;
  disabled?: boolean;
}

export function SelectField({
  label,
  hint,
  error,
  className,
  id,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder = "Select",
  name,
  required,
  disabled,
}: SelectFieldProps) {
  return (
    <FormField label={label} hint={hint} error={error} className={className} id={id}>
      {(control) => (
        // `items` is what makes the trigger show the label instead of the raw value.
        <Select
          items={options}
          value={value === undefined ? undefined : value || null}
          defaultValue={defaultValue || null}
          onValueChange={(next) => onValueChange?.((next as string | null) ?? "")}
          name={name}
          required={required}
          disabled={disabled}
        >
          <SelectTrigger {...control} className="w-full text-base data-[size=default]:h-11">
            <SelectValue placeholder={placeholder} />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {options.map((option) => (
              <SelectItem key={option.value} value={option.value} disabled={option.disabled} className="min-h-11">
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </FormField>
  );
}
