import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CarDetail } from "./car-detail";
import type {
  Car,
  CarContribution,
  CarExpense,
  CarSale,
  CapitalSummaryRow,
  LedgerEntry,
  Party,
} from "@/lib/types";

export default async function CarDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [carRes, contribRes, expenseRes, summaryRes, partiesRes, saleRes, ledgerRes] =
    await Promise.all([
      supabase.from("cars").select("*").eq("id", id).is("deleted_at", null).single<Car>(),
      supabase
        .from("car_contributions")
        .select("*")
        .eq("car_id", id)
        .is("deleted_at", null)
        .order("date", { ascending: false })
        .returns<CarContribution[]>(),
      supabase
        .from("car_expenses")
        .select("*")
        .eq("car_id", id)
        .is("deleted_at", null)
        .order("date", { ascending: false })
        .returns<CarExpense[]>(),
      supabase.rpc("car_capital_summary", { p_car_id: id }),
      supabase
        .from("parties")
        .select("*")
        .is("deleted_at", null)
        .order("kind")
        .order("name")
        .returns<Party[]>(),
      supabase
        .from("car_sales")
        .select("*")
        .eq("car_id", id)
        .is("deleted_at", null)
        .maybeSingle<CarSale>(),
      supabase
        .from("ledger_entries")
        .select("*")
        .eq("car_id", id)
        .neq("type", "confidential")
        .is("deleted_at", null)
        .order("type")
        .returns<LedgerEntry[]>(),
    ]);

  if (!carRes.data) notFound();

  return (
    <CarDetail
      car={carRes.data}
      contributions={contribRes.data ?? []}
      expenses={expenseRes.data ?? []}
      capitalSummary={(summaryRes.data ?? []) as CapitalSummaryRow[]}
      parties={partiesRes.data ?? []}
      sale={saleRes.data ?? null}
      ledgerEntries={ledgerRes.data ?? []}
    />
  );
}
