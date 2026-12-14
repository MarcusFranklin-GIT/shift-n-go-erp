"use client";

import { useId } from "react";
import { Alert } from "./alert";
import { Drawer, type DrawerProps } from "./drawer";
import { FormActions } from "./form-actions";

type FormDrawerProps = Pick<DrawerProps, "open" | "onOpenChange" | "title" | "description" | "size"> & {
  submitLabel: string;
  pendingLabel?: string;
  pending?: boolean;
  disabled?: boolean;
  error?: string | null;
  onSubmit: () => void;
  children: React.ReactNode;
  /** Rendered outside the <form>, e.g. a <ConfirmDialog>. */
  after?: React.ReactNode;
};

/** A create/edit form in a <Drawer> with the submit row pinned to the bottom. */
export function FormDrawer({
  submitLabel,
  pendingLabel,
  pending,
  disabled,
  error,
  onSubmit,
  children,
  after,
  ...drawer
}: FormDrawerProps) {
  const formId = useId();

  return (
    <Drawer
      {...drawer}
      footer={
        <FormActions
          formId={formId}
          submitLabel={submitLabel}
          pendingLabel={pendingLabel}
          pending={pending}
          disabled={disabled}
          onCancel={() => drawer.onOpenChange(false)}
        />
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
        className="flex flex-col gap-4"
      >
        {error && <Alert tone="danger">{error}</Alert>}
        {children}
      </form>
      {after}
    </Drawer>
  );
}
