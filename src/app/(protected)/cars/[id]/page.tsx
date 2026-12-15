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
  Party,
  SalePreview,
} from "@/lib/types";

export default async function CarDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const [carRes, contribRes, expenseRes, summaryRes, companyRes, investorsRes, saleRes] =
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
    ]);

  if (!carRes.data) notFound();

  // The current shares of the sale, and its profit or loss from SQL (for the sign).
  const sale = saleRes.data;
  const [sharesRes, resultRes] = sale
    ? await Promise.all([
        supabase
          .from("car_sale_shares")
          .select("*")
          .eq("sale_id", sale.id)
          .eq("version", sale.version)
          .returns<CarSaleShare[]>(),
        supabase.rpc("preview_car_sale", { p_car_id: id, p_sale_price: sale.sale_price, p_shares: [] }),
      ])
    : [null, null];
  const loadError = sharesRes?.error?.message ?? resultRes?.error?.message ?? null;

  return (
    <CarDetail
      car={carRes.data}
      contributions={contribRes.data ?? []}
      expenses={expenseRes.data ?? []}
      capitalSummary={(summaryRes.data ?? []) as CapitalSummaryRow[]}
      company={companyRes.data!}
      investors={(investorsRes.data ?? []) as InvestorFreeBalance[]}
      sale={sale ?? null}
      saleShares={sharesRes?.data ?? []}
      saleResult={Number((resultRes?.data as SalePreview | null)?.result ?? 0)}
      saleLoadError={loadError}
    />
  );
}
