import { createClient } from "@/lib/supabase/server";
import { ExpensesList } from "./expenses-list";
import type { OfficeExpense, OfficeExpenseTemplate } from "@/lib/types";

export default async function ExpensesPage() {
  const supabase = await createClient();

  const [{ data: expenses }, { data: templates }] = await Promise.all([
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
  ]);

  return <ExpensesList initialExpenses={expenses ?? []} initialTemplates={templates ?? []} />;
}
