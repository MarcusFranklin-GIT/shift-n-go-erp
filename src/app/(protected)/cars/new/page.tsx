import { createClient } from "@/lib/supabase/server";
import { NewCarForm } from "./new-car-form";
import type { InvestorFreeBalance } from "@/lib/types";

export default async function NewCarPage() {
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

  const company = companyRes.data!;
  const investors = (investorsRes.data ?? []) as InvestorFreeBalance[];

  return <NewCarForm company={company} investors={investors} />;
}
