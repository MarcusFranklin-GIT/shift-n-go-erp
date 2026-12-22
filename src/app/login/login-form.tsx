"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/app/alert";
import { BrandMark } from "@/components/app/brand-mark";
import { TextField } from "@/components/app/form-field";
import { SurfaceCard } from "@/components/app/surface-card";

export function LoginForm({ notOwner = false }: { notOwner?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const supabase = createClient();
    const { error } = await supabase.auth.signInWithPassword({ email, password });

    if (error) {
      setError(error.message);
      setLoading(false);
      return;
    }

    router.push("/");
    router.refresh();
  }

  async function handleSignOut() {
    const { error } = await createClient().auth.signOut();
    if (error) return setError(error.message);
    router.replace("/login");
    router.refresh();
  }

  return (
    <SurfaceCard className="flex w-full max-w-sm flex-col gap-4">
      <BrandMark variant="light" />
      {notOwner && (
        <Alert tone="warning" title="This account cannot open the app">
          <p>Only the owner can use it. Sign in with the owner account.</p>
          <Button variant="outline" className="mt-2 h-11" onClick={handleSignOut}>
            Sign out
          </Button>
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
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" className="h-11 w-full" disabled={loading}>
          {loading ? "Signing in…" : "Sign in"}
        </Button>
      </form>
    </SurfaceCard>
  );
}
