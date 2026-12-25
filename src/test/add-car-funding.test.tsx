import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AddCarForm } from "@/app/(protected)/cars/add-car-form";

const createCar = vi.hoisted(() => vi.fn());
vi.mock("@/server/cars/actions", () => ({ createCar }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const investor = (id: string, name: string) => ({
  party_id: id,
  party_name: name,
  free_balance: 2498000,
  cash: 0,
  bank: 2498000,
});
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const split = (who: string) => within(screen.getByRole("group", { name: `${who} cash and bank split` }));
const bankOf = (who: string) => split(who).getByLabelText<HTMLInputElement>("Bank").value;

beforeEach(() => {
  createCar.mockResolvedValue({ data: "car", error: null });
  render(
    <AddCarForm
      company={{ id: "co", name: "Shift N GO" }}
      investors={[investor("a", "Asha"), investor("b", "Ravi")]}
    />,
  );
  type("Purchase price", "5,00,000");
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("add car funding", () => {
  it("keeps the company on all bank when an investor takes part of the price", async () => {
    fireEvent.click(split("Company").getByRole("button", { name: "All bank" }));
    click("Add investor");
    type("Investor 1 amount", "5,00,000");
    type("Investor 1 amount", "1,00,000");
    fireEvent.click(split("Investor 1").getByRole("button", { name: "All bank" }));
    type("Investor 1 amount", "2,00,000");

    expect(bankOf("Company")).toBe("300000.00");
    expect(bankOf("Investor 1")).toBe("2,00,000");
    click("Create car");
    await waitFor(() => expect(createCar).toHaveBeenCalledOnce());
    expect(createCar.mock.calls[0][0].funding).toEqual([
      { party_id: "co", amount: "300000.00", cash: "0", bank: "300000.00" },
      { party_id: "a", amount: "2,00,000", cash: "0", bank: "200000" },
    ]);
  });

  it("offers no full-balance button and stops an investor at the purchase price", () => {
    click("Add investor");
    expect(screen.queryByRole("button", { name: "Use full balance" })).toBeNull();
    type("Investor 1 amount", "5,00,000");
    expect(screen.queryByText(/^At most/)).toBeNull();

    type("Investor 1 amount", "24,98,000");
    expect(screen.getByText(/^At most ₹5,00,000.*: that is what is left of the purchase price$/)).toBeTruthy();
    click("Create car");
    expect(createCar).not.toHaveBeenCalled();
  });

  it("counts the other investors towards the limit", () => {
    click("Add investor");
    type("Investor 1 amount", "3,00,000");
    click("Add investor");
    type("Investor 2 amount", "2,50,000");
    expect(screen.getByText(/^At most ₹2,00,000/)).toBeTruthy();
    type("Investor 2 amount", "2,00,000");
    expect(screen.queryByText(/^At most/)).toBeNull();
  });
});
