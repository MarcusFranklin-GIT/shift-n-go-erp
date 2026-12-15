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
