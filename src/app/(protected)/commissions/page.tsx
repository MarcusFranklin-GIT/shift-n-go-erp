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

  if (dataRes.error || summaryRes.error) throw new Error("Could not load commissions");

  const summary = summaryRes.data as CompanyItemsSummary;

  return <CommissionsList commissions={dataRes.data ?? []} total={summary.commissions_total} />;
}
