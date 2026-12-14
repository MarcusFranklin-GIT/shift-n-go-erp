import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { InvestorDetail, type HistoryEntry } from "./investor-detail";
import type { InvestorPosition, Party } from "@/lib/types";

export default async function InvestorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const partyRes = await supabase
    .from("parties")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle<Party>();
  if (!partyRes.data || partyRes.data.kind !== "investor") notFound();

  const [positionRes, ledgerRes] = await Promise.all([
    supabase.rpc("investor_position", { p_party_id: id }),
    supabase
      .from("ledger_entries")
      .select("*, cars(reg_no)")
      .eq("party_id", id)
      .neq("type", "confidential")
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<HistoryEntry[]>(),
  ]);
  const error = positionRes.error ?? ledgerRes.error;
  if (error) throw new Error(error.message);

  return (
    <InvestorDetail
      party={partyRes.data}
      position={(positionRes.data as InvestorPosition[])[0]}
      ledgerEntries={ledgerRes.data ?? []}
    />
  );
}
