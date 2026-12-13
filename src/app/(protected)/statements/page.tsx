import { createClient } from "@/lib/supabase/server";
import { StatementsList } from "./statements-list";
import type { Statement, Party, InvestorBalance } from "@/lib/types";

export default async function StatementsPage() {
  const supabase = await createClient();

  const [statementsRes, investorsRes, balancesRes] = await Promise.all([
    supabase
      .from("statements")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<Statement[]>(),
    supabase
      .from("parties")
      .select("*")
      .eq("kind", "investor")
      .is("deleted_at", null)
      .order("name")
      .returns<Party[]>(),
    supabase.rpc("investor_balances"),
  ]);

  return (
    <StatementsList
      initialData={statementsRes.data ?? []}
      investors={investorsRes.data ?? []}
      balances={(balancesRes.data ?? []) as InvestorBalance[]}
    />
  );
}
