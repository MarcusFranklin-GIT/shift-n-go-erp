const INR = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INR_WHOLE = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatINR(amount: number | string, decimals: boolean = true): string {
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  if (Number.isNaN(n)) return "₹0.00";
  return decimals ? INR.format(n) : INR_WHOLE.format(n);
}

export function formatINRCompact(amount: number | string): string {
  const n = typeof amount === "string" ? parseFloat(amount) : amount;
  if (Number.isNaN(n)) return "₹0";
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1_00_00_000) {
    const cr = abs / 1_00_00_000;
    return `${sign}₹${cr % 1 === 0 ? cr.toFixed(0) : cr.toFixed(1)} Cr`;
  }
  if (abs >= 1_00_000) {
    const l = abs / 1_00_000;
    return `${sign}₹${l % 1 === 0 ? l.toFixed(0) : l.toFixed(1)} L`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}₹${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)} K`;
  }
  return `${sign}₹${abs.toFixed(0)}`;
}

export function parseINR(input: string): number {
  const cleaned = input.replace(/[₹,\s]/g, "");
  const n = parseFloat(cleaned);
  return Number.isNaN(n) ? 0 : n;
}

export function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

// Plain digits, Indian grouping (4,00,000) or thousands grouping (400,000); up to 2 decimals.
const RUPEE_INPUT = /^(\d+|\d{1,2}(,\d{2})*,\d{3}|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/;

/**
 * Typed amount -> numeric string for an RPC ("4,00,000" -> "400000"), or null when invalid.
 * Never goes through a float. Zero is allowed; negatives only with `allowNegative`.
 */
export function toRupeeString(
  input: string,
  { allowNegative = false }: { allowNegative?: boolean } = {},
): string | null {
  let text = input.trim();
  const negative = text.startsWith("-");
  if (negative) {
    if (!allowNegative) return null;
    text = text.slice(1);
  }
  text = text.replace(/^₹\s*/, "");
  if (!RUPEE_INPUT.test(text)) return null;
  const value = text.replace(/,/g, "").replace(/^0+(?=\d)/, "");
  // numeric(14,2) holds at most 12 digits before the point.
  if (value.split(".")[0].length > 12) return null;
  return negative && /[1-9]/.test(value) ? `-${value}` : value;
}

/** `toRupeeString` as a number, for sums in whole paise; null when invalid. */
export function parseAmount(input: string): number | null {
  const value = toRupeeString(input);
  return value === null ? null : Number(value);
}

export function formatDateTime(value: string): string {
  return new Date(value).toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export { todayIST } from "./date";
