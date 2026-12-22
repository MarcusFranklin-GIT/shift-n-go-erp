import { toneSurface, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";

type SurfaceCardProps = React.ComponentProps<"div"> & { tone?: Tone };

export function SurfaceCard({ tone = "neutral", className, ...props }: SurfaceCardProps) {
  return <div className={cn("rounded-xl border p-4 shadow-sm", toneSurface[tone], className)} {...props} />;
}
