import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AddCarForm } from "@/app/(protected)/cars/add-car-form";
import { ContributionsSection } from "@/app/(protected)/cars/[id]/contributions-section";
import { ExpensesSection } from "@/app/(protected)/cars/[id]/expenses-section";
import { InvestorsList } from "@/app/(protected)/investors/investors-list";
import type { Party } from "@/lib/types";

const actions = vi.hoisted(() => ({
  createCar: vi.fn(),
  addCarExpense: vi.fn(),
  updateCarExpense: vi.fn(),
  removeCarExpense: vi.fn(),
  addCarContribution: vi.fn(),
  updateCarContribution: vi.fn(),
  removeCarContribution: vi.fn(),
}));
const createInvestor = vi.hoisted(() => vi.fn());
vi.mock("@/server/cars/actions", () => actions);
vi.mock("@/server/investors/actions", () => ({ createInvestor }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const parties = {
  company: { id: "co", kind: "company", name: "Shift N GO" } as Party,
  investors: [],
  names: new Map([["co", "Shift N GO"]]),
};
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const MESSAGE = /^Cash and bank must add up to ₹5,000/;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// The split sits below the fold on a phone, so Save must also say why it did nothing.
describe("a split error is shown by the save button", () => {
  it.each([
    ["expense", () => render(<ExpensesSection carId="car" expenses={[]} isSold={false} {...parties} />)],
    [
      "contribution",
      () => render(<ContributionsSection carId="car" contributions={[]} isSold={false} {...parties} />),
    ],
  ])("%s", (name, open) => {
    open();
    fireEvent.click(screen.getByRole("button", { name: `Add ${name}` }));
    if (name === "expense") type("Category", "RTO");
    type("Amount", "5,000");
    type("Cash", "1,000");
    expect(screen.getAllByText(MESSAGE)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: `Save ${name}` }));
    expect(screen.getAllByText(MESSAGE)).toHaveLength(2);
    expect(actions.addCarExpense).not.toHaveBeenCalled();
    expect(actions.addCarContribution).not.toHaveBeenCalled();

    type("Cash", "5,000");
    expect(screen.queryByText(MESSAGE)).toBeNull();
  });

  it("new investor", () => {
    render(<InvestorsList positions={[]} totals={{ deposited: 0, profit: 0, loss: 0, net_return: 0 }} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Add investor" })[0]);
    type("Name", "Asha");
    type("Initial investment", "5,000");
    type("Cash", "1,000");
    expect(screen.getAllByText(MESSAGE)).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Save investor" }));
    expect(screen.getAllByText(MESSAGE)).toHaveLength(2);
    expect(createInvestor).not.toHaveBeenCalled();

    // Without an opening deposit there is nothing to split.
    type("Initial investment", "");
    expect(screen.queryByText(MESSAGE)).toBeNull();
  });

  it.each([
    ["drawer", { open: true, onOpenChange: vi.fn() }],
    ["page", undefined],
  ])("add car (%s), naming who the split is for", (_, drawer) => {
    const asha = { party_id: "a", party_name: "Asha", free_balance: 5000, cash: 1000, bank: 4000 };
    render(<AddCarForm company={parties.company} investors={[asha]} drawer={drawer} />);
    type("Purchase price", "9,000");
    fireEvent.click(screen.getByRole("button", { name: "Add investor" }));
    type("Investor 1 amount", "5,000");
    expect(screen.queryByText(/^Investor 1: /)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Create car" }));
    expect(screen.getByText(/^Investor 1: Only ₹1,000.* in cash$/)).toBeTruthy();

    const company = within(screen.getByRole("group", { name: "Company cash and bank split" }));
    fireEvent.change(company.getByLabelText("Cash"), { target: { value: "1" } });
    expect(screen.getByText(/^Shift N GO: Cash and bank must add up to ₹4,000/)).toBeTruthy();
    expect(actions.createCar).not.toHaveBeenCalled();
  });
});
