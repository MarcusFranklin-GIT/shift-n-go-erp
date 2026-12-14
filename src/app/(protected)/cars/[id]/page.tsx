import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { CarDetail } from "./car-detail";
import type {
  Car,
  CarContribution,
  CarExpense,
  CarSale,
  CarSaleShare,
  CapitalSummaryRow,
  InvestorFreeBalance,
  LedgerEntry,
  Party,
  SalePreview,
} from "@/lib/types";

export default async function CarDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const carRes = await supabase
    .from("cars")
    .select("*")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle<Car>();
  if (!carRes.data) notFound();

  const [contribRes, expenseRes, summaryRes, costRes, companyRes, investorsRes, saleRes, ledgerRes] =
    await Promise.all([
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
      // Only `cost` is used: it is the SQL total of all money in the car.
      supabase.rpc("preview_car_sale", { p_car_id: id, p_sale_price: 1 }),
      supabase
        .from("parties")
        .select("*")
        .eq("kind", "company")
        .is("deleted_at", null)
        .single<Party>(),
      supabase.rpc("investors_with_free_balance"),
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
        .order("date")
        .order("created_at")
        .returns<LedgerEntry[]>(),
    ]);

  const sale = saleRes.data ?? null;
  const sharesRes = sale
    ? await supabase
        .from("car_sale_shares")
        .select("*")
        .eq("sale_id", sale.id)
        .eq("version", sale.version)
        .returns<CarSaleShare[]>()
    : null;

  const error = [
    contribRes,
    expenseRes,
    summaryRes,
    costRes,
    companyRes,
    investorsRes,
    saleRes,
    ledgerRes,
    sharesRes,
  ].find((res) => res?.error)?.error;
  if (error) throw new Error(error.message);

  return (
    <CarDetail
      car={carRes.data}
      contributions={contribRes.data ?? []}
      expenses={expenseRes.data ?? []}
      capitalSummary={(summaryRes.data ?? []) as CapitalSummaryRow[]}
      totalCost={(costRes.data as SalePreview).cost}
      company={companyRes.data!}
      investors={(investorsRes.data ?? []) as InvestorFreeBalance[]}
      sale={sale}
      saleShares={sharesRes?.data ?? []}
      ledgerEntries={ledgerRes.data ?? []}
    />
  );
}
