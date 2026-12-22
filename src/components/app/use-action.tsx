"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";

type Result = { error: { message: string } | null };

const OFFLINE = "Could not save. Check your connection and try again.";

/**
 * Wraps a Server Action write so its error is never dropped:
 * `const message = await run(() => saveThing(values))` (null means saved).
 */
export function useAction({
  onSuccess,
  refresh = true,
}: { onSuccess?: () => void; refresh?: boolean } = {}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, startTransition] = useTransition();
  const running = useRef(false);

  async function run(call: () => PromiseLike<Result>): Promise<string | null> {
    if (running.current) return "Still saving. Please wait.";
    running.current = true;
    setSaving(true);
    setError(null);
    let message: string | null = null;
    try {
      const result = await call();
      if (result.error) {
        message = /failed to fetch|networkerror/i.test(result.error.message) ? OFFLINE : result.error.message || OFFLINE;
      }
    } catch {
      message = OFFLINE;
    }
    running.current = false;
    setSaving(false);
    setError(message);
    if (message === null) {
      if (refresh) startTransition(() => router.refresh());
      onSuccess?.();
    }
    return message;
  }

  return { run, pending: saving || refreshing, error, reset: () => setError(null) };
}
