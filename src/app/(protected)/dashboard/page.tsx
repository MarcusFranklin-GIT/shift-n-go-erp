import { unstable_rethrow } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as dashboard from "@/server/dashboard/service";
import * as expenses from "@/server/office-expenses/service";
import { DashboardView } from "./dashboard-view";

export default async function DashboardPage() {
  const data = await ownerRead(async (ctx) => {
    // Creates this month's reminders first, so the totals and due cards include them.
    let remindersFailed = false;
    try {
      await expenses.generateDue(ctx);
    } catch (error) {
      unstable_rethrow(error);
      console.error(error);
      remindersFailed = true;
    }
    return { ...(await dashboard.home(ctx)), remindersFailed };
  });

  return <DashboardView {...data} />;
}
