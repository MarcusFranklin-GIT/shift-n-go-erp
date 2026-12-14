export default function Loading() {
  return (
    <div role="status" className="flex flex-col gap-3 motion-safe:animate-pulse">
      <span className="sr-only">Loading</span>
      <div className="h-6 w-40 rounded-md bg-muted" />
      <div className="h-20 rounded-lg bg-muted" />
      <div className="h-20 rounded-lg bg-muted" />
    </div>
  );
}
