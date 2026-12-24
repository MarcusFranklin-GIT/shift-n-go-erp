import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CarDetail } from "@/app/(protected)/cars/[id]/car-detail";
import { PartyField, type CarParties } from "@/app/(protected)/cars/[id]/money-entry";
import type { CapitalSummaryRow, Car, InvestorFreeBalance, Party } from "@/lib/types";

const props = vi.hoisted(() => ({ expenses: undefined as unknown, contributions: undefined as unknown }));

vi.mock("@/app/(protected)/cars/[id]/expenses-section", () => ({
  ExpensesSection: (p: unknown) => {
    props.expenses = p;
    return null;
  },
}));
vi.mock("@/app/(protected)/cars/[id]/contributions-section", () => ({
  ContributionsSection: (p: unknown) => {
    props.contributions = p;
    return null;
  },
}));
vi.mock("@/app/(protected)/cars/[id]/sale-section", () => ({ SaleSection: () => null }));

const company = { id: "co", kind: "company", name: "Shift N GO" } as Party;

const car = {
  id: "car-1",
  reg_no: "KA01AB1234",
  make: "Maruti",
  model: "Swift",
  year: 2020,
  status: "Available",
  purchase_price: 600000,
  expected_price: null,
  purchased_on: "2026-12-01",
} as Car;

// Free balances: Ravi is fully invested; Asha and Kiran are not funding this car.
const free: InvestorFreeBalance[] = [
  { party_id: "ravi", party_name: "Ravi", free_balance: 0, cash: 0, bank: 0 },
  { party_id: "meena", party_name: "Meena", free_balance: 2000, cash: 0, bank: 2000 },
  { party_id: "asha", party_name: "Asha", free_balance: 50000, cash: 0, bank: 50000 },
  { party_id: "kiran", party_name: "Kiran", free_balance: 40000, cash: 0, bank: 40000 },
];

function capital(party_id: string, party_name: string, contributions: number, expenses = 0) {
  return {
    party_id,
    party_name,
    party_kind: party_id === "co" ? "company" : "investor",
    contributions,
    expenses,
    total_capital: contributions + expenses,
  } as CapitalSummaryRow;
}

const members = [
  capital("co", "Shift N GO", 200000),
  capital("ravi", "Ravi", 300000),
  capital("meena", "Meena", 100000),
  // Paid an expense once, never funded the car.
  capital("kiran", "Kiran", 0, 1000),
];

/** The page's data as `carPage` returns it, for a car with this capital in it. */
function openCarPage(capitalSummary: CapitalSummaryRow[]) {
  const funders = capitalSummary.filter((row) => Number(row.contributions) > 0);
  render(
    <CarDetail
      car={car}
      contributions={[]}
      expenses={[]}
      capitalSummary={capitalSummary}
      totalCost={601000}
      company={company}
      investors={free.filter((inv) => Number(inv.free_balance) > 0)}
      expensePayers={free.filter((inv) => funders.some((row) => row.party_id === inv.party_id))}
      sale={null}
      saleShares={[]}
    />,
  );
  return {
    expenses: props.expenses as CarParties,
    contributions: props.contributions as CarParties,
  };
}

const balances = (parties: CarParties) =>
  Object.fromEntries(parties.investors.map((inv) => [inv.party_id, Number(inv.free_balance)]));

beforeEach(() => {
  props.expenses = undefined;
  props.contributions = undefined;
});
afterEach(cleanup);

describe("car expense payers", () => {
  it("offers every investor funding this car, including one with 0 free", () => {
    const { expenses } = openCarPage(members);

    expect(expenses.company.id).toBe("co");
    expect(balances(expenses)).toMatchObject({ ravi: 0, meena: 2000 });
  });

  it("leaves out an outsider with free money", () => {
    const { expenses } = openCarPage(members);

    expect(balances(expenses)).not.toHaveProperty("asha");
  });

  it("leaves out an investor who only paid an expense on the car, but still names them", () => {
    const { expenses } = openCarPage(members);

    expect(balances(expenses)).not.toHaveProperty("kiran");
    expect(expenses.names.get("kiran")).toBe("Kiran");
  });

  it("offers only the company on a car with no investors", () => {
    const { expenses } = openCarPage([capital("co", "Shift N GO", 600000)]);

    expect(expenses.company.id).toBe("co");
    expect(expenses.investors).toEqual([]);
  });

  it("shows each investor's free amount in the Paid by options", async () => {
    const { expenses } = openCarPage(members);
    cleanup();

    render(
      <PartyField
        label="Paid by"
        value="co"
        onChange={() => {}}
        company={expenses.company}
        investors={expenses.investors}
      />,
    );
    fireEvent.click(screen.getByRole("combobox"));
    const options = await screen.findAllByRole("option");

    expect(options.map((option) => option.textContent).sort()).toEqual([
      "Meena (₹2,000.00 free)",
      "Ravi (₹0.00 free)",
      "Shift N GO (company)",
    ]);
  });

  it("still offers only investors with free balance for Add contribution", () => {
    const { contributions } = openCarPage(members);

    expect(balances(contributions)).toEqual({ meena: 2000, asha: 50000, kiran: 40000 });
  });
});
