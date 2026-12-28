import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  /** "sm": wheel and name, for the dark frame. "lg": the tag logo. */
  size?: "sm" | "lg";
  /** "lg": sizes the image. "sm": the wrapper. */
  className?: string;
}

// Eager and unoptimised, so printing never waits for a logo.
export function BrandMark({ size = "sm", className }: BrandMarkProps) {
  if (size === "lg") {
    return (
      <Image
        src="/brand/logo-tag.webp"
        alt="Shift N' GO, The car shop"
        width={617}
        height={1000}
        loading="eager"
        unoptimized
        className={cn("h-44 w-auto shrink-0", className)}
      />
    );
  }

  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-white p-0.5 shadow-sm">
        <Image
          src="/brand/logo-wheel.webp"
          alt=""
          width={256}
          height={256}
          loading="eager"
          unoptimized
          className="size-full"
        />
      </span>
      <span className="flex min-w-0 flex-col leading-tight text-sidebar-accent-foreground">
        <span className="text-base font-bold tracking-tight whitespace-nowrap">SHIFT N&apos; GO</span>
        <span className="text-[11px] font-medium whitespace-nowrap text-sidebar-foreground">The car shop</span>
      </span>
    </div>
  );
}
