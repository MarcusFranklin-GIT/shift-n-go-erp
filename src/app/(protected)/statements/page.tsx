import { redirect } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";

/** Old address: statements now sit on each investor's page. */
export default async function StatementsPage() {
  await ownerRead(async () => null);
  redirect("/investors");
}
