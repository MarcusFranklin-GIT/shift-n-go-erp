import { createClient } from "@/lib/supabase/server";
import { StatementsList, type StatementRow } from "./statements-list";
import type { InvestorPosition, InvestorReport, Statement } from "@/lib/types";

export default async function StatementsPage() {
  const supabase = await createClient();

  const [statementsRes, positionsRes] = await Promise.all([
    supabase
      .from("statements")
      .select("*, parties(name)")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<(Statement & { parties: { name: string } | null })[]>(),
    supabase.rpc("investor_positions"),
  ]);
  const error = statementsRes.error ?? positionsRes.error;
  if (error) throw new Error(error.message);

  // Drafts have no stored totals yet; SQL works them out so the approve step can name them.
  const rows: StatementRow[] = await Promise.all(
    (statementsRes.data ?? []).map(async (statement) => {
      let closing = statement.closing_total_capital;
      if (statement.status === "draft") {
        const report = await supabase.rpc("investor_report", {
          p_party_id: statement.party_id,
          p_period_from: statement.period_from,
          p_period_to: statement.period_to,
        });
        if (report.error) throw new Error(report.error.message);
        closing = (report.data as InvestorReport).closing_total_capital;
      }
      return { ...statement, investor: statement.parties?.name ?? "—", closing };
    }),
  );

  return (
    <StatementsList rows={rows} investors={(positionsRes.data ?? []) as InvestorPosition[]} />
  );
}
