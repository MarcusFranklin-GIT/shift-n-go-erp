import { ownerRead } from "@/server/auth/owner";
import * as investors from "@/server/investors/service";
import { InvestorsList } from "./investors-list";

export default async function InvestorsPage() {
  const positions = await ownerRead((ctx) => investors.positions(ctx));

  return <InvestorsList positions={positions} />;
}
