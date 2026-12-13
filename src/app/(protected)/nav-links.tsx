"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/cars", label: "Cars" },
  { href: "/park-sell", label: "Park & Sell" },
  { href: "/investors", label: "Investors" },
  { href: "/commissions", label: "Commissions" },
  { href: "/expenses", label: "Expenses" },
  { href: "/receivables-payables", label: "Receivables / Payables" },
  { href: "/statements", label: "Statements" },
  { href: "/confidential", label: "Confidential" },
];

export function NavLinks() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-4">
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          className={cn(
            "text-sm transition-colors hover:text-foreground",
            pathname === link.href ? "text-foreground font-medium" : "text-muted-foreground"
          )}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
