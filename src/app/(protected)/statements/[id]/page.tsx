import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StatementDetail } from "./statement-detail";
import type { Statement, LedgerEntry, Party } from "@/lib/types";

export default async function StatementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const stmtRes = await supabase
    .from("statements")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .single<Statement>();

  if (!stmtRes.data) notFound();
  const stmt = stmtRes.data;

  const [partyRes, ledgerRes] = await Promise.all([
    supabase.from("parties").select("*").eq("id", stmt.party_id).single<Party>(),
    supabase
      .from("ledger_entries")
      .select("*")
      .eq("party_id", stmt.party_id)
      .gte("date", stmt.period_from)
      .lte("date", stmt.period_to)
      .is("deleted_at", null)
      .order("date")
      .order("created_at")
      .returns<LedgerEntry[]>(),
  ]);

  return (
    <StatementDetail
      statement={stmt}
      party={partyRes.data!}
      ledgerEntries={ledgerRes.data ?? []}
    />
  );
}
