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

  if (dataRes.error || summaryRes.error) throw new Error("Could not load park and sell cars");

  const summary = summaryRes.data as CompanyItemsSummary;

  return <ParkSellList cars={dataRes.data ?? []} totalIncome={summary.ps_income} />;
}
