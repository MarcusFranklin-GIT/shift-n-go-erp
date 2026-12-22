import { unstable_rethrow } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as expenses from "@/server/office-expenses/service";
import { ExpensesList } from "./expenses-list";

export default async function ExpensesPage() {
  const { remindersFailed, ...data } = await ownerRead(async (ctx) => {
    // Creates this month's reminders first, so the list and totals include them.
    let remindersFailed = false;
    try {
      await expenses.generateDue(ctx);
    } catch (error) {
      unstable_rethrow(error);
      console.error(error);
      remindersFailed = true;
    }
    return { ...(await expenses.list(ctx)), remindersFailed };
  });

  return (
    <ExpensesList
      expenses={data.expenses}
      templates={data.templates}
      totalUnpaid={data.unpaid}
      totalPaid={data.paid}
      remindersFailed={remindersFailed}
    />
  );
}
