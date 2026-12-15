import { toneSurface, toneText, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

type ToneBadgeProps = React.ComponentProps<"span"> & { tone?: Tone };

export function ToneBadge({ tone = "neutral", className, ...props }: ToneBadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        toneSurface[tone],
        toneText[tone],
        tone === "neutral" && "bg-muted",
        className,
      )}
      {...props}
    />
  );
}
