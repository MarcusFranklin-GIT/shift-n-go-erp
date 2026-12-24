import { ownerRead } from "@/server/auth/owner";
import * as holding from "@/server/holding-charges/service";
import * as entries from "@/server/receivables-payables/service";
import { RPList } from "./rp-list";

export default async function ReceivablesPayablesPage() {
  const [rows, totals, charges] = await ownerRead((ctx) =>
    Promise.all([entries.list(ctx), entries.openTotals(ctx), holding.list(ctx)])
  );

  return (
    <RPList
      entries={rows}
      charges={charges}
      totalReceivable={totals.receivables_open}
      totalPayable={totals.payables_open}
    />
  );
}
