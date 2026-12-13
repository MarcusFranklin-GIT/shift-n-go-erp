import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "./sign-out-button";
import { NavLinks } from "./nav-links";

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
    redirect("/login");
  }

  return (
    <div className="flex flex-col flex-1">
      <header className="flex items-center justify-between border-b px-4 py-3">
        <div className="flex items-center gap-6">
          <span className="font-semibold">Shift N GO</span>
          <NavLinks />
        </div>
        <SignOutButton />
      </header>
      <main className="flex-1 p-4">{children}</main>
    </div>
  );
}
