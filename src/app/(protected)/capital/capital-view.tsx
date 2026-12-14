"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { CapitalAccount, CapitalLogRow, CompanyCapitalAccounts } from "@/lib/types";
import { formatDate, formatDateTime, formatINR, parseINR, todayIST } from "@/lib/format";
import { FormError, Money, MoneyInput, PageHeader, StatCard } from "@/components/app";
import { CashBankSplit, EMPTY_SPLIT, splitValues, type Split } from "@/components/cash-bank-split";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CAPITAL_CATEGORIES } from "./categories";

interface Filters {
  category: string;
  from: string;
  to: string;
  account: string;
}

const DEPOSIT_SOURCES = { owner_funds: "Owner funds", bank_loan: "Bank loan", other: "Other" };
const WITHDRAWAL_REASONS = { salary: "Salary", other: "Other" };
const ACCOUNTS: Record<CapitalAccount, string> = { cash: "Cash", bank: "Bank" };
const DIALOG_CLASS = "max-h-[90dvh] overflow-y-auto";

function href(filters: Filters, page: number): string {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.account) params.set("account", filters.account);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/capital?${query}` : "/capital";
}

export function CapitalView({
  accounts,
  rows,
  loadError,
  page,
  pageSize,
  filters,
}: {
  accounts: CompanyCapitalAccounts | null;
  rows: CapitalLogRow[];
  loadError: string | null;
  page: number;
  pageSize: number;
  filters: Filters;
}) {
  const router = useRouter();
  const [depositOpen, setDepositOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [transferOpen, setTransferOpen] = useState(false);
  const [reverseRow, setReverseRow] = useState<CapitalLogRow | null>(null);
  const [pending, startTransition] = useTransition();

  const count = Number(rows[0]?.total_count ?? 0);
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const filtered = Boolean(filters.category || filters.from || filters.to || filters.account);

  function go(url: string) {
    startTransition(() => router.push(url));
  }

  function done() {
    setDepositOpen(false);
    setWithdrawOpen(false);
    setTransferOpen(false);
    setReverseRow(null);
    // A new entry is on page 1.
    if (page > 1) router.push(href(filters, 1));
    router.refresh();
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Company capital" className="pb-0" />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Cash" value={accounts ? <Money amount={accounts.cash} /> : "—"} />
        <StatCard label="Bank" value={accounts ? <Money amount={accounts.bank} /> : "—"} />
        <StatCard label="Total capital" value={accounts ? <Money amount={accounts.total} /> : "—"} />
      </div>

      <div className="flex gap-2">
        <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
          <DialogTrigger render={<Button className="min-h-[44px] flex-1 sm:flex-none" />}>Deposit</DialogTrigger>
          <DialogContent className={DIALOG_CLASS}>
            <DialogHeader>
              <DialogTitle>Deposit capital</DialogTitle>
            </DialogHeader>
            <DepositForm onDone={done} />
          </DialogContent>
        </Dialog>
        <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
          <DialogTrigger render={<Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" />}>
            Withdraw
          </DialogTrigger>
          <DialogContent className={DIALOG_CLASS}>
            <DialogHeader>
              <DialogTitle>Withdraw capital</DialogTitle>
            </DialogHeader>
            <WithdrawForm onDone={done} />
          </DialogContent>
        </Dialog>
        <Dialog open={transferOpen} onOpenChange={setTransferOpen}>
          <DialogTrigger render={<Button variant="outline" className="min-h-[44px] flex-1 sm:flex-none" />}>
            Transfer
          </DialogTrigger>
          <DialogContent className={DIALOG_CLASS}>
            <DialogHeader>
              <DialogTitle>Transfer between cash and bank</DialogTitle>
            </DialogHeader>
            <TransferForm onDone={done} />
          </DialogContent>
        </Dialog>
      </div>

      <FilterBar filters={filters} filtered={filtered} onApply={(next) => go(href(next, 1))} />

      <FormError message={loadError} />
      {loadError ? (
        <Button variant="outline" className="min-h-[44px]" onClick={() => router.refresh()}>
          Try again
        </Button>
      ) : rows.length === 0 ? (
        <div className="py-8 text-center text-sm text-muted-foreground">
          {page > 1 ? (
            <Link href={href(filters, 1)} className="underline">
              Nothing on this page. Go to page 1.
            </Link>
          ) : filtered ? (
            "No entries match these filters."
          ) : (
            "No entries yet. Make a deposit to record your opening cash."
          )}
        </div>
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border bg-card" aria-busy={pending}>
          {rows.map((row) => (
            <LogRow key={row.id} row={row} onReverse={() => setReverseRow(row)} />
          ))}
        </ul>
      )}

      {!loadError && rows.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            className="min-h-[44px]"
            disabled={page <= 1 || pending}
            onClick={() => go(href(filters, page - 1))}
          >
            Previous
          </Button>
          <span className="text-xs text-muted-foreground tabular-nums">
            Page {page} of {pages} · {count} entries
          </span>
          <Button
            variant="outline"
            className="min-h-[44px]"
            disabled={page >= pages || pending}
            onClick={() => go(href(filters, page + 1))}
          >
            Next
          </Button>
        </div>
      )}

      <Dialog open={!!reverseRow} onOpenChange={(o) => !o && setReverseRow(null)}>
        <DialogContent className={DIALOG_CLASS}>
          <DialogHeader>
            <DialogTitle>Reverse entry</DialogTitle>
          </DialogHeader>
          {reverseRow && <ReverseForm row={reverseRow} onDone={done} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function LogRow({ row, onReverse }: { row: CapitalLogRow; onReverse: () => void }) {
  const transfer = row.direction === "transfer";
  const manual = row.category === "deposit" || row.category === "withdrawal" || row.category === "transfer";

  return (
    <li className="flex flex-col gap-1 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="secondary">{CAPITAL_CATEGORIES[row.category]}</Badge>
          {row.is_reversed && <Badge variant="outline">Reversed</Badge>}
          <span className="text-xs text-muted-foreground">{formatDate(row.entry_date)}</span>
        </div>
        <span className="flex items-baseline gap-1 text-sm font-medium">
          <span className="text-xs text-muted-foreground">
            {transfer ? "Moved" : row.direction === "in" ? "In" : "Out"}
          </span>
          {transfer ? <Money amount={Math.abs(Number(row.bank_amount))} /> : <Money amount={row.amount} sign />}
        </span>
      </div>

      <p className="flex flex-wrap justify-end gap-x-3 text-xs text-muted-foreground">
        <span>
          Cash <Money amount={row.cash_amount} sign />
        </span>
        <span>
          Bank <Money amount={row.bank_amount} sign />
        </span>
      </p>

      <p className="text-sm font-medium break-words">
        <span className="text-muted-foreground font-normal">Source: </span>
        {row.link_path && row.link_path !== "/capital" ? (
          <Link href={row.link_path} className="text-primary underline underline-offset-4">
            {row.source_label}
          </Link>
        ) : (
          row.source_label
        )}
      </p>

      {row.counterparty && (
        <p className="text-xs text-muted-foreground break-words">Counterparty: {row.counterparty}</p>
      )}
      {row.note && <p className="text-xs text-muted-foreground break-words">Note: {row.note}</p>}
      {row.corrects_label && (
        <p className="text-xs text-muted-foreground break-words">Corrects: {row.corrects_label}</p>
      )}

      <div className="flex justify-between gap-3 text-xs text-muted-foreground">
        <span>Recorded {formatDateTime(row.created_at)}</span>
        <span className="text-right">
          Balance after <Money amount={row.balance_after} />
          <span className="block">
            Cash <Money amount={row.cash_after} />
          </span>
          <span className="block">
            Bank <Money amount={row.bank_after} />
          </span>
        </span>
      </div>

      {manual && !row.is_reversed && (
        <Button variant="outline" className="min-h-[44px] self-end" onClick={onReverse}>
          Reverse
        </Button>
      )}
    </li>
  );
}

function FilterBar({
  filters,
  filtered,
  onApply,
}: {
  filters: Filters;
  filtered: boolean;
  onApply: (next: Filters) => void;
}) {
  const [category, setCategory] = useState(filters.category || "all");
  const [from, setFrom] = useState(filters.from);
  const [to, setTo] = useState(filters.to);
  const items: Record<string, string> = { all: "All categories", ...CAPITAL_CATEGORIES };
  const [account, setAccount] = useState(filters.account || "all");
  const accountItems: Record<string, string> = { all: "Cash and bank", ...ACCOUNTS };

  return (
    <form
      className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        onApply({ category: category === "all" ? "" : category, from, to, account: account === "all" ? "" : account });
      }}
    >
      <div className="col-span-2 flex flex-col gap-1">
        <Label className="text-xs">Category</Label>
        <Select items={items} value={category} onValueChange={(v) => v && setCategory(v)}>
          <SelectTrigger aria-label="Category" className="w-full text-[16px] data-[size=default]:h-11 sm:w-48">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(items).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="col-span-2 flex flex-col gap-1">
        <Label className="text-xs">Account</Label>
        <Select items={accountItems} value={account} onValueChange={(v) => v && setAccount(v)}>
          <SelectTrigger aria-label="Account" className="w-full text-[16px] data-[size=default]:h-11 sm:w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(accountItems).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="capital-from" className="text-xs">From</Label>
        <Input id="capital-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="h-11 text-[16px]" />
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="capital-to" className="text-xs">To</Label>
        <Input id="capital-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="h-11 text-[16px]" />
      </div>
      <Button type="submit" variant="outline" className="min-h-[44px]">
        Apply
      </Button>
      {filtered && (
        <Button
          type="button"
          variant="ghost"
          className="min-h-[44px]"
          onClick={() => onApply({ category: "", from: "", to: "", account: "" })}
        >
          Clear
        </Button>
      )}
    </form>
  );
}

/** Runs a write; keeps the form as it is and shows the message if it fails. */
function useWrite(onDone: () => void) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(write: () => PromiseLike<{ error: { message: string } | null }>) {
    setLoading(true);
    setError(null);
    const { error: writeError } = await write();
    setLoading(false);
    if (writeError) setError(writeError.message);
    else onDone();
  }

  return { loading, error, run };
}

function DepositForm({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [source, setSource] = useState("owner_funds");
  const [from, setFrom] = useState("");
  const [note, setNote] = useState("");
  // null until typed: a bank loan is then preset to all bank.
  const [typedSplit, setTypedSplit] = useState<Split | null>(null);
  const split = typedSplit ?? (source === "bank_loan" ? { cash: "", bank: amount } : EMPTY_SPLIT);
  const { loading, error, run } = useWrite(onDone);
  const value = parseINR(amount);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { cash, bank } = splitValues(split);
    run(() =>
      createClient().rpc("record_capital_deposit", {
        p_amount: value,
        p_date: date,
        p_source: source,
        p_note: note || null,
        p_received_from: from || null,
        p_cash: cash,
        p_bank: bank,
      }),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="deposit-amount">Amount</Label>
        <MoneyInput id="deposit-amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="deposit-date">Date</Label>
        <Input id="deposit-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Source</Label>
        <Select
          items={DEPOSIT_SOURCES}
          value={source}
          onValueChange={(v) => {
            if (!v) return;
            setSource(v);
            if (v === "bank_loan") setTypedSplit(null);
          }}
        >
          <SelectTrigger aria-label="Source" className="w-full text-[16px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(DEPOSIT_SOURCES).map(([v, label]) => (
              <SelectItem key={v} value={v}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="deposit-from">Received from (optional)</Label>
        <Input id="deposit-from" value={from} onChange={(e) => setFrom(e.target.value)} className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="deposit-note">{source === "other" ? "Note" : "Note (optional)"}</Label>
        <Input id="deposit-note" value={note} onChange={(e) => setNote(e.target.value)} required={source === "other"} className="text-[16px]" />
      </div>
      <CashBankSplit total={amount} value={split} onChange={setTypedSplit} />
      <FormError message={error} />
      <Button type="submit" disabled={loading || value <= 0} className="min-h-[44px]">
        {loading ? "Saving…" : value > 0 ? `Deposit ${formatINR(value)}` : "Deposit"}
      </Button>
    </form>
  );
}

function WithdrawForm({ onDone }: { onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [reason, setReason] = useState("salary");
  const [paidTo, setPaidTo] = useState("");
  const [note, setNote] = useState("");
  const [split, setSplit] = useState<Split>(EMPTY_SPLIT);
  const { loading, error, run } = useWrite(onDone);
  const value = parseINR(amount);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const { cash, bank } = splitValues(split);
    run(() =>
      createClient().rpc("record_capital_withdrawal", {
        p_amount: value,
        p_date: date,
        p_reason: reason,
        p_paid_to: paidTo || null,
        p_note: note || null,
        p_cash: cash,
        p_bank: bank,
      }),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="withdraw-amount">Amount</Label>
        <MoneyInput id="withdraw-amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="withdraw-date">Date</Label>
        <Input id="withdraw-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Reason</Label>
        <Select items={WITHDRAWAL_REASONS} value={reason} onValueChange={(v) => v && setReason(v)}>
          <SelectTrigger aria-label="Reason" className="w-full text-[16px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(WITHDRAWAL_REASONS).map(([v, label]) => (
              <SelectItem key={v} value={v}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="withdraw-paid-to">{reason === "salary" ? "Paid to" : "Paid to (optional)"}</Label>
        <Input id="withdraw-paid-to" value={paidTo} onChange={(e) => setPaidTo(e.target.value)} required={reason === "salary"} className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="withdraw-note">{reason === "other" ? "Note" : "Note (optional)"}</Label>
        <Input id="withdraw-note" value={note} onChange={(e) => setNote(e.target.value)} required={reason === "other"} className="text-[16px]" />
      </div>
      <CashBankSplit total={amount} value={split} onChange={setSplit} />
      <FormError message={error} />
      <Button type="submit" disabled={loading || value <= 0} className="min-h-[44px]">
        {loading ? "Saving…" : value > 0 ? `Withdraw ${formatINR(value)}` : "Withdraw"}
      </Button>
    </form>
  );
}

function TransferForm({ onDone }: { onDone: () => void }) {
  const [source, setSource] = useState<CapitalAccount>("cash");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [note, setNote] = useState("");
  const { loading, error, run } = useWrite(onDone);
  const value = parseINR(amount);
  const target: CapitalAccount = source === "cash" ? "bank" : "cash";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    run(() =>
      createClient().rpc("record_capital_transfer", {
        p_amount: value,
        p_date: date,
        p_from: source,
        p_note: note || null,
      }),
    );
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>From</Label>
        <Select items={ACCOUNTS} value={source} onValueChange={(v) => v && setSource(v as CapitalAccount)}>
          <SelectTrigger aria-label="From" className="w-full text-[16px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(ACCOUNTS).map(([v, label]) => (
              <SelectItem key={v} value={v}>{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-xs text-muted-foreground">Goes to {ACCOUNTS[target].toLowerCase()}.</p>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="transfer-amount">Amount</Label>
        <MoneyInput id="transfer-amount" value={amount} onChange={(e) => setAmount(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="transfer-date">Date</Label>
        <Input id="transfer-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="transfer-note">Note (optional)</Label>
        <Input id="transfer-note" value={note} onChange={(e) => setNote(e.target.value)} className="text-[16px]" />
      </div>
      <FormError message={error} />
      <Button type="submit" disabled={loading || value <= 0} className="min-h-[44px]">
        {loading ? "Saving…" : value > 0 ? `Transfer ${formatINR(value)}` : "Transfer"}
      </Button>
    </form>
  );
}

function ReverseForm({ row, onDone }: { row: CapitalLogRow; onDone: () => void }) {
  const [note, setNote] = useState("");
  const { loading, error, run } = useWrite(onDone);
  const transfer = row.direction === "transfer";
  const amount = formatINR(Math.abs(Number(transfer ? row.bank_amount : row.amount)));
  const wasIn = row.direction === "in";

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    run(() => createClient().rpc("reverse_capital_entry", { p_entry_id: row.id, p_note: note || null }));
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <p className="text-sm">
        This{" "}
        {transfer
          ? `moves ${amount} back from ${Number(row.bank_amount) > 0 ? "bank to cash" : "cash to bank"}`
          : `${wasIn ? "removes" : "adds back"} ${amount} ${wasIn ? "from" : "to"} company capital`}{" "}
        ({row.source_label}, {formatDate(row.entry_date)}). The original entry stays in the log.
      </p>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reverse-note">Note (optional)</Label>
        <Input id="reverse-note" value={note} onChange={(e) => setNote(e.target.value)} className="text-[16px]" />
      </div>
      <FormError message={error} />
      <Button type="submit" variant="destructive" disabled={loading} className="min-h-[44px]">
        {loading ? "Reversing…" : `Reverse ${amount}`}
      </Button>
    </form>
  );
}
