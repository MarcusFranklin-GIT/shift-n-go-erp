import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExpensesList } from "@/app/(protected)/expenses/expenses-list";
import type { OfficeExpense } from "@/lib/types";

const actions = vi.hoisted(() => ({
  createExpense: vi.fn(),
  updateExpense: vi.fn(),
  markExpensePaid: vi.fn(),
  markExpenseUnpaid: vi.fn(),
  createTemplate: vi.fn(),
  updateTemplate: vi.fn(),
  setTemplateActive: vi.fn(),
  deleteTemplate: vi.fn(),
}));
vi.mock("@/server/office-expenses/actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

const expense = (extra: { paid_to: string | null; description: string | null }) =>
  ({
    id: "e1",
    template_id: null,
    name: "Shed repair",
    amount: 500,
    due_on: "2025-06-05",
    paid: false,
    paid_on: null,
    cash_amount: null,
    bank_amount: null,
    created_at: "2025-06-01T00:00:00.000Z",
    deleted_at: null,
    ...extra,
  }) as OfficeExpense;

const list = (expenses: OfficeExpense[] = []) =>
  render(
    <ExpensesList expenses={expenses} templates={[]} totalUnpaid={0} totalPaid={0} remindersFailed={false} />
  );
const click = (name: string) => fireEvent.click(screen.getAllByRole("button", { name })[0]);
const field = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string, value: string) => fireEvent.change(field(label), { target: { value } });

beforeEach(() => {
  actions.createExpense.mockResolvedValue({ data: "new", error: null });
  actions.updateExpense.mockResolvedValue({ data: null, error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("office expense purpose, paid to and description", () => {
  it("asks for a purpose, not a name", () => {
    list();
    click("Add expense");
    expect(screen.queryByLabelText("Name")).toBeNull();
    type("Purpose", "   ");
    type("Amount", "500");
    // The drawer's submit button comes after the page's "Add expense".
    fireEvent.click(screen.getAllByRole("button", { name: "Add expense" }).at(-1)!);
    expect(screen.getByText("Enter the purpose.")).toBeTruthy();
    expect(actions.createExpense).not.toHaveBeenCalled();
  });

  it.each([
    ["left empty", "", "", null, null],
    ["typed", " Ravi ", " Roof sheets ", "Ravi", "Roof sheets"],
  ])("sends both optional fields: %s", async (_, paidTo, description, paid_to, sent) => {
    list();
    click("Add expense");
    type("Purpose", "Shed repair");
    type("Amount", "500");
    type("Paid to (optional)", paidTo);
    type("Description (optional)", description);
    fireEvent.submit(field("Amount").closest("form")!);
    await waitFor(() => expect(actions.createExpense).toHaveBeenCalled());
    expect(actions.createExpense).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Shed repair", paid_to, description: sent })
    );
  });

  it("prefills Edit, with a multi-line description, and clears an emptied field", async () => {
    list([expense({ paid_to: "Ravi", description: "Roof sheets\nand labour" })]);
    click("Edit");
    expect(field("Purpose").value).toBe("Shed repair");
    expect(field("Paid to (optional)").value).toBe("Ravi");
    expect(field("Description (optional)").tagName).toBe("TEXTAREA");
    expect(field("Description (optional)").value).toBe("Roof sheets\nand labour");

    type("Paid to (optional)", "  ");
    fireEvent.submit(field("Amount").closest("form")!);
    await waitFor(() => expect(actions.updateExpense).toHaveBeenCalled());
    expect(actions.updateExpense).toHaveBeenCalledWith(
      expect.objectContaining({ id: "e1", paid_to: null, description: "Roof sheets\nand labour" })
    );
  });

  it("lists the payee and description when filled", () => {
    list([expense({ paid_to: "Ravi", description: "Roof sheets\nand labour" })]);
    expect(screen.getAllByText("Paid to Ravi").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Roof sheets and labour").length).toBeGreaterThan(0);
  });

  it("lists no payee text when empty", () => {
    list([expense({ paid_to: null, description: null })]);
    expect(screen.getAllByText("Shed repair").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Paid to/)).toBeNull();
  });
});
