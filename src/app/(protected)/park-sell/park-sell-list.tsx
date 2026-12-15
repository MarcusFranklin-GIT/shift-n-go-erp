"use client";

import { useState } from "react";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable } from "@/components/app/data-table";
import { Drawer } from "@/components/app/drawer";
import { FormActions } from "@/components/app/form-actions";
import { MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { splitError, CashBankSplit, EMPTY_SPLIT, splitValues } from "@/components/cash-bank-split";
import { Button } from "@/components/ui/button";
import { AMOUNT_ERROR, positiveRupees, rupeeDiff } from "@/lib/paise";
import { formatINR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { Tone } from "@/lib/tones";
import type { PsCar, PsCarStatus } from "@/lib/types";

const STATUS_TONES: Record<PsCarStatus, Tone> = {
  Available: "success",
  Reserved: "warning",
  Sold: "neutral",
  Unavailable: "danger",
};

export function ParkSellList({ cars, totalIncome }: { cars: PsCar[]; totalIncome: number }) {
  const form = useDialog<PsCar>();
  const sale = useDialog<PsCar>();
  const cancelling = useDialog<PsCar>();
  const status = useAction();
  const cancel = useAction();

  function setStatus(car: PsCar, next: PsCarStatus) {
    return status.run(() =>
      createClient()
        .from("ps_cars")
        .update({ status: next, updated_at: new Date().toISOString() })
        .eq("id", car.id)
        .eq("status", car.status),
    );
  }

  const statusButton = (car: PsCar, next: PsCarStatus, label: string) => (
    <Button variant="outline" className="h-11 lg:h-8" disabled={status.pending} onClick={() => setStatus(car, next)}>
      {label}
    </Button>
  );

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Park & sell"
        description={`${cars.length} ${cars.length === 1 ? "car" : "cars"}`}
        className="pb-0"
        actions={
          <Button className="h-11 px-4" onClick={() => form.show()}>
            Add car
          </Button>
        }
      />
      <StatCard label="Income from sold cars" value={<Money amount={totalIncome} />} />
      {status.error && <Alert tone="danger">{status.error}</Alert>}

      <DataTable
        label="Park and sell cars"
        rows={cars}
        getRowKey={(c) => c.id}
        emptyMessage="No cars listed yet. Add a car you are selling for someone else."
        columns={[
          { key: "owner", header: "Owner", cell: (c) => c.owner_name },
          { key: "phone", header: "Phone", mobile: "subtitle", cell: (c) => c.owner_phone ?? "—" },
          { key: "ownerPrice", header: "Owner price", align: "right", cell: (c) => <Money amount={c.owner_price} /> },
          {
            key: "listed",
            header: "Listed price",
            align: "right",
            mobile: "value",
            cell: (c) => <Money amount={c.listed_price} />,
          },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (c) => <ToneBadge tone={STATUS_TONES[c.status]}>{c.status}</ToneBadge>,
          },
          {
            key: "final",
            header: "Final price",
            align: "right",
            cell: (c) => (c.final_price ? <Money amount={c.final_price} /> : "—"),
          },
          {
            key: "income",
            header: "Income",
            align: "right",
            cell: (c) =>
              c.status === "Sold" && c.final_price ? (
                <Money amount={rupeeDiff(c.final_price, c.owner_price)} sign />
              ) : (
                "—"
              ),
          },
        ]}
        rowActions={(car) => (
          <>
            {(car.status === "Available" || car.status === "Reserved") && (
              <Button className="h-11 lg:h-8" onClick={() => sale.show(car)}>
                Sell
              </Button>
            )}
            {car.status === "Available" && (
              <>
                {statusButton(car, "Reserved", "Reserve")}
                {statusButton(car, "Unavailable", "Mark unavailable")}
              </>
            )}
            {car.status === "Reserved" && statusButton(car, "Available", "Unreserve")}
            {car.status === "Unavailable" && statusButton(car, "Available", "Relist")}
            {car.status === "Sold" ? (
              <Button variant="destructive" className="h-11 lg:h-8" onClick={() => cancelling.show(car)}>
                Cancel sale
              </Button>
            ) : (
              <Button variant="outline" className="h-11 lg:h-8" onClick={() => form.show(car)}>
                Edit
              </Button>
            )}
          </>
        )}
      />

      <Drawer open={form.open} onOpenChange={form.onOpenChange} title={form.item ? "Edit car" : "Add car"}>
        <CarForm key={form.item?.id ?? "new"} item={form.item} onDone={form.close} />
      </Drawer>

      <Drawer
        open={sale.open}
        onOpenChange={sale.onOpenChange}
        title="Record sale"
        description={sale.item && `${sale.item.owner_name} · owner price ${formatINR(sale.item.owner_price)}`}
      >
        {sale.item && <SaleForm key={sale.item.id} car={sale.item} onDone={sale.close} />}
      </Drawer>

      <ConfirmDialog
        open={cancelling.open}
        onOpenChange={cancelling.onOpenChange}
        tone="danger"
        title="Cancel sale?"
        description={
          cancelling.item?.final_price &&
          `${cancelling.item.owner_name}'s car, sold for ${formatINR(cancelling.item.final_price)}, goes back to Available. Income of ${formatINR(rupeeDiff(cancelling.item.final_price, cancelling.item.owner_price))} is removed.`
        }
        confirmLabel="Cancel sale"
        cancelLabel="Keep sale"
        onConfirm={() => cancel.run(() => createClient().rpc("cancel_ps_sale", { p_car_id: cancelling.item!.id }))}
      />
    </div>
  );
}

