"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import type { InvestorFreeBalance } from "@/lib/types";
import { formatINR } from "@/lib/format";
import { amountError, formatPaise, fromPaise, rupeesToText, toPaise, typedPaise } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { regNoError } from "@/lib/reg-no";
import { createCar } from "@/server/cars/actions";
import { Button } from "@/components/ui/button";
import {
  CashBankSplit,
  EMPTY_SPLIT,
  fullSplit,
  splitError,
  splitValues,
  type Split,
} from "@/components/cash-bank-split";
import { Alert } from "@/components/app/alert";
import { FormActions } from "@/components/app/form-actions";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, RegNoField, TextField } from "@/components/app/form-field";
import { Section } from "@/components/app/section";
import { SelectField } from "@/components/app/select-field";
import { SurfaceCard } from "@/components/app/surface-card";
import { useAction } from "@/components/app/use-action";

export interface AddCarData {
  company: { id: string; name: string };
  investors: InvestorFreeBalance[];
}

interface InvestorRow {
  key: number;
  partyId: string;
  amount: string;
  split: Split;
}

/** The one add-car form: a drawer on the cars list, a plain page at /cars/new. */
export function AddCarForm({
  company,
  investors,
  drawer,
}: AddCarData & { drawer?: { open: boolean; onOpenChange: (open: boolean) => void } }) {
  const router = useRouter();
  const [regNo, setRegNo] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [expectedPrice, setExpectedPrice] = useState("");
  const [purchasedOn, setPurchasedOn] = useState(() => todayIST());
  const [holding, setHolding] = useState("no");
  const [holdingAmount, setHoldingAmount] = useState("");
  const [holdingFrom, setHoldingFrom] = useState("");
  const [rows, setRows] = useState<InvestorRow[]>([]);
  // null = follow the remainder.
  const [companyTyped, setCompanyTyped] = useState<string | null>(null);
  const [companySplit, setCompanySplit] = useState(EMPTY_SPLIT);
  const [submitted, setSubmitted] = useState(false);
  // Stays true while navigating to the new car, so it cannot be created twice.
  const [created, setCreated] = useState(false);
  const { run, pending, error } = useAction({ refresh: false });

  const price = typedPaise(purchasePrice);
  const invested = rows.reduce((sum, row) => sum + typedPaise(row.amount), 0);
  const companyAmount =
    companyTyped ?? (price - invested > 0 ? fromPaise(price - invested) : "");
  const funded = invested + typedPaise(companyAmount);
  const remaining = price - funded;

  const used = new Set(rows.map((row) => row.partyId));
  const unused = investors.filter((inv) => !used.has(inv.party_id));

  // The holding charge is part of the purchase price, so funding is not changed by it.
  const hasHolding = holding === "yes";

  const errors = {
    holding: hasHolding
      ? (amountError(holdingAmount) ??
        (price > 0 && typedPaise(holdingAmount) >= price
          ? "Must be less than the purchase price"
          : undefined))
      : undefined,
    regNo: regNoError(regNo),
    price: amountError(purchasePrice),
    expected: amountError(expectedPrice, false),
    company: companyTyped?.trim() ? amountError(companyTyped, false) : undefined,
    year: year && !/^(19|20)\d{2}$/.test(year) ? "Enter a 4-digit year" : undefined,
    date: purchasedOn ? undefined : "Choose a date",
  };
  const investorOf = (partyId: string) => investors.find((inv) => inv.party_id === partyId);
  const rowsValid = rows.every((row) => !amountError(row.amount, false));
  const companyPays = typedPaise(companyAmount) > 0;
  // The first split that cannot be saved, with who it is for.
  const splitMessage = [
    { name: company.name, amount: companyAmount, error: splitError(companySplit, companyAmount) },
    ...rows.map((row, index) => ({
      name: `Investor ${index + 1}`,
      amount: row.amount,
      error: splitError(row.split, row.amount, investorOf(row.partyId)),
    })),
  ]
    .filter((row) => typedPaise(row.amount) > 0 && row.error)
    .map((row) => `${row.name}: ${row.error}`)[0];
  const valid = !splitMessage && rowsValid && Object.values(errors).every((e) => !e) && remaining === 0;
  const show = (message: string | undefined) => (submitted ? message : undefined);
  // A split is often scrolled out of view, so its error is also shown by the button.
  const formError = show(splitMessage) ?? error;

  function updateRow(key: number, patch: Partial<InvestorRow>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  async function submit() {
    setSubmitted(true);
    if (!valid || created) return;
    const funding = [{ partyId: company.id, amount: companyAmount, split: companySplit }, ...rows]
      .filter((row) => typedPaise(row.amount) > 0)
      .map((row) => {
        const { cash, bank } = splitValues(row.split);
        return {
          party_id: row.partyId,
          amount: row.amount,
          ...(cash !== null && { cash, bank }),
        };
      });

    let carId = "";
    const message = await run(async () => {
      const result = await createCar({
        car: {
          reg_no: regNo || null,
          make: make.trim() || null,
          model: model.trim() || null,
          year: year ? Number(year) : null,
          purchase_price: purchasePrice,
          expected_price: expectedPrice.trim() || null,
          purchased_on: purchasedOn,
        },
        funding,
        ...(hasHolding && { holding_charge: { amount: holdingAmount, from: holdingFrom } }),
      });
      carId = result.data ?? "";
      return result;
    });
    if (message === null) {
      setCreated(true);
      router.push(`/cars/${carId}`);
    }
  }

  const fields = (
    <>
      <Section title="Car details">
        <div className="grid grid-cols-2 gap-4">
          <RegNoField
            label="Registration no."
            value={regNo}
            error={show(errors.regNo)}
            onValueChange={setRegNo}
          />
          <TextField
            label="Year"
            inputMode="numeric"
            value={year}
            error={show(errors.year)}
            onChange={(e) => setYear(e.target.value)}
          />
          <TextField label="Make" value={make} onChange={(e) => setMake(e.target.value)} />
          <TextField label="Model" value={model} onChange={(e) => setModel(e.target.value)} />
          <MoneyField
            label="Purchase price"
            value={purchasePrice}
            error={show(errors.price)}
            onChange={(e) => setPurchasePrice(e.target.value)}
          />
          <MoneyField
            label="Expected price"
            value={expectedPrice}
            error={show(errors.expected)}
            onChange={(e) => setExpectedPrice(e.target.value)}
          />
        </div>
        <DateField
          label="Purchased on"
          value={purchasedOn}
          error={show(errors.date)}
          onChange={(e) => setPurchasedOn(e.target.value)}
        />
        <SelectField
          label="Does the price include a refundable holding charge?"
          value={holding}
          onValueChange={setHolding}
          options={[
            { value: "no", label: "No" },
            { value: "yes", label: "Yes" },
          ]}
        />
        {hasHolding && (
          <>
            <MoneyField
              label="Holding charge amount"
              hint="Already inside the purchase price. Funding still totals the full price."
              value={holdingAmount}
              error={show(errors.holding)}
              onChange={(e) => setHoldingAmount(e.target.value)}
            />
            <TextField
              label="To receive from (optional)"
              value={holdingFrom}
              onChange={(e) => setHoldingFrom(e.target.value)}
            />
          </>
        )}
      </Section>

      <Section title="Funding">
        <MoneyField
          label={`${company.name} (company) amount`}
          hint={companyTyped === null ? "Filled with what investors do not cover" : undefined}
          error={show(errors.company)}
          value={companyAmount}
          onChange={(e) => setCompanyTyped(e.target.value)}
        />
        {companyTyped !== null && (
          <Button type="button" variant="outline" className="h-11" onClick={() => setCompanyTyped(null)}>
            Fill the remainder
          </Button>
        )}
        {companyPays && (
          <CashBankSplit
            legend="Company cash and bank split"
            total={companyAmount}
            value={companySplit}
            onChange={setCompanySplit}
          />
        )}

        {rows.map((row, index) => (
          <SurfaceCard key={row.key} className="flex flex-col gap-3">
            <SelectField
              label={`Investor ${index + 1}`}
              value={row.partyId}
              onValueChange={(partyId) => updateRow(row.key, { partyId, split: EMPTY_SPLIT })}
              options={investors
                .filter((inv) => inv.party_id === row.partyId || !used.has(inv.party_id))
                .map((inv) => ({
                  value: inv.party_id,
                  label: `${inv.party_name} (${formatINR(inv.free_balance, false)} free)`,
                }))}
            />
            <MoneyField
              label={`Investor ${index + 1} amount`}
              value={row.amount}
              error={show(amountError(row.amount, false))}
              onChange={(e) => updateRow(row.key, { amount: e.target.value })}
            />
            {(() => {
              const inv = investorOf(row.partyId);
              const noBalance = !inv || inv.free_balance <= 0;
              const full = inv ? rupeesToText(inv.free_balance) : "";
              const alreadyFull =
                !noBalance &&
                typedPaise(row.amount) === toPaise(full) &&
                !splitError(row.split, row.amount, inv);
              return (
                <>
                  {typedPaise(row.amount) > 0 && (
                    <CashBankSplit
                      legend={`Investor ${index + 1} cash and bank split`}
                      total={row.amount}
                      available={inv}
                      value={row.split}
                      onChange={(split) => updateRow(row.key, { split })}
                    />
                  )}
                  {!alreadyFull && (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11"
                      disabled={noBalance}
                      onClick={() =>
                        inv &&
                        updateRow(row.key, {
                          amount: full,
                          split: fullSplit({ ...inv, free: inv.free_balance }),
                        })
                      }
                    >
                      Use full balance
                    </Button>
                  )}
                </>
              );
            })()}
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={() => setRows(rows.filter((r) => r.key !== row.key))}
            >
              <Trash2 />
              Remove investor {index + 1}
            </Button>
          </SurfaceCard>
        ))}

        {unused.length > 0 && (
          <Button
            type="button"
            variant="outline"
            className="h-11"
            onClick={() =>
              setRows([
                ...rows,
                {
                  key: rows.reduce((max, r) => Math.max(max, r.key), 0) + 1,
                  partyId: unused[0].party_id,
                  amount: "",
                  split: EMPTY_SPLIT,
                },
              ])
            }
          >
            <Plus />
            Add investor
          </Button>
        )}

        {price > 0 && (
          <Alert tone={remaining === 0 ? "success" : submitted ? "danger" : "warning"}>
            {remaining === 0
              ? `Funding matches the purchase price (${formatPaise(funded)})`
              : remaining > 0
                ? `${formatPaise(remaining)} still to fund`
                : `${formatPaise(-remaining)} over the purchase price`}
          </Alert>
        )}
      </Section>
    </>
  );

  if (drawer) {
    return (
      <FormDrawer
        {...drawer}
        title="Add car"
        submitLabel="Create car"
        pendingLabel="Creating…"
        pending={pending || created}
        error={formError}
        onSubmit={submit}
      >
        {fields}
      </FormDrawer>
    );
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className="flex flex-col gap-6"
    >
      {fields}
      {formError && <Alert tone="danger">{formError}</Alert>}
      <FormActions
        submitLabel="Create car"
        pendingLabel="Creating…"
        pending={pending || created}
        onCancel={() => router.push("/cars")}
      />
    </form>
  );
}
