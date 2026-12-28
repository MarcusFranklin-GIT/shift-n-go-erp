"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useAction } from "@/components/app/use-action";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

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
        className={cn(
          "h-11 px-3",
          onDark && "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
        )}
      >
        Sign out
      </Button>
      {/* Below lg there is no room in the header: the error hangs under it. */}
      {error && (
        <p
          role="alert"
          className={cn(
            "text-xs",
            onDark &&
              "text-sidebar-foreground max-lg:absolute max-lg:top-full max-lg:right-0 max-lg:rounded-bl-lg max-lg:bg-sidebar max-lg:px-4 max-lg:py-2",
          )}
        >
          Could not sign out. Try again.
        </p>
      )}
    </div>
  );
}
