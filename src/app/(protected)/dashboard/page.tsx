import { createClient } from "@/lib/supabase/server";
import { DashboardView } from "./dashboard-view";
import type { CompanyCapitalAccounts, DashboardSummary, InvestorPosition } from "@/lib/types";

export default async function DashboardPage() {
  const supabase = await createClient();

  const generated = await supabase.rpc("generate_due_office_expenses");

  const [summaryRes, positionsRes, capitalRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
    supabase.rpc("investor_positions"),
    supabase.rpc("company_capital_accounts"),
  ]);

  if (summaryRes.error || positionsRes.error) throw new Error("Could not load the dashboard");

  return (
    <DashboardView
      capital={((capitalRes.data ?? []) as CompanyCapitalAccounts[])[0] ?? null}
      summary={summaryRes.data as DashboardSummary}
      investors={(positionsRes.data ?? []) as InvestorPosition[]}
      remindersFailed={!!generated.error}
    />
  );
}
