"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/app/use-action";
import { authClient } from "@/lib/auth-client";

/** onDark: the dark app frame (default); false on a light card. */
export function SignOutButton({ onDark = true }: { onDark?: boolean }) {
  const router = useRouter();
  const { run, pending, error } = useAction({
    refresh: false,
    onSuccess: () => {
      router.replace("/login");
      router.refresh();
    },
  });

  function handleSignOut() {
    run(async () => {
      const { error } = await authClient.signOut();
      return { error: error ? { message: "Could not sign out. Try again." } : null };
    });
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        variant={onDark ? "ghost" : "outline"}
        size="sm"
        disabled={pending}
        onClick={handleSignOut}
        className={
          onDark
            ? "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
            : undefined
        }
      >
        Sign out
      </Button>
      {error && (
        <p role="alert" className="text-xs">
          Could not sign out. Try again.
        </p>
      )}
    </div>
  );
}
