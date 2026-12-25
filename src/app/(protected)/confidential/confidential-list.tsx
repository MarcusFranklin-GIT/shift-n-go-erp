"use client";

import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { DataTable } from "@/components/app/data-table";
import { Drawer } from "@/components/app/drawer";
import { FormActions } from "@/components/app/form-actions";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { SelectField } from "@/components/app/select-field";
import { StatCard } from "@/components/app/stat-card";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { Button } from "@/components/ui/button";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import type { CapitalAccount, ConfidentialProfit, Car } from "@/lib/types";
import { recordConfidentialProfit, removeConfidentialProfit } from "@/server/confidential/actions";

const ACCOUNTS: Record<CapitalAccount, string> = { cash: "Cash", bank: "Bank" };

type CarOption = Pick<Car, "id" | "make" | "model" | "year" | "reg_no">;

function carLabel(car: CarOption): string {
  const name = [car.year, car.make, car.model].filter(Boolean).join(" ");
  return [name, car.reg_no].filter(Boolean).join(" · ") || car.id.slice(0, 8);
}

export function ConfidentialList({
  profits,
  cars,
  total,
}: {
  profits: ConfidentialProfit[];
  cars: CarOption[];
  total: number;
}) {
  const [revealed, setRevealed] = useState(false);
  const form = useDialog();
  const removing = useDialog<ConfidentialProfit>();
  const { run } = useAction();
  const carMap = new Map(cars.map((c) => [c.id, c]));

  const amount = (value: number) =>
    revealed ? <Money amount={value} /> : <span aria-label="Amount hidden">₹ ••••</span>;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Confidential profit"
        description="Owner-only earnings"
        className="pb-0"
        actions={
          <>
            <Button variant="outline" className="h-11 px-4" onClick={() => setRevealed((value) => !value)}>
              {revealed ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              {revealed ? "Hide amounts" : "Show amounts"}
            </Button>
            <Button className="h-11 px-4" onClick={() => form.show()}>
              Add earning
            </Button>
          </>
        }
      />
      <StatCard icon={Lock} label="Total" value={amount(total)} />

      <DataTable
        label="Confidential earnings"
        rows={profits}
        getRowKey={(p) => p.id}
        emptyMessage="No confidential earnings yet."
        columns={[
          { key: "date", header: "Date", mobile: "title", cell: (p) => formatDate(p.date) },
          {
            key: "car",
            header: "Car",
            cell: (p) => {
              const car = p.car_id ? carMap.get(p.car_id) : undefined;
              return car ? carLabel(car) : "—";
            },
          },
          { key: "note", header: "Note", cell: (p) => p.note ?? "—" },
          { key: "account", header: "Account", cell: (p) => ACCOUNTS[p.account] },
          { key: "amount", header: "Amount", align: "right", mobile: "value", cell: (p) => amount(p.amount) },
        ]}
        rowActions={(p) => (
          <Button variant="destructive" className="h-11 lg:h-8" onClick={() => removing.show(p)}>
            Remove
          </Button>
        )}
      />

      <Drawer open={form.open} onOpenChange={form.onOpenChange} title="Add confidential earning">
        <ProfitForm cars={cars} onDone={form.close} />
      </Drawer>

      <ConfirmDialog
        open={removing.open}
        onOpenChange={removing.onOpenChange}
        tone="danger"
        title="Remove earning?"
        description={
          removing.item &&
          `The earning ${revealed ? `of ${formatINR(removing.item.amount)} ` : ""}dated ${formatDate(removing.item.date)} will be removed from the total and from ${removing.item.account}.`
        }
        confirmLabel="Remove earning"
        onConfirm={() =>
          run(() => removeConfidentialProfit({ id: removing.item!.id }))
        }
      />
    </div>
  );
}

function ProfitForm({ cars, onDone }: { cars: CarOption[]; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [carId, setCarId] = useState("none");
  const [note, setNote] = useState("");
  const [account, setAccount] = useState("cash");
  const [amountError, setAmountError] = useState<string>();
  const { run, pending, error } = useAction({ onSuccess: onDone });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const value = positiveRupees(amount);
    setAmountError(value ? undefined : AMOUNT_ERROR);
    if (!value) return;

    await run(() =>
      recordConfidentialProfit({
        amount: value,
        date,
        car_id: carId === "none" ? null : carId,
        note: note.trim() || null,
        account: account as CapitalAccount,
      }),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && <Alert tone="danger">{error}</Alert>}
      <MoneyField
        label="Amount"
        value={amount}
        error={amountError}
        onChange={(e) => setAmount(e.target.value)}
        required
      />
      <SelectField
        label="Account"
        options={Object.entries(ACCOUNTS).map(([value, label]) => ({ value, label }))}
        value={account}
        onValueChange={setAccount}
      />
      <DateField label="Date" value={date} onChange={(e) => setDate(e.target.value)} required />
      <SelectField
        label="Car (optional)"
        options={[{ value: "none", label: "No car" }, ...cars.map((c) => ({ value: c.id, label: carLabel(c) }))]}
        value={carId}
        onValueChange={setCarId}
      />
      <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      <FormActions submitLabel="Add earning" pending={pending} onCancel={onDone} />
    </form>
  );
}
