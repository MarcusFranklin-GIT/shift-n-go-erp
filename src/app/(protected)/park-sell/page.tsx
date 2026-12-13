import { createClient } from "@/lib/supabase/server";
import { ParkSellList } from "./park-sell-list";
import type { PsCar } from "@/lib/types";

export default async function ParkSellPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("ps_cars")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .returns<PsCar[]>();

  return <ParkSellList initialData={data ?? []} />;
}
