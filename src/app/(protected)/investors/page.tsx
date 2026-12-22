import { createClient } from "@/lib/supabase/server";
import { InvestorsList } from "./investors-list";
import type { InvestorPosition, InvestorTotals } from "@/lib/types";

export default async function InvestorsPage() {
  const supabase = await createClient();
  const [positionsRes, totalsRes] = await Promise.all([
    supabase.rpc("investor_positions"),
    supabase.rpc("investor_totals"),
  ]);
  const error = positionsRes.error ?? totalsRes.error;
  if (error) throw new Error(error.message);

  return (
    <InvestorsList
      positions={(positionsRes.data ?? []) as InvestorPosition[]}
      totals={(totalsRes.data as InvestorTotals[])[0]}
    />
  );
}
