"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isActivePath, moreItems, moreNavItem, navItems } from "@/lib/nav";
import { cn } from "@/lib/utils";

const tabs = [...navItems.filter((item) => item.showInBottomNav), moreNavItem];

export function BottomNav() {
  const pathname = usePathname();
  const inMore = moreItems.some((item) => isActivePath(pathname, item.href));

  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-sidebar-border bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden print:hidden"
    >
      <div className="flex items-stretch">
        {tabs.map(({ href, label, icon: Icon }) => {
          const active =
            isActivePath(pathname, href) || (href === moreNavItem.href && inMore);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 py-2 text-xs transition-colors outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-sidebar-ring/50",
                active
                  ? "font-medium text-sidebar-primary"
                  : "text-sidebar-foreground hover:text-sidebar-accent-foreground",
              )}
            >
              {active && <span aria-hidden className="absolute inset-x-3 top-0 h-[3px] rounded-b-full bg-primary" />}
              <Icon size={20} strokeWidth={active ? 2.5 : 2} aria-hidden />
              <span className="max-w-full truncate">{label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
