import { createClient } from "@/lib/supabase/server";
import { CommissionsList } from "./commissions-list";
import type { Commission } from "@/lib/types";

export default async function CommissionsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("commissions")
    .select("*")
    .is("deleted_at", null)
    .order("received_on", { ascending: false })
    .returns<Commission[]>();

  return <CommissionsList initialData={data ?? []} />;
}
