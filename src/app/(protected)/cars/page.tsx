import { ownerRead } from "@/server/auth/owner";
import * as cars from "@/server/cars/service";
import { CarsList } from "./cars-list";
import { loadAddCarData } from "./load-add-car";

export default async function CarsPage() {
  const [rows, addCar] = await Promise.all([
    ownerRead((ctx) => cars.list(ctx)),
    loadAddCarData(),
  ]);

  return <CarsList cars={rows} addCar={addCar} />;
}
