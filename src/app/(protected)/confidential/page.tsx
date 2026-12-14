import { createClient } from "@/lib/supabase/server";
import { ConfidentialList } from "./confidential-list";
import type { ConfidentialProfit, Car } from "@/lib/types";

export default async function ConfidentialPage() {
  const supabase = await createClient();

  const [profitsRes, carsRes, earningsRes] = await Promise.all([
    supabase.rpc("list_confidential_profits"),
    supabase
      .from("cars")
      .select("id, make, model, year, reg_no")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<Pick<Car, "id" | "make" | "model" | "year" | "reg_no">[]>(),
    supabase.rpc("company_earnings_private"),
  ]);

  const earnings = (earningsRes.data ?? {}) as { total_confidential: number; count: number };

  return (
    <ConfidentialList
      initialData={(profitsRes.data ?? []) as ConfidentialProfit[]}
      cars={carsRes.data ?? []}
      total={Number(earnings.total_confidential ?? 0)}
    />
  );
}
