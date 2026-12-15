import { formatINR, parseAmount } from "@/lib/format";

export interface SaleShare {
  party_id: string;
  amount: number;
}

/**
 * Shares to send for a sale: investors as listed, then the company, which gets the rest.
 * With no company money in the car nothing is filled in. Sums are in integer paise.
 */
export function buildSaleShares(
  parties: { party_id: string; party_kind: string }[],
  typed: Record<string, string>,
  result: number,
): { shares: SaleShare[]; autoAmount: number | null; error: string | null } {
  const total = Math.round(Math.abs(result) * 100);
  const company = parties.find((p) => p.party_kind === "company");
  let sum = 0;
  let invalid = false;

  const shares: SaleShare[] = parties
    .filter((p) => p !== company)
    .map((p) => {
      const text = (typed[p.party_id] ?? "").trim();
      const amount = text === "" ? 0 : parseAmount(text);
      if (amount === null) invalid = true;
      sum += Math.round((amount ?? 0) * 100);
      return { party_id: p.party_id, amount: amount ?? 0 };
    });

  let autoAmount: number | null = null;
  if (company) {
    autoAmount = (total - sum) / 100;
    shares.push({ party_id: company.party_id, amount: autoAmount });
  }

  let error: string | null = null;
  if (invalid) {
    error = "Enter an amount like 4,00,000";
  } else if (autoAmount !== null && autoAmount < 0) {
    error = `Typed shares are more than the total; company would be ${formatINR(autoAmount)}`;
  } else if (!company && sum !== total) {
    error = `Shares must add up to ${formatINR(total / 100)}; typed ${formatINR(sum / 100)}`;
  }

  return { shares, autoAmount, error };
}
