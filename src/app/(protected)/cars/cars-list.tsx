"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import type { Car, CarKind } from "@/lib/types";
import { carTitle } from "@/lib/car";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/app/data-table";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { StatusChip } from "@/components/app/status-chip";
import { AddCarForm, type AddCarData } from "./add-car-form";

const KIND_LABELS: Record<CarKind, string> = {
  company_owned: "Company",
  investor_funded: "Investor",
};

export function CarsList({ cars, addCar }: { cars: Car[]; addCar: AddCarData }) {
  const [open, setOpen] = useState(false);
  const [session, setSession] = useState(0);

  const addButton = (
    <Button
      className="h-11"
      onClick={() => {
        setSession(session + 1);
        setOpen(true);
      }}
    >
      <Plus />
      Add car
    </Button>
  );

  return (
    <div>
      <PageHeader title="Cars" actions={addButton} />
      <DataTable
        label="Cars"
        rows={cars}
        getRowKey={(car) => car.id}
        rowHref={(car) => `/cars/${car.id}`}
        emptyMessage="No cars yet. Add your first car to get started."
        columns={[
          { key: "car", header: "Car", cell: carTitle },
          { key: "reg", header: "Registration", mobile: "subtitle", cell: (car) => car.reg_no ?? "—" },
          { key: "kind", header: "Funded by", cell: (car) => KIND_LABELS[car.kind] },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (car) => <StatusChip status={car.status} />,
          },
          {
            key: "price",
            header: "Purchase price",
            align: "right",
            mobile: "value",
            cell: (car) => <Money amount={car.purchase_price} decimals={false} />,
          },
        ]}
      />
      <AddCarForm key={session} {...addCar} drawer={{ open, onOpenChange: setOpen }} />
    </div>
  );
}
