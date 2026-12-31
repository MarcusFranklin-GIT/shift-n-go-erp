"use client";

import { useState } from "react";
import { ParkingCircle } from "lucide-react";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable } from "@/components/app/data-table";
import { Drawer } from "@/components/app/drawer";
import { FormActions } from "@/components/app/form-actions";
import { MoneyField, RegNoField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { splitError, CashBankSplit, EMPTY_SPLIT, splitValues } from "@/components/cash-bank-split";
import { Button } from "@/components/ui/button";
import { carTitle, yearError } from "@/lib/car";
import { AMOUNT_ERROR, positiveRupees, rupeeDiff, toPaise } from "@/lib/paise";
import { formatINR, toRupeeString } from "@/lib/format";
import { cleanRegNo, regNoError } from "@/lib/reg-no";
import { balanceSale, type SaleBalance, type SaleSide } from "@/lib/ps-sale";
import { cancelPsSale, recordPsSale, savePsCar, setPsCarStatus } from "@/server/park-sell/actions";
import type { Tone } from "@/lib/tones";
import type { PsCar, PsCarStatus } from "@/lib/types";

type ListingStatus = Exclude<PsCarStatus, "Sold">;

const STATUS_TONES: Record<PsCarStatus, Tone> = {
  Available: "success",
  Reserved: "warning",
  Sold: "neutral",
  Unavailable: "danger",
};

const price = (amount: number | null) => (amount === null ? "—" : <Money amount={amount} />);

/** How a listing is named in the sale and cancel texts. Old listings have no car details. */
const carName = (car: PsCar) =>
  car.make
    ? `${carTitle(car)}${car.reg_no ? ` (${car.reg_no})` : ""} from ${car.owner_name}`
    : `${car.owner_name}'s car`;

/** Only a Sold car has an owner payment, and so a share. */
const ourShare = (car: PsCar) =>
  car.status === "Sold" && car.final_price !== null && car.owner_paid !== null
    ? rupeeDiff(car.final_price, car.owner_paid)
    : null;

export function ParkSellList({ cars, totalIncome }: { cars: PsCar[]; totalIncome: number }) {
  const form = useDialog<PsCar>();
  const sale = useDialog<PsCar>();
  const cancelling = useDialog<PsCar>();
  const status = useAction();
  const cancel = useAction();

  function setStatus(car: PsCar, next: ListingStatus) {
    // A Sold car has none of these buttons.
    const from = car.status as ListingStatus;
    return status.run(() => setPsCarStatus({ id: car.id, from, status: next }));
  }

  const statusButton = (car: PsCar, next: ListingStatus, label: string) => (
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
      <StatCard icon={ParkingCircle} label="Income from sold cars" value={<Money amount={totalIncome} />} />
      {status.error && <Alert tone="danger">{status.error}</Alert>}

      <DataTable
        label="Park and sell cars"
        rows={cars}
        getRowKey={(c) => c.id}
        emptyMessage="No cars listed yet. Add a car available with another dealer or owner."
        columns={[
          {
            key: "car",
            header: "Car",
            cell: (c) =>
              c.make ? (
                <>
                  {/* A long name wraps, so the row buttons stay inside the table. */}
                  <span className="block whitespace-normal lg:max-w-48">{carTitle(c)}</span>
                  {c.reg_no && <span className="block text-sm font-normal text-muted-foreground">{c.reg_no}</span>}
                </>
              ) : (
                <span className="font-normal text-muted-foreground">No car details</span>
              ),
          },
          { key: "owner", header: "Owner", mobile: "subtitle", cell: (c) => c.owner_name },
          { key: "phone", header: "Phone", mobile: "subtitle", cell: (c) => c.owner_phone ?? "—" },
          {
            key: "status",
            header: "Status",
            mobile: "badge",
            cell: (c) => <ToneBadge tone={STATUS_TONES[c.status]}>{c.status}</ToneBadge>,
          },
          {
            key: "final",
            header: "Sold price",
            align: "right",
            mobile: "value",
            // The phone card shows this without a label, so an unsold car shows nothing there.
            cell: (c) =>
              c.status === "Sold" && c.final_price !== null ? (
                <Money amount={c.final_price} />
              ) : (
                <span className="hidden lg:inline">—</span>
              ),
          },
          {
            key: "paid",
            header: "Paid to owner",
            align: "right",
            cell: (c) => price(c.status === "Sold" ? c.owner_paid : null),
          },
          {
            key: "share",
            header: "Our share",
            align: "right",
            cell: (c) => price(ourShare(c)),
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
        description={sale.item && carName(sale.item)}
      >
        {sale.item && <SaleForm key={sale.item.id} car={sale.item} onDone={sale.close} />}
      </Drawer>

      <ConfirmDialog
        open={cancelling.open}
        onOpenChange={cancelling.onOpenChange}
        tone="danger"
        title="Cancel sale?"
        description={
          cancelling.item?.final_price != null &&
          cancelling.item.owner_paid !== null &&
          `${carName(cancelling.item)}, sold for ${formatINR(cancelling.item.final_price)} with ${formatINR(cancelling.item.owner_paid)} to the owner, goes back to Available. Our share of ${formatINR(rupeeDiff(cancelling.item.final_price, cancelling.item.owner_paid))} is removed.`
        }
        confirmLabel="Cancel sale"
        cancelLabel="Keep sale"
        onConfirm={() => cancel.run(() => cancelPsSale({ id: cancelling.item!.id }))}
      />
    </div>
  );
}

function CarForm({ item, onDone }: { item: PsCar | null; onDone: () => void }) {
  const [ownerName, setOwnerName] = useState(item?.owner_name ?? "");
  const [ownerPhone, setOwnerPhone] = useState(item?.owner_phone ?? "");
  const [make, setMake] = useState(item?.make ?? "");
  const [model, setModel] = useState(item?.model ?? "");
  const [year, setYear] = useState(item?.year?.toString() ?? "");
  const [regNo, setRegNo] = useState(item?.reg_no ?? "");
  const [submitted, setSubmitted] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: onDone });

  const name = ownerName.trim();
  const details = { make: make.trim(), model: model.trim(), year: year.trim(), reg_no: cleanRegNo(regNo) };
  // A listing saved before car details existed may stay without them, until one is typed.
  const oldListing = item !== null && !item.make;
  const required = !oldListing || Object.values(details).some(Boolean);
  const missing = (value: string, message: string) => (required && !value ? message : undefined);
  const errors = {
    make: missing(details.make, "Enter the make."),
    model: missing(details.model, "Enter the model."),
    year: missing(details.year, "Enter the year.") ?? yearError(details.year),
    regNo: regNoError(details.reg_no),
    name: name ? undefined : "Enter the owner's name.",
  };
  const show = (message: string | undefined) => (submitted ? message : undefined);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (Object.values(errors).some(Boolean)) return;

    const row = {
      owner_name: name,
      owner_phone: ownerPhone.trim() || null,
      make: details.make || null,
      model: details.model || null,
      year: details.year ? Number(details.year) : null,
      reg_no: details.reg_no || null,
    };
    await run(() => savePsCar({ id: item?.id, ...row }));
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      {oldListing && <p className="text-sm text-muted-foreground">Add the car details if you know them.</p>}
      <div className="grid grid-cols-2 gap-4">
        <TextField label="Make" value={make} error={show(errors.make)} onChange={(e) => setMake(e.target.value)} />
        <TextField label="Model" value={model} error={show(errors.model)} onChange={(e) => setModel(e.target.value)} />
        <TextField
          label="Year"
          inputMode="numeric"
          value={year}
          error={show(errors.year)}
          onChange={(e) => setYear(e.target.value)}
        />
        <RegNoField
          label="Registration no."
          hint="Optional"
          value={regNo}
          error={show(errors.regNo)}
          onValueChange={setRegNo}
        />
      </div>
      <TextField
        label="Owner name"
        value={ownerName}
        error={show(errors.name)}
        onChange={(e) => setOwnerName(e.target.value)}
        required
      />
      <TextField label="Owner phone" type="tel" value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} />
      <FormActions submitLabel={item ? "Save changes" : "Add car"} pending={pending} onCancel={onDone} />
    </form>
  );
}

