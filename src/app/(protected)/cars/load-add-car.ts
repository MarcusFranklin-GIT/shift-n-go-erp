import { ownerRead } from "@/server/auth/owner";
import * as cars from "@/server/cars/service";
import type { AddCarData } from "./add-car-form";

export async function loadAddCarData(): Promise<AddCarData> {
  return ownerRead((ctx) => cars.addCarData(ctx));
}
