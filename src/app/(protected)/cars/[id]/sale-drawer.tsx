"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { CarSale, CarSaleShare, CapitalSummaryRow, SalePreview } from "@/lib/types";
import { formatDate, formatINR, toRupeeString } from "@/lib/format";
import { amountError } from "@/lib/paise";
import { saleParties, saleShares as buildShares } from "@/lib/sale";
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

interface Calculation {
  key: string;
  data?: SalePreview;
  shares: { party_id: string; amount: string }[];
  invalid: string[];
  error?: string;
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
  const [calculation, setCalculation] = useState<Calculation | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { run } = useAction({ onSuccess: () => onOpenChange(false) });

  const priceError = amountError(salePrice);
  const price = priceError ? null : toRupeeString(salePrice);
  const key = JSON.stringify([price, typed]);

  useEffect(() => {
    if (!open || !price) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      const supabase = createClient();
      const preview = (shares: Calculation["shares"]) =>
        supabase.rpc("preview_car_sale", { p_car_id: carId, p_sale_price: price, p_shares: shares });
      // First call for the result, so the last share can take the remainder; then check it.
      let next: Calculation = { key, shares: [], invalid: [] };
      const first = await preview([]);
      if (first.error) next.error = first.error.message;
      else {
        const built = buildShares(parties, typed, (first.data as SalePreview).result);
        const second = await preview(built.shares);
        next = {
          key,
          ...built,
          data: (second.data as SalePreview | null) ?? undefined,
          error: second.error?.message,
        };
      }
      if (!cancelled) setCalculation(next);
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, price, typed, key, carId, parties]);

  // Keep the last figures on screen while recalculating; only `current` may be saved.
  const shown = price ? calculation : null;
  const current = shown?.key === key ? shown : null;
  const preview = shown?.data;
  const profitOrLoss = preview && preview.result < 0 ? "loss" : "profit";
  // Company money in the car plus its share: positive comes back, negative is paid.
  const companyReturn = Number(preview?.company_return ?? 0);
  const returnText = String(Math.abs(companyReturn));
  const returnLabel = companyReturn > 0 ? "Company gets back" : "Company pays";
  const money = companyReturn === 0 ? EMPTY_SPLIT : split;
  const ready =
    !!current?.data &&
    !current.error &&
    current.invalid.length === 0 &&
    current.data.errors.length === 0 &&
    !splitError(money, returnText);

  function submit() {
    setSubmitted(true);
    if (ready && soldOn) setConfirming(true);
  }

  function save() {
    const { cash, bank } = splitValues(money);
    return run(() =>
      createClient().rpc(sale ? "edit_car_sale" : "record_car_sale", {
        p_car_id: carId,
        p_sale_price: price,
        p_buyer: buyer.trim() || null,
        p_sold_on: soldOn,
        p_shares: current?.shares ?? [],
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
      submitLabel={price && !current ? "Calculating…" : sale ? "Review changes" : "Review sale"}
      disabled={!!price && !current}
      error={current?.error}
      onSubmit={submit}
      after={
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          tone={sale ? "warning" : "primary"}
          title={sale ? "Save this sale change?" : "Record this sale?"}
          description={
            current?.data &&
            `Sold for ${formatINR(price ?? 0)} on ${soldOn && formatDate(soldOn)}. ${
              current.data.result < 0 ? "Loss" : "Profit"
            } ${formatINR(Math.abs(current.data.result))}: ${current.shares
              .map((s) => `${nameOf(s.party_id)} ${formatINR(s.amount)}`)
              .join(", ")}.${
              companyReturn === 0
                ? ""
                : ` ${returnLabel} ${formatINR(Math.abs(companyReturn))} (${
                    splitValues(money).cash === null
                      ? "all cash"
                      : `cash ${formatINR(splitValues(money).cash!)}, bank ${formatINR(splitValues(money).bank!)}`
                  }).`
            }${sale ? " The old shares are reversed with new ledger rows." : ""}`
          }
          confirmLabel={sale ? "Save changes" : "Confirm sale"}
          onConfirm={save}
        />
      }
    >
      <MoneyField
        label="Sale price"
        value={salePrice}
        error={submitted ? priceError : undefined}
        onChange={(e) => setSalePrice(e.target.value)}
      />
      <TextField label="Buyer" value={buyer} onChange={(e) => setBuyer(e.target.value)} />
      <DateField
        label="Sold on"
        value={soldOn}
        error={submitted && !soldOn ? "Choose a date" : undefined}
        onChange={(e) => setSoldOn(e.target.value)}
      />

      {preview && (
        <SurfaceCard className="flex flex-col gap-2">
          <p className="flex justify-between gap-2">
            <span className="text-muted-foreground">Cost</span>
            <Money amount={preview.cost} />
          </p>
          <p className="flex justify-between gap-2 font-medium">
            <span>{profitOrLoss === "loss" ? "Loss" : "Profit"}</span>
            <Money amount={preview.result} sign />
          </p>
        </SurfaceCard>
      )}

      {preview && parties.length > 0 && (
        <Section title={`${profitOrLoss === "loss" ? "Loss" : "Profit"} shares`}>
          {parties.map((party, index) => {
            const isLast = index === parties.length - 1;
            const free = preview.parties.find((p) => p.party_id === party.party_id)?.new_free_balance;
            return (
              <MoneyField
                key={party.party_id}
                label={`${party.party_name} share`}
                value={
                  isLast
                    ? (shown?.shares.find((s) => s.party_id === party.party_id)?.amount ?? "")
                    : (typed[party.party_id] ?? "")
                }
                readOnly={isLast}
                error={current?.invalid.includes(party.party_id) ? "Enter an amount" : undefined}
                hint={[
                  `Capital in car ${formatINR(party.total_capital)}`,
                  isLast && "takes the remainder",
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
