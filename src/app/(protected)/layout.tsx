import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "./sign-out-button";
import { AppShell } from "@/components/app/app-shell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: owner } = await supabase
    .from("app_owner")
    .select("id")
    .eq("user_id", user.id)
    .single();

  if (!owner) {
    // The flag stops the middleware sending a signed-in user straight back.
    redirect("/login?error=not_owner");
  }

  return <AppShell userActions={<SignOutButton />}>{children}</AppShell>;
}
