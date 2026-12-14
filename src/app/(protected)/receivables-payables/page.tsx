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
      .order("created_at", { ascending: false })
      .returns<ReceivablePayable[]>(),
    supabase.rpc("company_items_summary"),
  ]);

  const summary = (summaryRes.data ?? {}) as CompanyItemsSummary;

  return (
    <RPList
      initialData={dataRes.data ?? []}
      totalReceivable={Number(summary.receivables_open ?? 0)}
      totalPayable={Number(summary.payables_open ?? 0)}
    />
  );
}
