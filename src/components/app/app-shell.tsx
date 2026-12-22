import { BottomNav } from "./bottom-nav";
import { BrandMark } from "./brand-mark";
import { Sidebar } from "./sidebar";

interface AppShellProps {
  children: React.ReactNode;
  /** Account controls (sign out): sidebar footer on laptop, header on phone. */
  userActions?: React.ReactNode;
}

export function AppShell({ children, userActions }: AppShellProps) {
  return (
    <div className="flex min-h-dvh">
      <Sidebar footer={userActions} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-sidebar-border bg-sidebar px-4 lg:hidden print:hidden">
          <BrandMark variant="dark" />
          {userActions}
        </header>
        <main className="flex-1 px-4 py-4 pb-[calc(5rem+env(safe-area-inset-bottom))] lg:px-6 lg:pb-4 print:p-0">
          {children}
        </main>
      </div>
      <BottomNav />
    </div>
  );
}
