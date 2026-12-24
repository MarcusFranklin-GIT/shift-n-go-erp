"use client";

import { useState } from "react";
import type { Car, CarSale, CarSaleShare, CapitalSummaryRow } from "@/lib/types";
import { formatDate, formatINR } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/app/empty-state";
import { ListCard } from "@/components/app/list-card";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/section";
import { StatCard } from "@/components/app/stat-card";
import { SaleDrawer } from "./sale-drawer";

export function SaleSection({
  car,
  sale,
  saleShares,
  totalCost,
  capitalSummary,
  names,
}: {
  car: Car;
  sale: CarSale | null;
  saleShares: CarSaleShare[];
  totalCost: number;
  capitalSummary: CapitalSummaryRow[];
  names: Map<string, string>;
}) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);

  if (!sale && car.status === "Sold") return null;

  function openForm() {
    setSession(session + 1);
    setOpen(true);
  }

  const drawer = (
    <SaleDrawer
      key={session}
      open={open}
      onOpenChange={setOpen}
      carId={car.id}
      expectedPrice={car.expected_price}
      capitalSummary={capitalSummary}
      sale={sale}
      saleShares={saleShares}
    />
  );

  if (!sale) {
    return (
      <Section title="Sale">
        <EmptyState
          message="This car has not been sold yet."
          action={
            <Button className="h-11" onClick={openForm}>
              Record sale
            </Button>
          }
        />
        {drawer}
      </Section>
    );
  }

  // Current shares only: an edit's reversal rows stay in the ledger, not here.
  const distribution = saleShares.filter((share) => Number(share.amount) !== 0);
  // Signed: a negative part means the investor paid.
  const returns = sale.investor_returns.filter((r) => r.cash !== 0 || r.bank !== 0);
  // Compare only, no arithmetic: shares are stored unsigned.
  const isLoss = Number(sale.sale_price) < totalCost;

  return (
    <Section
      title="Sale"
      action={
        <Button variant="outline" className="h-11" onClick={openForm}>
          Edit sale
        </Button>
      }
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sale price" value={<Money amount={sale.sale_price} />} />
        <StatCard label="Sold on" value={formatDate(sale.sold_on)} />
        <StatCard label="Buyer" value={sale.buyer ?? "—"} />
        <StatCard label="Version" value={sale.version} />
      </div>

      {distribution.length > 0 && (
        <Section title="Distribution">
          <div className="flex flex-col gap-2">
            {distribution.map((share) => (
              <ListCard
                key={share.id}
                title={names.get(share.party_id) ?? "—"}
                subtitle={isLoss ? "Loss share" : "Profit share"}
                value={<Money amount={isLoss ? -Number(share.amount) : Number(share.amount)} sign />}
              />
            ))}
          </div>
        </Section>
      )}
      {returns.length > 0 && (
        <Section title="Investor returns">
          <div className="flex flex-col gap-2">
            {returns.map((r) => (
              <ListCard
                key={r.party_id}
                title={names.get(r.party_id) ?? "—"}
                subtitle={r.cash < 0 || r.bank < 0 ? "Pays" : "Gets back"}
                meta={`Cash ${formatINR(Math.abs(r.cash))} · Bank ${formatINR(Math.abs(r.bank))}`}
              />
            ))}
          </div>
        </Section>
      )}
      {drawer}
    </Section>
  );
}
