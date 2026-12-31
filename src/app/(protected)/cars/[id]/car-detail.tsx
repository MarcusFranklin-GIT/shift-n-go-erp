"use client";

import Link from "next/link";
import type {
  Car,
  CarContribution,
  CarExpense,
  CarSale,
  CarSaleShare,
  CapitalSummaryRow,
  InvestorFreeBalance,
  Party,
} from "@/lib/types";
import { formatDate, formatINR } from "@/lib/format";
import { carTitle } from "@/lib/car";
import { buttonVariants } from "@/components/ui/button";
import { ListCard } from "@/components/app/list-card";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { Section } from "@/components/app/section";
import { StatCard } from "@/components/app/stat-card";
import { StatusChip } from "@/components/app/status-chip";
import { ContributionsSection } from "./contributions-section";
import { ExpensesSection } from "./expenses-section";
import { SaleSection } from "./sale-section";

export function CarDetail({
  car,
  contributions,
  expenses,
  capitalSummary,
  totalCost,
  company,
  investors,
  expensePayers,
  sale,
  saleShares,
  holdingSection,
}: {
  car: Car;
  contributions: CarContribution[];
  expenses: CarExpense[];
  capitalSummary: CapitalSummaryRow[];
  totalCost: number;
  company: Party;
  investors: InvestorFreeBalance[];
  expensePayers: InvestorFreeBalance[];
  sale: CarSale | null;
  saleShares: CarSaleShare[];
  /** Passed in by the page, so this component does not import its server actions. */
  holdingSection?: React.ReactNode;
}) {
  const isSold = car.status === "Sold";
  const names = new Map<string, string>([[company.id, company.name]]);
  for (const inv of investors) names.set(inv.party_id, inv.party_name);
  for (const row of capitalSummary) names.set(row.party_id, row.party_name);

  const parties = { company, investors, names };

  const expenseParties = { company, investors: expensePayers, names };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={carTitle(car)}
        description={car.reg_no && <span className="font-mono">{car.reg_no}</span>}
        backHref="/cars"
        backLabel="Cars"
        actions={
          <>
            <StatusChip status={car.status} />
            <Link
              href={`/cars/${car.id}/statement`}
              className={buttonVariants({ variant: "outline", className: "h-11" })}
            >
              Create statement
            </Link>
          </>
        }
        className="pb-0"
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Purchase price" value={<Money amount={car.purchase_price} />} />
        <StatCard
          label="Expected price"
          value={car.expected_price ? <Money amount={car.expected_price} /> : "—"}
        />
        <StatCard label="Total cost" value={<Money amount={totalCost} />} />
        <StatCard label="Purchased on" value={formatDate(car.purchased_on)} />
      </div>

      {holdingSection}

      {capitalSummary.length > 0 && (
        <Section title="Capital in this car">
          <div className="flex flex-col gap-2">
            {capitalSummary.map((row) => (
              <ListCard
                key={row.party_id}
                title={row.party_name}
                meta={[
                  Number(row.contributions) > 0 && `Funding ${formatINR(row.contributions)}`,
                  Number(row.expenses) > 0 && `Expenses ${formatINR(row.expenses)}`,
                ]
                  .filter(Boolean)
                  .join(" + ")}
                value={<Money amount={row.total_capital} />}
              />
            ))}
          </div>
        </Section>
      )}

      <ContributionsSection carId={car.id} contributions={contributions} isSold={isSold} {...parties} />
      <ExpensesSection carId={car.id} expenses={expenses} isSold={isSold} {...expenseParties} />
      <SaleSection
        car={car}
        sale={sale}
        saleShares={saleShares}
        totalCost={totalCost}
        capitalSummary={capitalSummary}
        names={names}
      />
    </div>
  );
}
