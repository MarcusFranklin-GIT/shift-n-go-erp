import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { StatementDetail, type StatementDetailRow } from "./statement-detail";
import { ledgerNote } from "@/lib/ledger";
import type { InvestorReport, LedgerEntry, Party, Statement, StatementLine } from "@/lib/types";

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
    .maybeSingle<Statement>();
  if (!stmtRes.data) notFound();
  const stmt = stmtRes.data;

  const partyRes = await supabase.from("parties").select("*").eq("id", stmt.party_id).single<Party>();
  if (partyRes.error) throw new Error(partyRes.error.message);

  let rows: StatementDetailRow[];
  let opening = stmt.opening_total_capital ?? 0;
  let closing = stmt.closing_total_capital ?? 0;

  if (stmt.status === "approved") {
    // Approved statements render only from the snapshot.
    const linesRes = await supabase
      .from("statement_lines")
      .select("*")
      .eq("statement_id", id)
      .order("date")
      .order("created_at")
      .returns<StatementLine[]>();
    if (linesRes.error) throw new Error(linesRes.error.message);
    rows = (linesRes.data ?? []).map((line) => ({
      id: line.id,
      date: line.date,
      type: line.type,
      amount: line.amount,
      note: ledgerNote(line.description),
    }));
  } else {
    const [ledgerRes, reportRes] = await Promise.all([
      supabase
        .from("ledger_entries")
        .select("*, cars(reg_no)")
        .eq("party_id", stmt.party_id)
        .neq("type", "confidential")
        .gte("date", stmt.period_from)
        .lte("date", stmt.period_to)
        .is("deleted_at", null)
        .order("date")
        .order("created_at")
        .returns<(LedgerEntry & { cars: { reg_no: string | null } | null })[]>(),
      supabase.rpc("investor_report", {
        p_party_id: stmt.party_id,
        p_period_from: stmt.period_from,
        p_period_to: stmt.period_to,
      }),
    ]);
    const error = ledgerRes.error ?? reportRes.error;
    if (error) throw new Error(error.message);
    const report = reportRes.data as InvestorReport;
    opening = report.opening_total_capital;
    closing = report.closing_total_capital;
    rows = (ledgerRes.data ?? []).map((entry) => ({
      id: entry.id,
      date: entry.date,
      type: entry.type,
      amount: entry.amount,
      note: entry.cars?.reg_no ?? ledgerNote(entry.ref),
    }));
  }

  return (
    <StatementDetail
      statement={stmt}
      party={partyRes.data!}
      rows={rows}
      opening={opening}
      closing={closing}
    />
  );
}
