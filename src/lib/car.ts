export function carTitle(car: {
  year: number | null;
  make: string | null;
  model: string | null;
  reg_no: string | null;
}): string {
  return [car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || "Car";
}

/** Message for a typed model year that is not 1900-2099; blank is allowed. */
export function yearError(value: string): string | undefined {
  return !value || /^(19|20)\d{2}$/.test(value) ? undefined : "Enter a 4-digit year";
}
