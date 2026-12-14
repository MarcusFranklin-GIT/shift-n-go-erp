import { createClient } from "@/lib/supabase/server";
import { CarsList } from "./cars-list";
import { loadAddCarData } from "./load-add-car";
import type { Car } from "@/lib/types";

export default async function CarsPage() {
  const supabase = await createClient();
  const [carsRes, addCar] = await Promise.all([
    supabase
      .from("cars")
      .select("*")
      .is("deleted_at", null)
      .order("created_at", { ascending: false })
      .returns<Car[]>(),
    loadAddCarData(),
  ]);
  if (carsRes.error) throw new Error(carsRes.error.message);

  return <CarsList cars={carsRes.data ?? []} addCar={addCar} />;
}