function SaleForm({ car, onDone }: { car: PsCar; onDone: () => void }) {
  const [soldPrice, setSoldPrice] = useState("");
  // Only the side typed last is state; balanceSale works out the other one.
  const [held, setHeld] = useState<SaleSide | null>(null);
  const [typed, setTyped] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const confirm = useDialog<NonNullable<SaleBalance["values"]>>();
  const [split, setSplit] = useState(EMPTY_SPLIT);
  const { run } = useAction({ onSuccess: onDone });

  const balance = balanceSale(soldPrice, held, typed);
  const share = balance.values?.our_share;
  // The split is of our share; with no share there is nothing to split.
  const hasShare = !!share && toPaise(share) > 0;
  const { cash, bank } = splitValues(hasShare ? split : EMPTY_SPLIT);
  const splitText = cash === null ? "All cash." : `Cash ${formatINR(cash)}, bank ${formatINR(bank ?? 0)}.`;

  // A helper error is about the typed side, unless that text is fine and the sold price is not.
  const soldBad = !positiveRupees(soldPrice);
  const typedSideError =
    balance.error && !(balance.error === AMOUNT_ERROR && toRupeeString(typed) !== null)
      ? balance.error
      : undefined;
  const soldError = soldBad && (reviewed || (balance.error && !typedSideError)) ? AMOUNT_ERROR : undefined;
  const nothingTyped = reviewed && typed.trim() === "" ? "Enter the owner's money or our share." : undefined;

  function typeSide(side: SaleSide, text: string) {
    setHeld(side);
    setTyped(text);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setReviewed(true);
    if (!balance.values || (hasShare && splitError(split, balance.values.our_share))) return;
    confirm.show(balance.values);
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4">
      <MoneyField
        label="Sold price"
        value={soldPrice}
        error={soldError}
        hint="The sale is dated today."
        onChange={(e) => setSoldPrice(e.target.value)}
        required
      />
      <MoneyField
        label="Owner's money"
        value={balance.owner}
        error={held === "share" ? undefined : (typedSideError ?? nothingTyped)}
        onChange={(e) => typeSide("owner", e.target.value)}
      />
      <MoneyField
        label="Our share"
        value={balance.share}
        error={held === "share" ? (typedSideError ?? nothingTyped) : undefined}
        onChange={(e) => typeSide("share", e.target.value)}
      />
      {hasShare && <CashBankSplit total={share} value={split} onChange={setSplit} />}
      <FormActions submitLabel="Review sale" onCancel={onDone} />

      <ConfirmDialog
        open={confirm.open}
        onOpenChange={confirm.onOpenChange}
        title="Record sale?"
        description={
          confirm.item &&
          `${carName(car)} sold for ${formatINR(confirm.item.final_price)} today. Owner's money ${formatINR(confirm.item.owner_paid)}, our share ${formatINR(confirm.item.our_share)}.${hasShare ? ` ${splitText}` : ""}`
        }
        confirmLabel="Record sale"
        onConfirm={() => run(() => recordPsSale({ id: car.id, ...confirm.item!, cash, bank }))}
      />
    </form>
  );
}
