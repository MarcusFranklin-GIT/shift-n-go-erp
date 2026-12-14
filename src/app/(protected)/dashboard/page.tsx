import { createClient } from "@/lib/supabase/server";
import { DashboardView } from "./dashboard-view";
import type { CompanyCapitalAccounts, DashboardSummary, InvestorBalance } from "@/lib/types";

export default async function DashboardPage() {
  const supabase = await createClient();

  await supabase.rpc("generate_due_office_expenses");

  const [summaryRes, balancesRes, capitalRes] = await Promise.all([
    supabase.rpc("dashboard_summary"),
    supabase.rpc("investor_balances"),
    supabase.rpc("company_capital_accounts"),
  ]);

  return (
    <DashboardView
      capital={((capitalRes.data ?? []) as CompanyCapitalAccounts[])[0] ?? null}
      summary={(summaryRes.data ?? {}) as DashboardSummary}
      investorBalances={(balancesRes.data ?? []) as InvestorBalance[]}
    />
  );
}
