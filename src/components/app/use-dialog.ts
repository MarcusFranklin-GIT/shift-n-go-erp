"use client";

import { useState } from "react";

/**
 * Open state of one drawer or confirm dialog plus the row it acts on.
 * The row is kept while closing, so the text does not change during the animation.
 */
export function useDialog<T = null>() {
  const [state, setState] = useState<{ open: boolean; item: T | null }>({ open: false, item: null });

  return {
    open: state.open,
    item: state.item,
    show: (item: T | null = null) => setState({ open: true, item }),
    onOpenChange: (open: boolean) => setState((current) => ({ ...current, open })),
    close: () => setState((current) => ({ ...current, open: false })),
  };
}
