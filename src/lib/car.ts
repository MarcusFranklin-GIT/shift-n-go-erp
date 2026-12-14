export function carTitle(car: {
  year: number | null;
  make: string | null;
  model: string | null;
  reg_no: string | null;
}): string {
  return [car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || "Car";
}
