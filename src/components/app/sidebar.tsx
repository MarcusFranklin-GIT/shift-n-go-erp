"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActivePath, navItems } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { BrandMark } from "./brand-mark";

interface SidebarProps {
  footer?: React.ReactNode;
}

export function Sidebar({ footer }: SidebarProps) {
  const pathname = usePathname();

  return (
    <aside className="sticky top-0 hidden h-dvh w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar lg:flex print:hidden">
      <div className="flex h-14 shrink-0 items-center border-b border-sidebar-border px-4">
        <BrandMark variant="dark" />
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 overflow-y-auto p-2">
        {navItems.map(({ href, label, icon: Icon }) => {
          const active = isActivePath(pathname, href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/50",
                active
                  ? "border-l-[3px] border-l-sidebar-primary bg-sidebar-accent font-medium text-sidebar-accent-foreground"
                  : "border-l-[3px] border-l-transparent text-sidebar-foreground hover:bg-sidebar-accent/50",
              )}
            >
              <Icon size={18} className={active ? "text-sidebar-primary" : ""} aria-hidden />
              <span>{label}</span>
            </Link>
          );
        })}
      </nav>
      {footer && <div className="border-t border-sidebar-border p-3">{footer}</div>}
    </aside>
  );
}
