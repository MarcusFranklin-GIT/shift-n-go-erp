import { ChevronRight } from "lucide-react";
import { ListCard } from "@/components/app/list-card";
import { PageHeader } from "@/components/app/page-header";
import { moreItems } from "@/lib/nav";

export default function MorePage() {
  return (
    <div>
      <PageHeader title="More" />
      <ul className="flex flex-col gap-2">
        {moreItems.map(({ href, label, icon: Icon }) => (
          <li key={href}>
            <ListCard
              href={href}
              title={
                <span className="flex items-center gap-3">
                  <span
                    aria-hidden="true"
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sidebar text-sidebar-primary"
                  >
                    <Icon size={16} />
                  </span>
                  {label}
                </span>
              }
              value={<ChevronRight size={16} aria-hidden className="text-muted-foreground" />}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
