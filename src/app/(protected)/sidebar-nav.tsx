"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Car,
  Users,
  Wallet,
  Receipt,
  ArrowLeftRight,
  FileText,
  Lock,
  ParkingCircle,
  Landmark,
} from "lucide-react";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard", label: "Home", icon: Home },
  { href: "/cars", label: "Cars", icon: Car },
  { href: "/investors", label: "Investors", icon: Users },
  { href: "/capital", label: "Company capital", icon: Landmark },
  { href: "/commissions", label: "Commissions", icon: Wallet },
  { href: "/park-sell", label: "Park & Sell", icon: ParkingCircle },
  { href: "/expenses", label: "Office expenses", icon: Receipt },
  { href: "/receivables-payables", label: "Receivables / Payables", icon: ArrowLeftRight },
  { href: "/statements", label: "Statements", icon: FileText },
  { href: "/confidential", label: "Confidential", icon: Lock },
] as const;

export function SidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-col gap-0.5 p-2 overflow-y-auto flex-1">
      {links.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(href + "/");
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
              active
                ? "bg-sidebar-accent text-sidebar-accent-foreground font-medium"
                : "text-sidebar-foreground hover:bg-sidebar-accent/50",
            )}
          >
            <Icon size={18} />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
