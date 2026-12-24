import { percentOf } from "@/lib/paise";
import type { Tone } from "@/lib/tones";
import { ToneBadge } from "./tone-badge";

/** value as a percentage of the deposited amount; nothing when there are no deposits. */
export function PercentBadge({
  value,
  base,
  tone,
  className,
}: {
  value: number | string;
  base: number | string;
  tone?: Tone;
  className?: string;
}) {
  const percent = percentOf(value, base);
  if (percent === null) return null;
  return (
    <ToneBadge tone={tone} className={className}>
      {percent}
      <span className="sr-only"> of deposited</span>
    </ToneBadge>
  );
}
