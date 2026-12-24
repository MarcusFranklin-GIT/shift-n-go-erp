"use client";

import { useState } from "react";
import { recordInvestorDeposit, recordInvestorWithdrawal } from "@/server/investors/actions";
import { formatDate, formatINR, toRupeeString } from "@/lib/format";
import { amountError, toPaise } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import {
  CashBankSplit,
  EMPTY_SPLIT,
  splitError,
  splitValues,
  type Split,
} from "@/components/cash-bank-split";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { SelectField } from "@/components/app/select-field";
import { useAction } from "@/components/app/use-action";

export interface MovementInvestor {
  party_id: string;
  party_name: string;
  free_balance: number;
  cash: number;
  bank: number;
}

/**
 * Deposit, or withdrawal/payout (same action; limited to the free balance and
 * confirmed first). Pass one investor to fix the choice.
 */
export function MoneyMovementDrawer({
  open,
  onOpenChange,
  kind,
  investors,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  kind: "deposit" | "withdrawal" | "payout";
  investors: MovementInvestor[];
}) {
  const [partyId, setPartyId] = useState(investors[0]?.party_id ?? "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(() => todayIST());
  const [note, setNote] = useState("");
  const [split, setSplit] = useState<Split>(EMPTY_SPLIT);
  const [submitted, setSubmitted] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const { run, pending, error } = useAction({ onSuccess: () => onOpenChange(false) });

  const investor = investors.find((i) => i.party_id === partyId);
  const out = kind !== "deposit";
  const value = toRupeeString(amount);
  const amountMessage =
    amountError(amount) ??
    (out && investor && toPaise(value!) > toPaise(investor.free_balance)
      ? `More than the free balance of ${formatINR(investor.free_balance)}`
      : undefined);
  // Money going out is checked against what each account holds.
  const available = out && investor ? { cash: investor.cash, bank: investor.bank } : undefined;
  const { cash, bank } = splitValues(split);
  const splitText =
    cash === null ? "All from cash." : `Cash ${formatINR(cash)}, bank ${formatINR(bank ?? 0)}.`;
  const copy = {
    deposit: { title: "Add investment", submit: "Record deposit" },
    withdrawal: { title: "Withdraw", submit: "Record withdrawal" },
    payout: { title: "Record payout", submit: "Record payout" },
  }[kind];

  function save() {
    const record = out ? recordInvestorWithdrawal : recordInvestorDeposit;
    return run(() => record({ party_id: partyId, amount: value ?? "", date, note, cash, bank }));
  }

  async function submit() {
    setSubmitted(true);
    if (!investor || amountMessage || !date || splitError(split, value!, available)) return;
    if (out) setConfirming(true);
    else await save();
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title={copy.title}
      description={investors.length === 1 ? investors[0].party_name : undefined}
      submitLabel={copy.submit}
      pending={pending}
      error={out ? null : error}
      onSubmit={submit}
      after={
        out && (
          <ConfirmDialog
            open={confirming}
            onOpenChange={setConfirming}
            tone="warning"
            title={`${copy.submit}?`}
            description={`${formatINR(value ?? 0)} to ${investor?.party_name} on ${date && formatDate(date)}. ${splitText} Free balance now ${formatINR(investor?.free_balance ?? 0)}. The ledger entry cannot be deleted.`}
            confirmLabel={copy.submit}
            onConfirm={save}
          />
        )
      }
    >
      {investors.length > 1 && (
        <SelectField
          label="Investor"
          value={partyId}
          onValueChange={setPartyId}
          options={investors.map((i) => ({ value: i.party_id, label: i.party_name }))}
        />
      )}
      <MoneyField
        label="Amount"
        value={amount}
        error={submitted ? amountMessage : undefined}
        hint={out && investor ? `Free balance ${formatINR(investor.free_balance)}` : undefined}
        onChange={(e) => setAmount(e.target.value)}
      />
      <CashBankSplit total={value ?? ""} value={split} onChange={setSplit} available={available} />
      <DateField
        label="Date"
        value={date}
        error={submitted && !date ? "Choose a date" : undefined}
        onChange={(e) => setDate(e.target.value)}
      />
      <TextField label="Note" value={note} onChange={(e) => setNote(e.target.value)} />
    </FormDrawer>
  );
}
