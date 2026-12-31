"use client";

import { useEffect, useMemo, useState } from "react";
import type { CarSale, CarSaleShare, CapitalSummaryRow, SalePreview } from "@/lib/types";
import { formatDate, formatINR, parseAmount, toRupeeString } from "@/lib/format";
import { amountError } from "@/lib/paise";
import { saleParties } from "@/lib/sale";
import { buildSaleShares, fillInvestors, type SaleShare } from "@/lib/sale-shares";
import { todayIST } from "@/lib/date";
import { Alert } from "@/components/app/alert";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { Section } from "@/components/app/section";
import { SurfaceCard } from "@/components/app/surface-card";
import { useAction } from "@/components/app/use-action";
import {
  CashBankSplit,
  EMPTY_SPLIT,
  editSplit,
  splitError,
  splitFrom,
  splitValues,
  type Split,
} from "@/components/cash-bank-split";
import { editSale, previewSale, recordSale, saleEntryDate } from "@/server/sales/actions";

// A preview answer, tagged with the input it belongs to.
interface Preview {
  key: string;
  data: SalePreview | null;
  error: string | null;
}

const describeSplit = (split: Split) => {
  const { cash, bank } = splitValues(split);
  return cash === null ? "all cash" : `cash ${formatINR(cash)}, bank ${formatINR(bank!)}`;
};

// A call that never reaches the server throws; show it like any other failed preview.
const unreachable = () => ({ data: null, error: { message: "Something went wrong. Please try again." } });

