import { ToneBadge } from "@/components/app/tone-badge";

export function StatementStatus({ status }: { status: "draft" | "approved" }) {
  return (
    <ToneBadge tone={status === "approved" ? "success" : "warning"}>
      {status === "approved" ? "Approved" : "Draft"}
    </ToneBadge>
  );
}
