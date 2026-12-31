import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SaleDrawer } from "@/app/(protected)/cars/[id]/sale-drawer";
import type { CarSale, CarSaleShare, CapitalSummaryRow } from "@/lib/types";

// W4 / W18 car: cost 6,00,000, sold for 6,90,000 (typed), so profit 90,000. The Server Actions are mocked.
const actions = vi.hoisted(() => ({
  previewSale: vi.fn(async (input: { sale_price: string }) => ({
    data: {
      cost: 600000,
      result: Number(input.sale_price) - 600000,
      parties: [],
      errors: [],
      warnings: [],
      company_return: 0,
    },
    error: null,
  })),
  saleEntryDate: vi.fn(async () => ({ data: "2026-12-20", error: null })),
  recordSale: vi.fn(async () => ({ data: "s", error: null })),
  editSale: vi.fn(async () => ({ data: null, error: null })),
}));
vi.mock("@/server/sales/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const party = (party_id: string, party_name: string, party_kind: string, total_capital: number) =>
  ({ party_id, party_name, party_kind, contributions: total_capital, expenses: 0, total_capital }) as CapitalSummaryRow;

const capital = [
  party("c", "Company", "company", 200000),
  party("m", "Meena", "investor", 100000),
  party("r", "Ravi", "investor", 300000),
];

function open(sale: CarSale | null = null, saleShares: CarSaleShare[] = []) {
  render(
    <SaleDrawer
      open
      onOpenChange={() => {}}
      carId="car"
      capitalSummary={capital}
      sale={sale}
      saleShares={saleShares}
    />,
  );
  // A new sale starts with no price; the owner types it.
  if (!sale) {
    expect(salePrice().value).toBe("");
    fireEvent.change(salePrice(), { target: { value: "690000" } });
  }
}

const wait = { timeout: 3000 };
const salePrice = () => screen.getByLabelText<HTMLInputElement>(/^Sale price/);
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(`${name} share`);
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const values = () => ({ meena: field("Meena").value, ravi: field("Ravi").value, company: field("Company").value });
const ready = () => screen.findByLabelText("Company share", {}, wait);
const review = (name = "Review sale") => screen.getByRole<HTMLButtonElement>("button", { name });
const reviewEnabled = (name?: string) => waitFor(() => expect(review(name).disabled).toBe(false), wait);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("sale drawer two-way split", () => {
  it("company typed fills the investors equally", async () => {
    open();
    await ready();
    type("Company", "45,000");
    expect(values()).toEqual({ meena: "22500.00", ravi: "22500.00", company: "45,000" });
  });

  it("then editing one investor keeps the other and recalculates the company", async () => {
    open();
    await ready();
    type("Company", "45000");
    type("Ravi", "30000");
    expect(values()).toEqual({ meena: "22500.00", ravi: "30000", company: "37500.00" });
  });

  it("W18k: a suggestion left on screen is blank when the company is typed again", async () => {
    open();
    await ready();
    type("Company", "45000");
    type("Ravi", "30000");
    expect(values()).toEqual({ meena: "22500.00", ravi: "30000", company: "37500.00" });
    type("Company", "50000");
    expect(values()).toEqual({ meena: "10000.00", ravi: "30000.00", company: "50000" });
  });

  it("W18l: a suggested 0 is blank when the company is typed again", async () => {
    open();
    await ready();
    type("Company", "90000");
    expect(values()).toEqual({ meena: "0.00", ravi: "0.00", company: "90000" });
    type("Ravi", "10000");
    type("Company", "60000");
    expect(values()).toEqual({ meena: "20000.00", ravi: "10000.00", company: "60000" });
  });

  it("a typed amount that was scaled still counts as typed", async () => {
    open();
    await ready();
    type("Ravi", "30000");
    type("Meena", "15000");
    type("Company", "60000");
    type("Ravi", "25000");
    type("Company", "50000");
    // Both are typed (25,000 and 10,000), so both scale to the 40,000 left.
    expect(values()).toEqual({ meena: "11428.58", ravi: "28571.42", company: "50000" });
  });

  it("a cleared company field says empty counts as 0", async () => {
    open();
    await ready();
    type("Company", "45000");
    expect(screen.queryByText(/empty counts as 0/)).toBeNull();
    type("Company", "");
    expect(screen.getByText(/empty counts as 0/)).toBeDefined();
  });

  it("a cleared company field stays empty and counts as 0", async () => {
    open();
    await ready();
    type("Company", "45000");
    type("Company", "");
    expect(values()).toEqual({ meena: "45000.00", ravi: "45000.00", company: "" });
    await reviewEnabled();
    expect(field("Company").value).toBe("");
  });

  it("company above the profit shows the error once and disables Review", async () => {
    open();
    await ready();
    await reviewEnabled();
    type("Company", "100000");
    expect(screen.getAllByText("Company share cannot be more than the total ₹90,000.00")).toHaveLength(1);
    expect(field("Company").getAttribute("aria-invalid")).toBe("true");
    expect(values()).toEqual({ meena: "", ravi: "", company: "100000" });
    expect(review().disabled).toBe(true);
  });

  it("records exactly the amounts shown, to the paisa", async () => {
    open();
    await ready();
    type("Company", "44999.99");
    expect(values()).toEqual({ meena: "22500.01", ravi: "22500.00", company: "44999.99" });
    await reviewEnabled();
    fireEvent.click(review());
    expect((await screen.findByText(/^Sold for/)).textContent).toContain(
      "Meena ₹22,500.01, Ravi ₹22,500.00, Company ₹44,999.99",
    );
    fireEvent.click(screen.getByRole("button", { name: "Confirm sale" }));
    await waitFor(() =>
      expect(actions.recordSale).toHaveBeenCalledWith(
        expect.objectContaining({
          car_id: "car",
          sale_price: "690000",
          shares: [
            { party_id: "m", amount: 22500.01 },
            { party_id: "r", amount: 22500 },
            { party_id: "c", amount: 44999.99 },
          ],
        }),
      ),
    );
    // 2250001 + 2250000 + 4499999 paise = the 90,000.00 profit
  });

  it("an existing sale opens with its saved shares and submits what it then shows", async () => {
    const sale = {
      id: "s",
      car_id: "car",
      sale_price: 690000,
      sold_on: "2026-12-20",
      buyer: "Buyer",
      return_cash: null,
      return_bank: null,
      version: 1,
    } as CarSale;
    const saved = [
      { party_id: "m", amount: 0 },
      { party_id: "r", amount: 30000 },
      { party_id: "c", amount: 60000 },
    ] as CarSaleShare[];
    open(sale, saved);
    await ready();
    expect(values()).toEqual({ meena: "0", ravi: "30000", company: "60000.00" });

    // A stored 0 is a typed 0, not a blank: Ravi alone scales.
    type("Company", "50000");
    expect(values()).toEqual({ meena: "0.00", ravi: "40000.00", company: "50000" });
    await reviewEnabled("Review changes");
    fireEvent.click(review("Review changes"));
    fireEvent.click(await screen.findByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(actions.editSale).toHaveBeenCalledWith(
        expect.objectContaining({
          entry_date: "2026-12-20",
          shares: [
            { party_id: "m", amount: 0 },
            { party_id: "r", amount: 40000 },
            { party_id: "c", amount: 50000 },
          ],
        }),
      ),
    );
  });
});