export function SaleDrawer({
  open,
  onOpenChange,
  carId,
  expectedPrice,
  capitalSummary,
  sale,
  saleShares,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  carId: string;
  expectedPrice: number | null;
  capitalSummary: CapitalSummaryRow[];
  sale: CarSale | null;
  saleShares: CarSaleShare[];
}) {
  const parties = useMemo(() => saleParties(capitalSummary), [capitalSummary]);
  const initialPrice = sale?.sale_price ?? expectedPrice;
  const [salePrice, setSalePrice] = useState(initialPrice ? String(initialPrice) : "");
  const [buyer, setBuyer] = useState(sale?.buyer ?? "");
  const [soldOn, setSoldOn] = useState(() => sale?.sold_on ?? todayIST());
  const [typed, setTyped] = useState<Record<string, string>>(() =>
    Object.fromEntries(saleShares.map((s) => [s.party_id, String(s.amount)])),
  );
  // Investors whose amount in `typed` is only a suggestion kept on screen, not the owner's.
  const [suggested, setSuggested] = useState<ReadonlySet<string>>(() => new Set());
  // The company share as typed; null = calculated from the investors. The side typed last stays.
  const [companyTyped, setCompanyTyped] = useState<string | null>(null);
  // An all-cash return starts empty, so it follows a changed price or share.
  const [split, setSplit] = useState(() =>
    Number(sale?.return_bank) > 0 ? splitFrom(sale?.return_cash, sale?.return_bank) : EMPTY_SPLIT,
  );
  // By investor, unsigned. Stored all-cash returns start empty, like the company's.
  const [investorSplits, setInvestorSplits] = useState<Record<string, Split>>(() =>
    Object.fromEntries(
      (sale?.investor_returns ?? [])
        .filter((r) => r.bank !== 0)
        .map((r) => [r.party_id, splitFrom(Math.abs(r.cash), Math.abs(r.bank))]),
    ),
  );
  // Cost and result for a price, then the preview of the exact share list to be sent.
  const [base, setBase] = useState<Preview | null>(null);
  const [checked, setChecked] = useState<Preview | null>(null);
  // null until the owner types an entry date; until then the server default is shown.
  const [typedEntryDate, setTypedEntryDate] = useState<string | null>(null);
  const [defaultEntry, setDefaultEntry] = useState<{ key: string; date: string; error: string | null } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const { run } = useAction({ onSuccess: () => onOpenChange(false) });

  const priceError = amountError(salePrice);
  const price = priceError ? null : toRupeeString(salePrice);
  const currentBase = price && base?.key === price ? base : null;
  const totals = currentBase?.data ?? null;
  const investors = parties.filter((p) => p.party_kind !== "company");
  const companyEditable = investors.length > 0;
  const invalidInvestor = investors.some((p) => {
    const text = (typed[p.party_id] ?? "").trim();
    return text !== "" && parseAmount(text) === null;
  });
  // What the owner typed; suggestions count as blank when the company share is typed.
  const ownTyped = Object.fromEntries(Object.entries(typed).filter(([id]) => !suggested.has(id)));
  // Derived from what the owner typed on every render, so keystrokes never compound.
  // Invalid investor text is left on screen with its error instead of being filled over.
  const filled =
    totals && companyTyped !== null && !invalidInvestor
      ? fillInvestors(parties, ownTyped, totals.result, companyTyped)
      : null;
  const shown = filled && !filled.error ? filled.typed : typed;
  const isSuggested = (partyId: string) =>
    filled && !filled.error ? !(ownTyped[partyId] ?? "").trim() : suggested.has(partyId);
  const built = !totals
    ? null
    : filled?.error
      ? { shares: [] as SaleShare[], autoAmount: null, error: filled.error }
      : parties.length > 0
        ? buildSaleShares(parties, shown, totals.result)
        : { shares: [] as SaleShare[], autoAmount: null, error: null };
  const key = built && !built.error ? JSON.stringify([price, built.shares]) : null;
  const current = key !== null && checked?.key === key ? checked : null;
  const preview = current?.data ?? null;
  // A new sold date moves the whole sale there, so there is no separate entry date.
  const moved = !!sale && !!soldOn && soldOn !== sale.sold_on;
  const entryKey = sale && !moved && key !== null && soldOn ? JSON.stringify([key, soldOn]) : null;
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
      const { data, error } = await previewSale({ car_id: carId, sale_price: price, shares: [] }).catch(unreachable);
      if (!stale) setBase({ key: price, data, error: error?.message ?? null });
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
      const { data, error } = await previewSale({ car_id: carId, sale_price: checkedPrice, shares }).catch(
        unreachable,
      );
      if (!stale) setChecked({ key, data, error: error?.message ?? null });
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
      const { data, error } = await saleEntryDate({
        car_id: carId,
        sale_price: checkedPrice,
        sold_on: checkedSoldOn,
        shares,
      }).catch(unreachable);
      if (!stale) setDefaultEntry({ key: entryKey, date: data ?? "", error: error?.message ?? null });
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
  // The same per investor. On an edit, an emptied split is sent as all cash, not left to the stored one.
  const investorReturns = (preview?.investor_returns ?? []).map((r) => {
    const total = String(Math.abs(r.amount));
    return {
      partyId: r.party_id,
      total,
      isZero: r.amount === 0,
      label: `${r.party_name} ${r.amount > 0 ? "gets back" : "pays"}`,
      split: r.amount === 0 ? EMPTY_SPLIT : (investorSplits[r.party_id] ?? EMPTY_SPLIT),
    };
  });
  const paidReturns = investorReturns.filter((r) => !r.isZero);
  const toSend = (value: Split, total: string) => splitValues(sale ? editSplit(value, total) : value);
  const ready =
    !!preview &&
    !current?.error &&
    preview.errors.length === 0 &&
    !splitError(money, returnText) &&
    paidReturns.every((r) => !splitError(r.split, r.total));
  // The drawer's form is noValidate, so `max` alone does not block a future date.
  const futureError = "Date cannot be in the future";
  const datesSet =
    !!soldOn && soldOn <= today && (!sale || moved || (!entryPending && !!entryDate && entryDate <= today));

  function typeInvestor(partyId: string, value: string) {
    // The other investors keep what is on screen; the company takes the rest.
    setTyped({ ...shown, [partyId]: value });
    setSuggested(new Set(investors.map((p) => p.party_id).filter((id) => id !== partyId && isSuggested(id))));
    setCompanyTyped(null);
  }

  function submit() {
    if (ready && datesSet) setConfirming(true);
  }

  function save() {
    const { cash, bank } = toSend(money, returnText);
    // An edit also sends 0 + 0 for a return that became nothing.
    const returns = (sale ? investorReturns : paidReturns).map((r) => ({
      party_id: r.partyId,
      ...toSend(r.split, r.total),
    }));
    const input = {
      car_id: carId,
      sale_price: price!,
      buyer: buyer.trim() || null,
      sold_on: soldOn,
      shares: built?.shares ?? [],
      cash,
      bank,
      returns,
    };
    return run(() => (sale ? editSale({ ...input, entry_date: moved ? null : entryDate }) : recordSale(input)));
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
                : ` ${returnLabel} ${formatINR(Math.abs(companyReturn))} (${describeSplit(money)}).`
            }${paidReturns
              .map((r) => ` ${r.label} ${formatINR(r.total)} (${describeSplit(r.split)}).`)
              .join("")}${
              moved
                ? ` The whole sale moves from ${formatDate(sale.sold_on)} to ${formatDate(soldOn)}.`
                : sale && entryDate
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
        hint={moved ? "The profit and money of this sale move to this date." : undefined}
        error={!soldOn ? "Choose a date" : soldOn > today ? futureError : undefined}
        onChange={(e) => setSoldOn(e.target.value)}
      />
      {sale && !moved && (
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
            const isCompany = party.party_kind === "company";
            const free = preview?.parties.find((p) => p.party_id === party.party_id)?.new_free_balance;
            const text = (shown[party.party_id] ?? "").trim();
            const own = (ownTyped[party.party_id] ?? "").trim();
            // A typed amount that was scaled is shown as calculated but still counts as typed.
            const calculated = isCompany
              ? companyTyped === null
              : isSuggested(party.party_id) ||
                (!!filled && !filled.error && parseAmount(own) !== parseAmount(text));
            return (
              <MoneyField
                key={party.party_id}
                label={`${party.party_name} share`}
                value={
                  isCompany
                    ? (companyTyped ?? (built.autoAmount ?? 0).toFixed(2))
                    : (shown[party.party_id] ?? "")
                }
                readOnly={isCompany && !companyEditable}
                error={
                  isCompany
                    ? companyTyped === null
                      ? (built.autoAmount ?? 0) < 0 && "More than the total"
                      : filled?.error
                    : text && parseAmount(text) === null && "Enter an amount like 4,00,000"
                }
                hint={[
                  `Capital in car ${formatINR(party.total_capital)}`,
                  calculated && isCompany && "takes the remainder",
                  calculated && !isCompany && "calculated, you can change it",
                  isCompany && companyTyped?.trim() === "" && "empty counts as 0",
                  free != null && free < 0 && `free balance after ${formatINR(free)}`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onFocus={(e) => {
                  // Select a calculated figure so it is easy to type over on a phone.
                  if (calculated && (!isCompany || companyEditable)) e.target.select();
                }}
                onChange={(e) => {
                  if (isCompany) setCompanyTyped(e.target.value);
                  else typeInvestor(party.party_id, e.target.value);
                }}
              />
            );
          })}
        </Section>
      )}

      {built?.error && !filled?.error && <Alert tone="danger">{built.error}</Alert>}

      {companyReturn !== 0 && (
        <Section title={`${returnLabel} ${formatINR(Math.abs(companyReturn))}`}>
          <CashBankSplit
            legend="Company cash and bank split"
            total={returnText}
            value={split}
            onChange={setSplit}
          />
        </Section>
      )}

      {paidReturns.map((r) => (
        <Section key={r.partyId} title={`${r.label} ${formatINR(r.total)}`}>
          <CashBankSplit
            legend={`${r.label}: cash and bank split`}
            total={r.total}
            value={r.split}
            onChange={(next) => setInvestorSplits({ ...investorSplits, [r.partyId]: next })}
          />
        </Section>
      ))}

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
