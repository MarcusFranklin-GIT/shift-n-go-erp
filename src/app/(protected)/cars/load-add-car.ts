import { createClient } from "@/lib/supabase/server";
import type { InvestorFreeBalance } from "@/lib/types";
import type { AddCarData } from "./add-car-form";

export async function loadAddCarData(): Promise<AddCarData> {
  const supabase = await createClient();
  const [companyRes, investorsRes] = await Promise.all([
    supabase
      .from("parties")
      .select("id, name")
      .eq("kind", "company")
      .is("deleted_at", null)
      .single<{ id: string; name: string }>(),
    supabase.rpc("investors_with_free_balance"),
  ]);
  const error = companyRes.error ?? investorsRes.error;
  if (error) throw new Error(error.message);

  return {
    company: companyRes.data!,
    investors: (investorsRes.data ?? []) as InvestorFreeBalance[],
  };
}
