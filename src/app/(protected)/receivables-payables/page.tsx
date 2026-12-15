import { createClient } from "@/lib/supabase/server";
import { RPList } from "./rp-list";
import type { ReceivablePayable, CompanyItemsSummary } from "@/lib/types";

export default async function ReceivablesPayablesPage() {
  const supabase = await createClient();
  const [dataRes, summaryRes] = await Promise.all([
    supabase
      .from("receivables_payables")
      .select("*")
      .is("deleted_at", null)
      .order("settled")
      .order("due_on", { nullsFirst: false })
      .returns<ReceivablePayable[]>(),
    supabase.rpc("company_items_summary"),
  ]);

  if (dataRes.error || summaryRes.error) throw new Error("Could not load receivables and payables");

  const summary = summaryRes.data as CompanyItemsSummary;

  return (
    <RPList
      entries={dataRes.data ?? []}
      totalReceivable={summary.receivables_open}
      totalPayable={summary.payables_open}
    />
  );
}
