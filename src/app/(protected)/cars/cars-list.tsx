"use client";

import Link from "next/link";
import type { Car, CarKind } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { PageHeader, Money, StatusChip } from "@/components/app";

const KIND_LABELS: Record<CarKind, string> = {
  company_owned: "Company",
  investor_funded: "Investor",
};

export function CarsList({ initialData }: { initialData: Car[] }) {
  return (
    <div className="space-y-4">
      <PageHeader
        title="Cars"
        action={
          <Link href="/cars/new">
            <Button size="sm">
              <Plus size={16} className="mr-1" />
              Add car
            </Button>
          </Link>
        }
      />

      {initialData.length === 0 ? (
        <div className="rounded-lg border bg-card p-8 text-center">
          <p className="text-muted-foreground">No cars yet. Add your first car to get started.</p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {initialData.map((car) => (
            <Link
              key={car.id}
              href={`/cars/${car.id}`}
              className="flex flex-col gap-2 rounded-lg border bg-card p-4 hover:border-primary/30 transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-medium text-sm truncate">
                    {[car.year, car.make, car.model].filter(Boolean).join(" ") || "—"}
                  </p>
                  {car.reg_no && (
                    <p className="text-xs text-muted-foreground font-mono">{car.reg_no}</p>
                  )}
                </div>
                <StatusChip status={car.status} />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-xs text-muted-foreground">
                  {KIND_LABELS[car.kind]}
                </span>
                <Money amount={Number(car.purchase_price)} decimals={false} />
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
