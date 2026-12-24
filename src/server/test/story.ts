import type { Db, MongoClient } from "mongodb";

import * as capital from "../capital/service";
import * as cars from "../cars/service";
import * as commissions from "../commissions/service";
import * as confidential from "../confidential/service";
import { runTx, type Tx } from "../db/tx";
import * as investors from "../investors/service";
import * as expenses from "../office-expenses/service";
import * as parkSell from "../park-sell/service";
import * as sales from "../sales/service";
import * as statements from "../statements/service";

/** Rupees -> paise. */
export const r = (rupees: number) => Math.round(rupees * 100);

/** The sample story behind parity.json, through the services. Also what `pnpm db:seed` writes. */
export async function seedStory(db: Db, client: MongoClient) {
  const tx = <T>(work: (t: Tx) => Promise<T>) => runTx({ client, db, userId: "owner" }, work);
  const co = String((await db.collection("parties").findOne({ kind: "company" }))!._id);

  const investor = (name: string, rupees: number) =>
    tx((t) => investors.create(t, { name, initial: r(rupees), date: "2025-01-01" }));
  const ravi = await investor("Ravi", 500000);
  const meena = await investor("Meena", 300000);
  const asha = await investor("Asha", 200000);

  await tx((t) =>
    capital.deposit(t, {
      amount: r(2000000),
      date: "2025-01-02",
      source: "owner_funds",
      note: "sample opening cash",
    })
  );

  const by = (party_id: string, rupees: number) => ({ party_id, amount: r(rupees) });

  const ka01 = await tx((t) =>
    cars.create(t, { reg_no: "KA-01", purchase_price: r(400000), purchased_on: "2025-01-15" }, [
      by(co, 200000),
      by(ravi, 200000),
    ])
  );
  const spend = (paid_by_party_id: string, category: string, rupees: number, date: string) =>
    tx((t) =>
      cars.addExpense(t, {
        car_id: ka01,
        paid_by_party_id,
        category,
        amount: r(rupees),
        date,
      })
    );
  await spend(co, "repairs", 15000, "2025-01-16");
  await spend(ravi, "rto", 5000, "2025-01-17");
  await tx((t) =>
    sales.record(t, {
      car_id: ka01,
      sale_price: r(500000),
      sold_on: "2025-02-01",
      buyer: "Sample Buyer",
      shares: [by(ravi, 40000), by(co, 40000)],
    })
  );

  const mh01 = await tx((t) =>
    cars.create(t, { reg_no: "MH-01", purchase_price: r(300000), purchased_on: "2025-03-01" }, [
      by(co, 200000),
      by(meena, 100000),
    ])
  );

  await tx((t) =>
    confidential.record(t, { amount: r(25000), date: "2025-02-02", car_id: ka01, note: "sample" })
  );
  await tx((t) =>
    expenses.createTemplate(t, { name: "Sample rent", amount: r(12000), day_of_month: 5 })
  );
  await tx((t) =>
    commissions.create(t, {
      kind: "car_deal_buyer",
      description: "sample commission",
      amount: r(8000),
      received_on: "2025-02-10",
    })
  );
  await tx((t) =>
    parkSell.create(t, {
      owner_name: "Sample P&S owner",
      owner_price: r(250000),
      expected_price: r(275000),
    })
  );
  const statement = await tx((t) =>
    statements.create(t, { party_id: ravi, period_from: "2025-01-01", period_to: "2025-02-28" })
  );
  await tx((t) => statements.approve(t, statement));

  return { tx, co, ravi, meena, asha, ka01, mh01, statement };
}
