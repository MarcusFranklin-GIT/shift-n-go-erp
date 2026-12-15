"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CarSale, CarSaleShare, CapitalSummaryRow, SalePreview } from "@/lib/types";
import { formatDate, formatINR, parseAmount, toRupeeString } from "@/lib/format";
import { amountError } from "@/lib/paise";
import { saleParties } from "@/lib/sale";
import { buildSaleShares, type SaleShare } from "@/lib/sale-shares";
import { todayIST } from "@/lib/date";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/section";
import { SurfaceCard } from "@/components/app/surface-card";
import { useAction } from "@/components/app/use-action";
import { CashBankSplit, EMPTY_SPLIT, splitError, splitFrom, splitValues } from "@/components/cash-bank-split";

// A preview answer, tagged with the input it belongs to.
interface Preview {
  key: string;
  data: SalePreview | null;
  error: string | null;
}

export function SaleDrawer({
  open,
  onOpenChange,
  carId,
  listedPrice,
  capitalSummary,
  sale,
  saleShares,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  carId: string;
  listedPrice: number | null;
  capitalSummary: CapitalSummaryRow[];
  sale: CarSale | null;
  saleShares: CarSaleShare[];
}) {
  const parties = useMemo(() => saleParties(capitalSummary), [capitalSummary]);
  const initialPrice = sale?.sale_price ?? listedPrice;
  const [salePrice, setSalePrice] = useState(initialPrice ? String(initialPrice) : "");
  const [buyer, setBuyer] = useState(sale?.buyer ?? "");
  const [soldOn, setSoldOn] = useState(() => sale?.sold_on ?? todayIST());
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(saleShares.map((s) => [s.party_id, String(s.amount)])),
  );
  // An all-cash return starts empty, so it follows a changed price or share.
  const [split, setSplit] = useState(() =>
    Number(sale?.return_bank) > 0 ? splitFrom(sale?.return_cash, sale?.return_bank) : EMPTY_SPLIT,
  );
  // Cost and result for a price, then the preview of the exact share list to be sent.
  const [base, setBase] = useState<Preview | null>(null);
  const [checked, setChecked] = useState<Preview | null>(null);
  // null until the owner types an entry date; until then the SQL default is shown.
  const [typedEntryDate, setTypedEntryDate] = useState<string | null>(null);
  const [defaultEntry, setDefaultEntry] = useState<{ key: string; date: string; error: string | null } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { run } = useAction({ onSuccess: () => onOpenChange(false) });

  const priceError = amountError(salePrice);
  const price = priceError ? null : toRupeeString(salePrice);
  const currentBase = price && base?.key === price ? base : null;
  const totals = currentBase?.data ?? null;
  // Only the company share is filled in (it is last); every other share is as typed.
  const built = !totals
    ? null
    : parties.length > 0
      ? buildSaleShares(parties, typed, totals.result)
      : { shares: [] as SaleShare[], autoAmount: null, error: null };
  const key = built && !built.error ? JSON.stringify([price, built.shares]) : null;
  const current = key !== null && checked?.key === key ? checked : null;
  const preview = current?.data ?? null;
  const entryKey = sale && key !== null && soldOn ? JSON.stringify([key, soldOn]) : null;
  const currentEntry = entryKey !== null && defaultEntry?.key === entryKey ? defaultEntry : null;
  // The last default stays visible while the next one loads.
  const entryDate = typedEntryDate ?? defaultEntry?.date ?? "";
  const entryPending = entryKey !== null && typedEntryDate === null && !currentEntry;
  const calculating = (!!price && !currentBase) || (key !== null && !current) || entryPending;
  const today = todayIST();
  const profitOrLoss = totals && totals.result < 0 ? "loss" : "profit";

  useEffect(() => {
    if (!open || !price) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const { data, error } = await createClient().rpc("preview_car_sale", {
        p_car_id: carId,
        p_sale_price: price,
        p_shares: [],
      });
      if (!stale) setBase({ key: price, data: data as SalePreview | null, error: error?.message ?? null });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, price, carId]);

  useEffect(() => {
    if (!open || key === null) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const [checkedPrice, shares] = JSON.parse(key) as [string, SaleShare[]];
      const { data, error } = await createClient().rpc("preview_car_sale", {
        p_car_id: carId,
        p_sale_price: checkedPrice,
        p_shares: shares,
      });
      if (!stale) setChecked({ key, data: data as SalePreview | null, error: error?.message ?? null });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, key, carId]);

  useEffect(() => {
    if (!open || entryKey === null) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const [shareKey, checkedSoldOn] = JSON.parse(entryKey) as [string, string];
      const [checkedPrice, shares] = JSON.parse(shareKey) as [string, SaleShare[]];
      const { data, error } = await createClient().rpc("edit_sale_entry_date", {
        p_car_id: carId,
        p_sale_price: checkedPrice,
        p_sold_on: checkedSoldOn,
        p_shares: shares,
      });
      if (!stale) {
        setDefaultEntry({ key: entryKey, date: (data as string | null) ?? "", error: error?.message ?? null });
      }
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [open, entryKey, carId]);

  // Company money in the car plus its share: positive comes back, negative is paid.
  const companyReturn = Number(preview?.company_return ?? 0);
  const returnText = String(Math.abs(companyReturn));
  const returnLabel = companyReturn > 0 ? "Company gets back" : "Company pays";
  const money = companyReturn === 0 ? EMPTY_SPLIT : split;
  const ready =
    !!preview && !current?.error && preview.errors.length === 0 && !splitError(money, returnText);
  // The drawer's form is noValidate, so `max` alone does not block a future date.
  const futureError = "Date cannot be in the future";
  const datesSet =
    !!soldOn && soldOn <= today && (!sale || (!entryPending && !!entryDate && entryDate <= today));

  function submit() {
    if (ready && datesSet) setConfirming(true);
  }

  function save() {
    const { cash, bank } = splitValues(money);
    return run(() =>
      createClient().rpc(sale ? "edit_car_sale" : "record_car_sale", {
        p_car_id: carId,
        p_sale_price: price,
        p_buyer: buyer.trim() || null,
        p_sold_on: soldOn,
        p_shares: built?.shares ?? [],
        ...(sale && { p_entry_date: entryDate }),
        p_return_cash: cash,
        p_return_bank: bank,
      }),
    );
  }

  const nameOf = (partyId: string) =>
    parties.find((p) => p.party_id === partyId)?.party_name ?? "—";

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={sale ? "Edit sale" : "Record sale"}
      submitLabel={calculating ? "Calculating…" : sale ? "Review changes" : "Review sale"}
      disabled={!ready || !datesSet}
      error={currentBase?.error ?? current?.error ?? currentEntry?.error}
      onSubmit={submit}
      after={
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          tone={sale ? "warning" : "primary"}
          title={sale ? "Save this sale change?" : "Record this sale?"}
          description={
            preview &&
            built &&
            `Sold for ${formatINR(price ?? 0)} on ${soldOn && formatDate(soldOn)}. ${
              preview.result < 0 ? "Loss" : "Profit"
            } ${formatINR(Math.abs(preview.result))}: ${built.shares
              .map((s) => `${nameOf(s.party_id)} ${formatINR(s.amount)}`)
              .join(", ")}.${
              companyReturn === 0
                ? ""
                : ` ${returnLabel} ${formatINR(Math.abs(companyReturn))} (${
                    splitValues(money).cash === null
                      ? "all cash"
                      : `cash ${formatINR(splitValues(money).cash!)}, bank ${formatINR(splitValues(money).bank!)}`
                  }).`
            }${
              sale && entryDate
                ? ` Changed shares are reversed and posted again, dated ${formatDate(entryDate)}.`
                : ""
            }`
          }
          confirmLabel={sale ? "Save changes" : "Confirm sale"}
          onConfirm={save}
        />
      }
    >
      <MoneyField
        label="Sale price"
        value={salePrice}
        error={salePrice.trim() ? priceError : undefined}
        onChange={(e) => setSalePrice(e.target.value)}
      />
      <TextField label="Buyer" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
      <DateField
        label="Sold on"
        value={soldOn}
        max={today}
        error={!soldOn ? "Choose a date" : soldOn > today ? futureError : undefined}
        onChange={(e) => setSoldOn(e.target.value)}
      />
      {sale && (
        <DateField
          label="Entry date"
          value={entryDate}
          max={today}
          hint="Changed shares are posted on this date."
          error={
            entryDate > today
              ? futureError
              : !entryDate && !entryPending && entryKey !== null
                ? "Choose a date"
                : undefined
          }
          onChange={(e) => setTypedEntryDate(e.target.value)}
        />
      )}

      {totals && (
        <SurfaceCard className="flex flex-col gap-2">
          <p className="flex justify-between gap-2">
            <span className="text-muted-foreground">Cost</span>
            <Money amount={totals.cost} />
          </p>
          <p className="flex justify-between gap-2 font-medium">
            <span>{profitOrLoss === "loss" ? "Loss" : "Profit"}</span>
            <Money amount={totals.result} sign />
          </p>
        </SurfaceCard>
      )}

      {built && parties.length > 0 && (
        <Section title={`${profitOrLoss === "loss" ? "Loss" : "Profit"} shares`}>
          {parties.map((party) => {
            const isAuto = party.party_kind === "company";
            const free = preview?.parties.find((p) => p.party_id === party.party_id)?.new_free_balance;
            const text = (typed[party.party_id] ?? "").trim();
            return (
              <MoneyField
                key={party.party_id}
                label={`${party.party_name} share`}
                value={isAuto ? (built.autoAmount ?? 0).toFixed(2) : (typed[party.party_id] ?? "")}
                readOnly={isAuto}
                error={
                  isAuto
                    ? (built.autoAmount ?? 0) < 0 && "More than the total"
                    : text && parseAmount(text) === null && "Enter an amount like 4,00,000"
                }
                hint={[
                  `Capital in car ${formatINR(party.total_capital)}`,
                  isAuto && "takes the remainder",
                  free != null && free < 0 && `free balance after ${formatINR(free)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onChange={(e) => setTyped({ ...typed, [party.party_id]: e.target.value })}
              />
            );
          })}
        </Section>
      )}

      {built?.error && <Alert tone="danger">{built.error}</Alert>}

      {companyReturn !== 0 && (
        <Section title={`${returnLabel} ${formatINR(Math.abs(companyReturn))}`}>
          <CashBankSplit total={returnText} value={split} onChange={setSplit} />
        </Section>
      )}

      {preview?.errors.map((message) => (
        <Alert key={message} tone="danger">
          {message}
        </Alert>
      ))}
      {preview?.warnings.map((message) => (
        <Alert key={message} tone="warning">
          {message}
        </Alert>
      ))}
    </FormDrawer>
  );
}
