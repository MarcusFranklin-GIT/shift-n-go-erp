import {
  ArrowLeftRight,
  Car,
  FileText,
  Home,
  Landmark,
  Lock,
  MoreHorizontal,
  ParkingCircle,
  Receipt,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Bottom tab on phone; everything else is listed on /more. */
  showInBottomNav: boolean;
}

/** The only navigation list: sidebar, bottom nav and /more all read it. */
export const navItems: readonly NavItem[] = [
  { href: "/dashboard", label: "Home", icon: Home, showInBottomNav: true },
  { href: "/cars", label: "Cars", icon: Car, showInBottomNav: true },
  { href: "/investors", label: "Investors", icon: Users, showInBottomNav: true },
  { href: "/capital", label: "Company capital", icon: Landmark, showInBottomNav: false },
  { href: "/commissions", label: "Commissions", icon: Wallet, showInBottomNav: true },
  { href: "/park-sell", label: "Park & sell", icon: ParkingCircle, showInBottomNav: false },
  { href: "/expenses", label: "Office expenses", icon: Receipt, showInBottomNav: false },
  { href: "/receivables-payables", label: "Receivables / payables", icon: ArrowLeftRight, showInBottomNav: false },
  { href: "/statements", label: "Statements", icon: FileText, showInBottomNav: false },
  { href: "/confidential", label: "Confidential", icon: Lock, showInBottomNav: false },
];

export const moreNavItem = { href: "/more", label: "More", icon: MoreHorizontal } as const;

export const moreItems = navItems.filter((item) => !item.showInBottomNav);

export function isActivePath(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(href + "/");
}
