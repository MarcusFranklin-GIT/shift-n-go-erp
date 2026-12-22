import { ownerRead } from "@/server/auth/owner";
import * as parkSell from "@/server/park-sell/service";
import { ParkSellList } from "./park-sell-list";

export default async function ParkSellPage() {
  const [cars, totalIncome] = await ownerRead((ctx) =>
    Promise.all([parkSell.list(ctx), parkSell.income(ctx)]),
  );

  return <ParkSellList cars={cars} totalIncome={totalIncome} />;
}
