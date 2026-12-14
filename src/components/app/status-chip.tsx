import type { Tone } from "@/lib/tones";
import { ToneBadge } from "./tone-badge";

const tones: Record<string, Tone> = {
  Available: "success",
  Reserved: "warning",
  Sold: "neutral",
  Unavailable: "danger",
};

interface StatusChipProps {
  status: string;
  className?: string;
}

export function StatusChip({ status, className }: StatusChipProps) {
  return (
    <ToneBadge tone={tones[status] ?? "neutral"} className={className}>
      {status}
    </ToneBadge>
  );
}
