// Indian number plates: standard (KA01AB1234), one-digit Delhi (DL1CAB1234) and Bharat (22BH1234AA).
const PLATE = /^(?:[A-Z]{2}[0-9]{2}[A-Z]{0,3}[0-9]{4}|DL[0-9][A-Z]{1,3}[0-9]{4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/;

/** Keeps English letters and digits only, in capitals. */
export function cleanRegNo(value: string): string {
  return value.replace(/[^a-z0-9]/gi, "").toUpperCase();
}

/** Message for a cleaned number that is not a plate; blank is allowed. */
export function regNoError(value: string): string | undefined {
  return !value || PLATE.test(value) ? undefined : "Enter it like KA01AB1234 (use 0007 for 7)";
}
