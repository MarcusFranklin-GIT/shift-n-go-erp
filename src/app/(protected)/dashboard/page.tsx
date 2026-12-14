import { createClient } from "@/lib/supabase/server";
import { DashboardView } from "./dashboard-view";
import type { DashboardSummary, InvestorBalance } from "@/lib/types";

export default async function DashboardPage() {
  const supabase = await createClient();

  await supabase.rpc("generate_due_office_expenses");

  const [summaryRes, balancesRes, capitalRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
    supabase.rpc("investor_balances"),
    supabase.rpc("company_capital"),
  ]);

  return (
    <DashboardView
      capital={capitalRes.error ? null : Number(capitalRes.data)}
      summary={(summaryRes.data ?? {}) as DashboardSummary}
      investorBalances={(balancesRes.data ?? []) as InvestorBalance[]}
    />
  );
}
