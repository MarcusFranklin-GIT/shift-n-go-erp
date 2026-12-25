const block = "rounded-xl border bg-card shadow-sm";
const bar = "rounded-md bg-muted";

export default function Loading() {
  return (
    <div role="status" className="flex flex-col gap-4 motion-safe:animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-7 w-40 rounded-md bg-border" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={`${block} flex flex-col gap-2 p-4`}>
            <div className={`${bar} h-3 w-16`} />
            <div className={`${bar} h-6 w-24 max-w-full`} />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={`${block} flex items-center justify-between gap-3 p-4`}>
            <div className={`${bar} h-4 w-32`} />
            <div className={`${bar} h-4 w-20`} />
          </div>
        ))}
      </div>
    </div>
  );
}
