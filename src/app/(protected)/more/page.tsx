import Link from "next/link";
import {
  ParkingCircle,
  Wallet,
  Receipt,
  ArrowLeftRight,
  FileText,
  Lock,
  ChevronRight,
  Landmark,
} from "lucide-react";
import { PageHeader } from "@/components/app";

const items = [
  { href: "/capital", label: "Company capital", icon: Landmark },
  { href: "/park-sell", label: "Park & Sell", icon: ParkingCircle },
  { href: "/commissions", label: "Commissions", icon: Wallet },
  { href: "/expenses", label: "Office expenses", icon: Receipt },
  { href: "/receivables-payables", label: "Receivables / Payables", icon: ArrowLeftRight },
  { href: "/statements", label: "Statements", icon: FileText },
  { href: "/confidential", label: "Confidential", icon: Lock },
] as const;

export default function MorePage() {
  return (
    <div>
      <PageHeader title="More" />
      <div className="flex flex-col divide-y rounded-lg border bg-card">
        {items.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            className="flex items-center gap-3 px-4 py-3.5 text-sm hover:bg-accent transition-colors"
          >
            <Icon size={18} className="text-muted-foreground" />
            <span className="flex-1">{label}</span>
            <ChevronRight size={16} className="text-muted-foreground" />
          </Link>
        ))}
      </div>
    </div>
  );
}
