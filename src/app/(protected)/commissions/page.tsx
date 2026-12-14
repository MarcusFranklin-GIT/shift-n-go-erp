import { createClient } from "@/lib/supabase/server";
import { CommissionsList } from "./commissions-list";
import type { Commission, CompanyItemsSummary } from "@/lib/types";

export default async function CommissionsPage() {
  const supabase = await createClient();
  const [dataRes, summaryRes] = await Promise.all([
    supabase
      .from("commissions")
      .select("*")
      .is("deleted_at", null)
      .order("received_on", { ascending: false })
      .returns<Commission[]>(),
    supabase.rpc("company_items_summary"),
  ]);

  const summary = (summaryRes.data ?? {}) as CompanyItemsSummary;

  return (
    <CommissionsList
      initialData={dataRes.data ?? []}
      total={Number(summary.commissions_total ?? 0)}
    />
  );
}
