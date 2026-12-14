import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StatementDetail } from "./statement-detail";
import type { Statement, StatementLine, LedgerEntry, Party } from "@/lib/types";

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

  const partyRes = await supabase.from("parties").select("*").eq("id", stmt.party_id).single<Party>();

  if (stmt.status === "approved") {
    const linesRes = await supabase
      .from("statement_lines")
      .select("*")
      .eq("statement_id", id)
      .order("date")
      .order("created_at")
      .returns<StatementLine[]>();

    return (
      <StatementDetail
        statement={stmt}
        party={partyRes.data!}
        frozenLines={linesRes.data ?? []}
        ledgerEntries={[]}
      />
    );
  }

  const ledgerRes = await supabase
    .from("ledger_entries")
    .select("*")
    .eq("party_id", stmt.party_id)
    .gte("date", stmt.period_from)
    .lte("date", stmt.period_to)
    .is("deleted_at", null)
    .order("date")
    .order("created_at")
    .returns<LedgerEntry[]>();

  return (
    <StatementDetail
      statement={stmt}
      party={partyRes.data!}
      frozenLines={[]}
      ledgerEntries={ledgerRes.data ?? []}
    />
  );
}
