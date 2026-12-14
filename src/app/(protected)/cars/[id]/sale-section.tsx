"use client";

import { useState } from "react";
import type { Car, CarSale, CarSaleShare, CapitalSummaryRow, LedgerEntry } from "@/lib/types";
import { formatDate } from "@/lib/format";
import { ledgerLabel } from "@/lib/ledger";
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
  capitalSummary,
  ledgerEntries,
  names,
}: {
  car: Car;
  sale: CarSale | null;
  saleShares: CarSaleShare[];
  capitalSummary: CapitalSummaryRow[];
  ledgerEntries: LedgerEntry[];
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
      listedPrice={car.listed_price}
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

      {ledgerEntries.length > 0 && (
        <Section title="Distribution">
          <div className="flex flex-col gap-2">
            {ledgerEntries.map((entry) => (
              <ListCard
                key={entry.id}
                title={names.get(entry.party_id) ?? "—"}
                subtitle={ledgerLabel(entry.type, entry.amount)}
                meta={formatDate(entry.date)}
                value={<Money amount={entry.amount} sign />}
              />
            ))}
          </div>
        </Section>
      )}
      {drawer}
    </Section>
  );
}
