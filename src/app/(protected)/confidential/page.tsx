import { ownerRead } from "@/server/auth/owner";
import * as cars from "@/server/cars/service";
import * as confidential from "@/server/confidential/service";
import { ConfidentialList } from "./confidential-list";

export default async function ConfidentialPage() {
  const [profits, carRows, earnings] = await ownerRead((ctx) =>
    Promise.all([confidential.list(ctx), cars.list(ctx), confidential.totals(ctx)]),
  );

  return (
    <ConfidentialList
      profits={profits}
      cars={carRows.map(({ id, make, model, year, reg_no }) => ({ id, make, model, year, reg_no }))}
      total={earnings.total}
    />
  );
}
