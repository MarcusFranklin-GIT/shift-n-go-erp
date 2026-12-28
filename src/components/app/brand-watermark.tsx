import Image from "next/image";

/**
 * Faint tag logo behind a statement. The parent needs `relative isolate`
 * (`print:isolation-auto print:bg-transparent` for print). In print it is fixed, so
 * Chromium repeats it on every page. A real image: print drops CSS backgrounds.
 */
export function BrandWatermark() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 flex items-center justify-center select-none print:fixed print:inset-0"
    >
      <Image
        src="/brand/logo-tag.webp"
        alt=""
        width={617}
        height={1000}
        loading="eager"
        unoptimized
        className="h-[min(70%,35rem)] w-auto max-w-[60%] object-contain opacity-[0.06] print:h-[170mm] print:max-w-none"
      />
    </div>
  );
}
