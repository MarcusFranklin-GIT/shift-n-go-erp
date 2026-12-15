"use client";

import { useState } from "react";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FormDrawer } from "@/components/app/form-drawer";
import { DateField, MoneyField, TextField } from "@/components/app/form-field";
import { SelectField } from "@/components/app/select-field";
import { useAction } from "@/components/app/use-action";
import { useDialog } from "@/components/app/use-dialog";
import { splitError, CashBankSplit, EMPTY_SPLIT, splitValues, type Split } from "@/components/cash-bank-split";
import { AMOUNT_ERROR, positiveRupees } from "@/lib/paise";
import { todayIST } from "@/lib/date";
import { formatDate, formatINR } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type { CapitalAccount, CapitalLogRow } from "@/lib/types";

const DEPOSIT_SOURCES = [
  { value: "owner_funds", label: "Owner funds" },
  { value: "bank_loan", label: "Bank loan" },
  { value: "other", label: "Other" },
];
const WITHDRAWAL_REASONS = [
  { value: "salary", label: "Salary" },
  { value: "other", label: "Other" },
];

const ACCOUNT_OPTIONS = [
  { value: "cash", label: "Cash" },
  { value: "bank", label: "Bank" },
];

interface DrawerState {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called after a successful write. */
  onDone: () => void;
}

type Errors = { amount?: string; date?: string; name?: string; note?: string };

export function DepositDrawer({ open, onOpenChange, onDone }: DrawerState) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [source, setSource] = useState("owner_funds");
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  // null until typed: a bank loan is then preset to all bank.
  const [typedSplit, setTypedSplit] = useState<Split | null>(null);
  const split = typedSplit ?? (source === "bank_loan" ? { cash: "", bank: amount } : EMPTY_SPLIT);
  const { run, pending, error } = useAction({ onSuccess: onDone });
  const value = positiveRupees(amount);

  async function submit() {
    const noteMissing = source === "other" && !note.trim();
    setErrors({
      amount: value ? undefined : AMOUNT_ERROR,
      date: date ? undefined : "Enter a date.",
      note: noteMissing ? "Enter a note for this source." : undefined,
    });
    if (!value || !date || noteMissing || splitError(split, amount)) return;

    const { cash, bank } = splitValues(split);
    await run(() =>
      createClient().rpc("record_capital_deposit", {
        p_amount: value,
        p_date: date,
        p_source: source,
        p_note: note.trim() || null,
        p_received_from: from.trim() || null,
        p_cash: cash,
        p_bank: bank,
      }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Deposit capital"
      submitLabel={value ? `Deposit ${formatINR(value)}` : "Deposit"}
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <MoneyField label="Amount" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} />
      <DateField label="Date" value={date} error={errors.date} onChange={(e) => setDate(e.target.value)} />
      <SelectField
        label="Source"
        options={DEPOSIT_SOURCES}
        value={source}
        onValueChange={(next) => {
          setSource(next);
          if (next === "bank_loan") setTypedSplit(null);
        }}
      />
      <TextField label="Received from (optional)" value={from} onChange={(e) => setFrom(e.target.value)} />
      <TextField
        label={source === "other" ? "Note" : "Note (optional)"}
        value={note}
        error={errors.note}
        onChange={(e) => setNote(e.target.value)}
      />
      <CashBankSplit total={amount} value={split} onChange={setTypedSplit} />
    </FormDrawer>
  );
}

