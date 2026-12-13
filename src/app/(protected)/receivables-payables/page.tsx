import { createClient } from "@/lib/supabase/server";
import { RPList } from "./rp-list";
import type { ReceivablePayable } from "@/lib/types";

export default async function ReceivablesPayablesPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("receivables_payables")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .returns<ReceivablePayable[]>();

  return <RPList initialData={data ?? []} />;
}
