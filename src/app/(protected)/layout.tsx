import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { SignOutButton } from "./sign-out-button";
import { SidebarNav } from "./sidebar-nav";
import { BottomNav } from "@/components/app/bottom-nav";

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
    <div className="flex min-h-dvh">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex lg:w-56 lg:flex-col lg:border-r bg-sidebar">
        <div className="flex items-center gap-2 px-4 h-14 border-b">
          <span className="font-semibold text-sm text-sidebar-foreground">Shift N GO</span>
        </div>
        <SidebarNav />
        <div className="mt-auto border-t p-3">
          <SignOutButton />
        </div>
      </aside>

      {/* Main content */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Mobile header */}
        <header className="flex items-center justify-between border-b px-4 h-14 lg:hidden">
          <span className="font-semibold text-sm">Shift N GO</span>
          <SignOutButton />
        </header>

        <main className="flex-1 px-4 py-4 pb-20 lg:pb-4 lg:px-6">
          {children}
        </main>
      </div>

      {/* Mobile bottom nav */}
      <BottomNav />
    </div>
  );
}
