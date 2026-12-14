import { PageHeader } from "@/components/app";

export default function CapitalLoading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <PageHeader title="Company capital" />
      <div className="h-24 rounded-lg border bg-muted/50" />
      <div className="h-64 rounded-lg border bg-muted/50" />
      <span className="sr-only">Loading company capital</span>
    </div>
  );
}