export function WithdrawDrawer({ open, onOpenChange, onDone }: DrawerState) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [reason, setReason] = useState("salary");
  const [paidTo, setPaidTo] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const confirm = useDialog<string>();
  const [split, setSplit] = useState<Split>(EMPTY_SPLIT);
  const { run } = useAction({ onSuccess: onDone });
  const value = positiveRupees(amount);
  const { cash, bank } = splitValues(split);
  const splitText = cash === null ? "All from cash." : `Cash ${formatINR(cash)}, bank ${formatINR(bank ?? 0)}.`;

  function review() {
    const nameMissing = reason === "salary" && !paidTo.trim();
    const noteMissing = reason === "other" && !note.trim();
    setErrors({
      amount: value ? undefined : AMOUNT_ERROR,
      date: date ? undefined : "Enter a date.",
      name: nameMissing ? "Enter who was paid." : undefined,
      note: noteMissing ? "Enter a note for this reason." : undefined,
    });
    if (value && date && !nameMissing && !noteMissing && !splitError(split, amount)) confirm.show(value);
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Withdraw capital"
      submitLabel={value ? `Withdraw ${formatINR(value)}` : "Withdraw"}
      onSubmit={review}
      after={
        <ConfirmDialog
          open={confirm.open}
          onOpenChange={confirm.onOpenChange}
          title="Withdraw capital?"
          description={
            confirm.item &&
            `${formatINR(confirm.item)} leaves company capital, dated ${formatDate(date)}${paidTo.trim() ? `, paid to ${paidTo.trim()}` : ""}. ${splitText}`
          }
          confirmLabel="Withdraw"
          onConfirm={() =>
            run(() =>
              createClient().rpc("record_capital_withdrawal", {
                p_amount: confirm.item,
                p_date: date,
                p_reason: reason,
                p_paid_to: paidTo.trim() || null,
                p_note: note.trim() || null,
                p_cash: cash,
                p_bank: bank,
              }),
            )
          }
        />
      }
    >
      <MoneyField label="Amount" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} />
      <DateField label="Date" value={date} error={errors.date} onChange={(e) => setDate(e.target.value)} />
      <SelectField label="Reason" options={WITHDRAWAL_REASONS} value={reason} onValueChange={setReason} />
      <TextField
        label={reason === "salary" ? "Paid to" : "Paid to (optional)"}
        value={paidTo}
        error={errors.name}
        onChange={(e) => setPaidTo(e.target.value)}
      />
      <TextField
        label={reason === "other" ? "Note" : "Note (optional)"}
        value={note}
        error={errors.note}
        onChange={(e) => setNote(e.target.value)}
      />
      <CashBankSplit total={amount} value={split} onChange={setSplit} />
    </FormDrawer>
  );
}

export function TransferDrawer({ open, onOpenChange, onDone }: DrawerState) {
  const [source, setSource] = useState("cash");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const { run, pending, error } = useAction({ onSuccess: onDone });
  const value = positiveRupees(amount);
  const target: CapitalAccount = source === "cash" ? "bank" : "cash";

  async function submit() {
    setErrors({ amount: value ? undefined : AMOUNT_ERROR, date: date ? undefined : "Enter a date." });
    if (!value || !date) return;

    await run(() =>
      createClient().rpc("record_capital_transfer", {
        p_amount: value,
        p_date: date,
        p_from: source,
        p_note: note.trim() || null,
      }),
    );
  }

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Transfer between cash and bank"
      submitLabel={value ? `Transfer ${formatINR(value)}` : "Transfer"}
      pending={pending}
      error={error}
      onSubmit={submit}
    >
      <SelectField
        label="From"
        hint={`Goes to ${target}.`}
        options={ACCOUNT_OPTIONS}
        value={source}
        onValueChange={setSource}
      />
      <MoneyField label="Amount" value={amount} error={errors.amount} onChange={(e) => setAmount(e.target.value)} />
      <DateField label="Date" value={date} error={errors.date} onChange={(e) => setDate(e.target.value)} />
      <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
    </FormDrawer>
  );
}

export function ReverseDrawer({ row, open, onOpenChange, onDone }: DrawerState & { row: CapitalLogRow }) {
  const [note, setNote] = useState("");
  const confirm = useDialog();
  const { run } = useAction({ onSuccess: onDone });
  // The log amount is signed; show it without the sign.
  const transfer = row.direction === "transfer";
  const amount = formatINR(Math.abs(Number(transfer ? row.bank_amount : row.amount)));
  const wasIn = row.direction === "in";
  const change = transfer
    ? `moves ${amount} back from ${Number(row.bank_amount) > 0 ? "bank to cash" : "cash to bank"}`
    : `${wasIn ? "removes" : "adds back"} ${amount} ${wasIn ? "from" : "to"} company capital`;
  const effect = `This ${change} (${row.source_label}, ${formatDate(row.entry_date)}). The original entry stays in the log.`;

  return (
    <FormDrawer
      open={open}
      onOpenChange={onOpenChange}
      title="Reverse entry"
      description={effect}
      submitLabel={`Reverse ${amount}`}
      onSubmit={() => confirm.show()}
      after={
        <ConfirmDialog
          open={confirm.open}
          onOpenChange={confirm.onOpenChange}
          tone="danger"
          title="Reverse this entry?"
          description={effect}
          confirmLabel={`Reverse ${amount}`}
          onConfirm={() =>
            run(() =>
              createClient().rpc("reverse_capital_entry", { p_entry_id: row.id, p_note: note.trim() || null }),
            )
          }
        />
      }
    >
      <TextField label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
    </FormDrawer>
  );
}
