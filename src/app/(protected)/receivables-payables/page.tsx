import { ownerRead } from "@/server/auth/owner";
import * as entries from "@/server/receivables-payables/service";
import { RPList } from "./rp-list";

export default async function ReceivablesPayablesPage() {
  const [rows, totals] = await ownerRead((ctx) =>
    Promise.all([entries.list(ctx), entries.openTotals(ctx)])
  );

  return (
    <RPList
      entries={rows}
      totalReceivable={totals.receivables_open}
      totalPayable={totals.payables_open}
    />
  );
}
