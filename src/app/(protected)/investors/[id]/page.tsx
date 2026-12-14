import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { InvestorDetail } from "./investor-detail";
import type { InvestorPosition, LedgerEntry, Party } from "@/lib/types";

export default async function InvestorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [partyRes, positionRes, ledgerRes] = await Promise.all([
    supabase.from("parties").select("*").eq("id", id).is("deleted_at", null).single<Party>(),
    supabase.rpc("investor_position", { p_party_id: id }),
    supabase
      .from("ledger_entries")
      .select("*")
      .eq("party_id", id)
      .is("deleted_at", null)
      .order("date", { ascending: false })
      .order("created_at", { ascending: false })
      .returns<LedgerEntry[]>(),
  ]);

  if (!partyRes.data || partyRes.data.kind !== "investor") notFound();

  const position = (positionRes.data as InvestorPosition[] | null)?.[0] ?? null;

  return (
    <InvestorDetail
      party={partyRes.data}
      position={position}
      ledgerEntries={ledgerRes.data ?? []}
    />
  );
}
