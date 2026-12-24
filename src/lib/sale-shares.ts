import { formatINR, parseAmount, toRupeeString } from "@/lib/format";
import { fromPaise, toPaise } from "@/lib/paise";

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

/**
 * The other direction: the company share is typed and the investor amounts are worked out.
 * Typed investor amounts stay and blank ones split what is left equally. With no blank, or
 * typed amounts above what is left, the typed ones scale in proportion (blank ones get 0).
 * All typed 0 splits equally. Amounts invested are never looked at.
 * On an error `typed` comes back unchanged.
 */
export function fillInvestors(
  parties: { party_id: string; party_kind: string }[],
  typed: Record<string, string>,
  result: number,
  companyTyped: string,
): { typed: Record<string, string>; error: string | null } {
  const total = toPaise(Math.abs(result));
  const companyText = companyTyped.trim() === "" ? "0" : toRupeeString(companyTyped);
  if (companyText === null) return { typed, error: "Enter an amount like 4,00,000" };
  const rest = total - toPaise(companyText);
  if (rest < 0) {
    return { typed, error: `Company share cannot be more than the total ${formatINR(fromPaise(total))}` };
  }

  // null = blank; invalid text counts as blank.
  const investors = parties
    .filter((p) => p.party_kind !== "company")
    .map((p) => {
      const text = toRupeeString(typed[p.party_id] ?? "");
      return { id: p.party_id, paise: text === null ? null : toPaise(text) };
    });
  const sum = investors.reduce((all, i) => all + (i.paise ?? 0), 0);
  const blanks = investors.filter((i) => i.paise === null).length;

  // Each investor's weight in the amount being shared out; weight 0 takes none of it.
  let pool = rest;
  let kept = false;
  let weights: number[];
  if (blanks > 0 && sum <= rest) {
    pool = rest - sum;
    kept = true;
    weights = investors.map((i) => (i.paise === null ? 1 : 0));
  } else if (sum > 0) {
    weights = investors.map((i) => i.paise ?? 0);
  } else {
    weights = investors.map(() => 1);
  }

  // Round down to the paisa (BigInt, as paise times paise overflows a number) ...
  const weightSum = weights.reduce((all, w) => all + w, 0);
  const amounts = weights.map((w) =>
    w === 0 ? 0 : Number((BigInt(pool) * BigInt(w)) / BigInt(weightSum)),
  );
  // ... then hand out the leftover paise one each, in displayed order.
  let left = weightSum === 0 ? 0 : pool - amounts.reduce((all, a) => all + a, 0);
  weights.forEach((w, index) => {
    if (w > 0 && left > 0) {
      amounts[index] += 1;
      left -= 1;
    }
  });

  return {
    typed: Object.fromEntries(
      investors.map((i, index) => [i.id, fromPaise(amounts[index] + (kept ? (i.paise ?? 0) : 0))]),
    ),
    error: null,
  };
}
