import { createClient } from "@/lib/supabase/server";
import { InvestorsList } from "./investors-list";
import type { InvestorPosition } from "@/lib/types";

export default async function InvestorsPage() {
  const supabase = await createClient();
  const { data } = await supabase.rpc("investor_positions");

  return <InvestorsList positions={(data ?? []) as InvestorPosition[]} />;
}
