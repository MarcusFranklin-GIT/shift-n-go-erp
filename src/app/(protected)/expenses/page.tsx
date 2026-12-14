import { createClient } from "@/lib/supabase/server";
import { ExpensesList } from "./expenses-list";
import type { OfficeExpense, OfficeExpenseTemplate, CompanyItemsSummary } from "@/lib/types";

export default async function ExpensesPage() {
  const supabase = await createClient();

  // Creates this month's reminders first, so the list and totals include them.
  const generated = await supabase.rpc("generate_due_office_expenses");

  const [expensesRes, templatesRes, summaryRes] = await Promise.all([
    supabase
      .from("office_expenses")
      .select("*")
      .is("deleted_at", null)
      .order("due_on", { ascending: false })
      .returns<OfficeExpense[]>(),
    supabase
      .from("office_expense_templates")
      .select("*")
      .is("deleted_at", null)
      .order("name")
      .returns<OfficeExpenseTemplate[]>(),
    supabase.rpc("company_items_summary"),
  ]);

  if (expensesRes.error || templatesRes.error || summaryRes.error) {
    throw new Error("Could not load office expenses");
  }

  const summary = summaryRes.data as CompanyItemsSummary;

  return (
    <ExpensesList
      expenses={expensesRes.data ?? []}
      templates={templatesRes.data ?? []}
      totalUnpaid={summary.expenses_unpaid}
      totalPaid={summary.expenses_paid}
      remindersFailed={!!generated.error}
    />
  );
}
