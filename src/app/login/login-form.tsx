"use client";

import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/app/alert";
import { BrandMark } from "@/components/app/brand-mark";
import { TextField } from "@/components/app/form-field";
import { SurfaceCard } from "@/components/app/surface-card";
import { SignOutButton } from "../(protected)/sign-out-button";

const OFFLINE = "Could not sign in. Check your connection and try again.";

const noSubscribe = () => () => {};

export function LoginForm({ notOwner = false }: { notOwner?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  // False in the server's HTML: text typed before React takes over would be wiped.
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    let failed: string | null = OFFLINE;
    try {
      const { error } = await authClient.signIn.email({ email, password });
      failed = error ? error.message || OFFLINE : null;
    } catch {
      // No answer from the server.
    }

    if (failed) {
      setError(failed);
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <SurfaceCard className="flex w-full max-w-sm flex-col gap-4 rounded-2xl border-t-4 border-t-primary p-6 shadow-2xl">
      <BrandMark size="lg" className="self-center lg:h-56" />
      {notOwner && (
        <Alert tone="warning" title="This account cannot open the app">
          <p>Only the owner can use it. Sign in with the owner account.</p>
          <div className="mt-2 flex">
            <SignOutButton onDark={false} />
          </div>
        </Alert>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={!ready}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          disabled={!ready}
        />
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" className="h-11 w-full" disabled={!ready || loading}>
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </SurfaceCard>
  );
}
