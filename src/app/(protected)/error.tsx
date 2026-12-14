"use client";

import { Button } from "@/components/ui/button";
import { Alert } from "@/components/app/alert";

export default function ErrorState({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <Alert tone="danger" title="This screen could not load">
        Check your connection and try again.
      </Alert>
      <Button variant="outline" className="h-11" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
