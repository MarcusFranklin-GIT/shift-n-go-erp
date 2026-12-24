import { ownerRead } from "@/server/auth/owner";
import * as investors from "@/server/investors/service";
import { InvestorsList } from "./investors-list";

export default async function InvestorsPage() {
  const [positions, totals] = await ownerRead((ctx) =>
    Promise.all([investors.positions(ctx), investors.totals(ctx)]),
  );

  return <InvestorsList positions={positions} totals={totals} />;
}
