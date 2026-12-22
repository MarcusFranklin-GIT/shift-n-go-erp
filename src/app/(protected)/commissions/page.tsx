import { ownerRead } from "@/server/auth/owner";
import * as commissions from "@/server/commissions/service";
import { CommissionsList } from "./commissions-list";

export default async function CommissionsPage() {
  const { commissions: rows, total } = await ownerRead(commissions.list);

  return <CommissionsList commissions={rows} total={total} />;
}
