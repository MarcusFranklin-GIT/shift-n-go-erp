import { createClient } from "@/lib/supabase/server";
import { ParkSellList } from "./park-sell-list";
import type { PsCar, CompanyItemsSummary } from "@/lib/types";

export default async function ParkSellPage() {
  const supabase = await createClient();
  const [dataRes, summaryRes] = await Promise.all([
    supabase
      .from("ps_cars")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<PsCar[]>(),
    supabase.rpc("company_items_summary"),
  ]);

  const summary = (summaryRes.data ?? {}) as CompanyItemsSummary;

  return (
    <ParkSellList
      initialData={dataRes.data ?? []}
      totalIncome={Number(summary.ps_income ?? 0)}
    />
  );
}
