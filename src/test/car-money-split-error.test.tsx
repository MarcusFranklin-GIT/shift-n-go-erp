import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ContributionsSection } from "@/app/(protected)/cars/[id]/contributions-section";
import { ExpensesSection } from "@/app/(protected)/cars/[id]/expenses-section";
import type { Party } from "@/lib/types";

const actions = vi.hoisted(() => ({
  addCarExpense: vi.fn(),
  updateCarExpense: vi.fn(),
  removeCarExpense: vi.fn(),
  addCarContribution: vi.fn(),
  updateCarContribution: vi.fn(),
  removeCarContribution: vi.fn(),
}));
vi.mock("@/server/cars/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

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
});
