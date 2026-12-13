import { createClient } from "@/lib/supabase/server";
import { InvestorsList } from "./investors-list";
import type { Party } from "@/lib/types";

export default async function InvestorsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("parties")
    .select("*")
    .eq("kind", "investor")
    .is("deleted_at", null)
    .order("name")
    .returns<Party[]>();

  return <InvestorsList initialData={data ?? []} />;
}
