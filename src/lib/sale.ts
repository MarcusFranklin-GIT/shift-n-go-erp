import { toRupeeString } from "./format";
import { fromPaise, toPaise } from "./paise";

interface SaleParty {
  party_id: string;
  party_kind: string;
  total_capital: number;
}

/** Parties with money in the car, company last so it is the one auto-filled (W2). */
export function saleParties<T extends SaleParty>(rows: T[]): T[] {
  return rows
    .filter((row) => Number(row.total_capital) > 0)
    .sort((a, b) => Number(a.party_kind === "company") - Number(b.party_kind === "company"));
}

/**
 * Shares to send: every party but the last as typed (blank is 0); the last takes the
 * rest of the profit or loss. `invalid` lists parties whose text is not an amount.
 */
export function saleShares(
  parties: { party_id: string }[],
  typed: Record<string, string>,
  result: number | string,
): { shares: { party_id: string; amount: string }[]; invalid: string[] } {
  const invalid: string[] = [];
  let rest = Math.abs(toPaise(result));
  const shares = parties.map((party, index) => {
    if (index === parties.length - 1) {
      return { party_id: party.party_id, amount: fromPaise(Math.max(0, rest)) };
    }
    const text = (typed[party.party_id] ?? "").trim();
    const value = text === "" ? "0" : toRupeeString(text);
    if (value === null) invalid.push(party.party_id);
    const amount = value ?? "0";
    rest -= toPaise(amount);
    return { party_id: party.party_id, amount };
  });
  return { shares, invalid };
}
