"use client";

import { useState } from "react";
import Link from "next/link";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { EmptyState } from "@/components/app/empty-state";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/section";
import { StatCard } from "@/components/app/stat-card";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { Button } from "@/components/ui/button";
import { formatDate, formatINR } from "@/lib/format";
import type { HoldingCharge } from "@/lib/types";
import { removeHoldingCharge } from "@/server/holding-charges/actions";
import { HoldingChargeDrawer } from "./holding-charge-drawer";

/** The refundable charge inside the purchase price; editable only while pending. */
export function HoldingChargeSection({
  carId,
  price,
  isSold,
  charge,
}: {
  carId: string;
  price: number;
  isSold: boolean;
  charge: HoldingCharge | null;
}) {
  const form = useDialog<HoldingCharge>();
  const removing = useDialog();
  // A new key per opening, so the form starts from the saved charge.
  const [opening, setOpening] = useState(0);
  const { run } = useAction();

  function openForm() {
    setOpening(opening + 1);
    form.show(charge);
  }

  const addButton = (
    <Button variant="outline" className="h-11" onClick={openForm}>
      Add holding charge
    </Button>
  );

  return (
    <Section title="Holding charge">
      {!charge ? (
        <EmptyState message="No holding charge on this car." action={addButton} />
      ) : (
        <div className="flex flex-col gap-2">
          <StatCard
            label="Holding charge"
            value={<Money amount={charge.amount} />}
            sub={`Included in cost. ${
              charge.received_on
                ? `Received ${formatDate(charge.received_on)} by ${charge.received_by}`
                : isSold
                  ? "Ready to receive"
                  : "Waiting for sale"
            }`}
          />
          {charge.received_on ? (
            <p className="text-sm text-muted-foreground">
              To change it,{" "}
              <Link href="/receivables-payables" className="underline underline-offset-4">
                reopen it on Receivables and payables
              </Link>
              .
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" className="h-11" onClick={openForm}>
                Edit holding charge
              </Button>
              <Button variant="destructive" className="h-11" onClick={() => removing.show()}>
                Remove holding charge
              </Button>
            </div>
          )}
        </div>
      )}

      <HoldingChargeDrawer
        key={opening}
        carId={carId}
        price={price}
        charge={form.item}
        open={form.open}
        onOpenChange={form.onOpenChange}
      />
      <ConfirmDialog
        open={removing.open}
        onOpenChange={removing.onOpenChange}
        tone="danger"
        title="Remove holding charge?"
        description={
          charge &&
          `${formatINR(charge.amount)} to receive from ${charge.counterparty} is removed from Receivables and payables. The car's cost does not change.`
        }
        confirmLabel={charge ? `Remove ${formatINR(charge.amount)}` : "Remove"}
        onConfirm={() => run(() => removeHoldingCharge({ car_id: carId }))}
      />
    </Section>
  );
}
