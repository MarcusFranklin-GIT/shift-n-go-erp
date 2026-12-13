import { createClient } from "@/lib/supabase/server";
import { CarsList } from "./cars-list";
import type { Car } from "@/lib/types";

export default async function CarsPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cars")
    .select("*")
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .returns<Car[]>();

  return <CarsList initialData={data ?? []} />;
}
