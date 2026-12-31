import "server-only";

import { carTitle } from "@/lib/car";
import { toPaise } from "@/lib/paise";
import type { CarStatement } from "@/lib/types";

import type { Reader } from "../capital/service";
import * as cars from "../cars/service";
import * as holding from "../holding-charges/service";
import { toRupees } from "../money";

/**
 * One car over its whole life, read live; nothing is stored. It names every party's money and
 * share. It is built only from the car page and its holding charge.
 */
export async function forCar(reader: Reader, carId: string): Promise<CarStatement | null> {
  const page = await cars.carPage(reader, carId);
  if (!page) return null;
  const { car, company, sale, saleShares } = page;
  const charge = await holding.forCar(reader, carId);

  const sum = <T>(rows: T[], paise: (row: T) => number) =>
    rows.reduce((total, row) => total + paise(row), 0);

  const result = sale
    ? toPaise(sale.sale_price) -
      sum([...page.contributions, ...page.expenses], (row) => toPaise(row.amount))
    : 0;
  // Sale shares are stored unsigned; on a loss each one is taken from the party.
  const sign = result < 0 ? -1 : 1;

  const money = new Map(page.capitalSummary.map((row) => [row.party_id, row]));
  // A share can belong to a party with no money in the car, so it is added here.
  const ids = new Set([...money.keys(), ...saleShares.map((share) => share.party_id)]);
  const parties = [...ids]
    .map((id) => {
      const row = money.get(id);
      const isCompany = id === company.id;
      const contributed = toPaise(row?.contributions ?? 0);
      const expenses = toPaise(row?.expenses ?? 0);
      return {
        party_id: id,
        party_name: isCompany
          ? company.name
          : (row?.party_name ??
            page.investors.find((investor) => investor.party_id === id)!.party_name),
        party_kind: isCompany ? ("company" as const) : ("investor" as const),
        contributed,
        expenses,
        share: sale
          ? sign *
            sum(
              saleShares.filter((share) => share.party_id === id),
              (share) => toPaise(share.amount)
            )
          : null,
      };
    })
    // Company first, then investors by name.
    .sort(
      (a, b) =>
        a.party_kind.localeCompare(b.party_kind) ||
        a.party_name.localeCompare(b.party_name, "en-IN")
    );

  const names = new Map(parties.map((party) => [party.party_id, party.party_name]));
  const contributed = sum(parties, (party) => party.contributed);
  const spent = sum(parties, (party) => party.expenses);
  const cost = contributed + spent;

  return {
    car_id: car.id,
    name: carTitle(car),
    reg_no: car.reg_no,
    status: car.status,
    purchased_on: car.purchased_on,
    purchase_price: car.purchase_price,
    holding_charge: charge && {
      amount: charge.amount,
      counterparty: charge.counterparty,
      received_on: charge.received_on,
      received_by: charge.received_by,
    },
    parties: parties.map((party) => ({
      ...party,
      contributed: toRupees(party.contributed),
      expenses: toRupees(party.expenses),
      invested: toRupees(party.contributed + party.expenses),
      share: party.share === null ? null : toRupees(party.share),
    })),
    contributed_total: toRupees(contributed),
    // The car page lists newest first.
    expenses: [...page.expenses].reverse().map((expense) => ({
      id: expense.id,
      date: expense.date,
      category: expense.category,
      note: expense.note,
      paid_by_party_id: expense.paid_by_party_id,
      paid_by: names.get(expense.paid_by_party_id)!,
      amount: expense.amount,
    })),
    expenses_total: toRupees(spent),
    total_cost: toRupees(cost),
    sale: sale && {
      sale_price: sale.sale_price,
      sold_on: sale.sold_on,
      buyer: sale.buyer,
      result: toRupees(result),
    },
  };
}