function CarForm({ item, onDone }: { item: PsCar | null; onDone: () => void }) {
  const [ownerName, setOwnerName] = useState(item?.owner_name ?? "");
  const [ownerPhone, setOwnerPhone] = useState(item?.owner_phone ?? "");
  const [ownerPrice, setOwnerPrice] = useState(item ? String(item.owner_price) : "");
  const [listedPrice, setListedPrice] = useState(item ? String(item.listed_price) : "");
  const [errors, setErrors] = useState<{ name?: string; owner?: string; listed?: string }>({});
  const { run, pending, error } = useAction({ onSuccess: onDone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = ownerName.trim();
    const owner = positiveRupees(ownerPrice);
    const listed = positiveRupees(listedPrice);
    setErrors({
      name: name ? undefined : "Enter the owner's name.",
      owner: owner ? undefined : AMOUNT_ERROR,
      listed: listed ? undefined : AMOUNT_ERROR,
    });
    if (!name || !owner || !listed) return;

    const row = {
      owner_name: name,
      owner_phone: ownerPhone.trim() || null,
      owner_price: owner,
      listed_price: listed,
    };
    const table = createClient().from("ps_cars");
    await run(() =>
      item
        ? table.update({ ...row, updated_at: new Date().toISOString() }).eq("id", item.id)
        : table.insert(row),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <TextField
        label="Owner name"
        value={ownerName}
        error={errors.name}
        onChange={(e) => setOwnerName(e.target.value)}
        required
      />
      <TextField label="Owner phone" type="tel" value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} />
      <MoneyField
        label="Owner price"
        value={ownerPrice}
        error={errors.owner}
        onChange={(e) => setOwnerPrice(e.target.value)}
        required
      />
      <MoneyField
        label="Listed price"
        value={listedPrice}
        error={errors.listed}
        onChange={(e) => setListedPrice(e.target.value)}
        required
      />
      <FormActions submitLabel={item ? "Save changes" : "Add car"} pending={pending} onCancel={onDone} />
    </form>
  );
}

function SaleForm({ car, onDone }: { car: PsCar; onDone: () => void }) {
  const [finalPrice, setFinalPrice] = useState(String(car.listed_price));
  const [priceError, setPriceError] = useState<string>();
  const confirm = useDialog<string>();
  const [split, setSplit] = useState(EMPTY_SPLIT);
  const { run } = useAction({ onSuccess: onDone });

  const price = positiveRupees(finalPrice);
  const income = price ? rupeeDiff(price, car.owner_price) : null;

  // The split is of the income; with no income there is nothing to split.
  const { cash, bank } = splitValues(income ? split : EMPTY_SPLIT);
  const splitText = cash === null ? "All cash." : `Cash ${formatINR(cash)}, bank ${formatINR(bank ?? 0)}.`;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPriceError(price ? undefined : AMOUNT_ERROR);
    if (!price || (income && splitError(split, String(Math.abs(income))))) return;
    confirm.show(price);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <MoneyField
        label="Final sale price"
        value={finalPrice}
        error={priceError}
        hint="The sale is dated today."
        onChange={(e) => setFinalPrice(e.target.value)}
        required
      />
      {income !== null && (
        <Alert tone={income < 0 ? "warning" : "info"}>
          Income: <Money amount={income} />
          {income < 0 && ". The final price is below the owner's price."}
        </Alert>
      )}
      {!!income && <CashBankSplit total={String(Math.abs(income))} value={split} onChange={setSplit} />}
      <FormActions submitLabel="Review sale" onCancel={onDone} />

      <ConfirmDialog
        open={confirm.open}
        onOpenChange={confirm.onOpenChange}
        title="Record sale?"
        description={
          confirm.item &&
          `${car.owner_name}'s car sold for ${formatINR(confirm.item)} today. Owner price ${formatINR(car.owner_price)}, income ${formatINR(rupeeDiff(confirm.item, car.owner_price))}.${income ? ` ${splitText}` : ""}`
        }
        confirmLabel="Record sale"
        onConfirm={() =>
          run(() =>
            createClient().rpc("record_ps_sale", {
              p_car_id: car.id,
              p_final_price: confirm.item,
              p_cash: cash,
              p_bank: bank,
            }),
          )
        }
      />
    </form>
  );
}
