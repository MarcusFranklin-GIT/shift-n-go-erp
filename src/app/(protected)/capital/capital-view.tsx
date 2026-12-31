"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/app/alert";
import { TransferDrawer } from "@/components/cash-bank-transfer";
import { StatementPeriodDrawer } from "@/components/statement-period-drawer";
import { DataTable } from "@/components/app/data-table";
import { DateField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { PercentBadge } from "@/components/app/percent-badge";
import { SelectField } from "@/components/app/select-field";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useDialog } from "@/components/app/use-dialog";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/format";
import { rupeeDiff } from "@/lib/paise";
import type { CapitalAccount, CapitalLogRow, CompanyCapitalPosition } from "@/lib/types";
import { recordCapitalTransfer } from "@/server/capital/actions";
import { DepositDrawer, ReverseDrawer, WithdrawDrawer } from "./capital-forms";
import { CAPITAL_CATEGORIES } from "./categories";

interface Filters {
  category: string;
  from: string;
  to: string;
  account: string;
}

const ACCOUNTS: Record<CapitalAccount, string> = { cash: "Cash", bank: "Bank" };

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
  position,
  rows,
  loadError,
  page,
  pageSize,
  filters,
}: {
  position: CompanyCapitalPosition | null;
  rows: CapitalLogRow[];
  loadError: string | null;
  page: number;
  pageSize: number;
  filters: Filters;
}) {
  const router = useRouter();
  const netReturn = position ? rupeeDiff(position.profit, position.loss) : 0;
  // The item is a fresh key per opening, so each form starts empty.
  const deposit = useDialog<number>();
  const withdraw = useDialog<number>();
  const transfer = useDialog<number>();
  const reverse = useDialog<CapitalLogRow>();
  const statement = useDialog<number>();
  const [pending, startTransition] = useTransition();

  const count = Number(rows[0]?.total_count ?? 0);
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const filtered = Boolean(filters.category || filters.from || filters.to || filters.account);

  function go(url: string) {
    startTransition(() => router.push(url));
  }

  function done(close: () => void) {
    close();
    // A new entry is on page 1.
    if (page > 1) go(href(filters, 1));
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="Company capital"
        className="pb-0"
        actions={
          <>
            <Button variant="outline" className="h-11 px-4" onClick={() => statement.show(Date.now())}>
              Create statement
            </Button>
            <Button variant="outline" className="h-11 px-4" onClick={() => transfer.show(Date.now())}>
              Transfer
            </Button>
            <Button variant="outline" className="h-11 px-4" onClick={() => withdraw.show(Date.now())}>
              Withdraw
            </Button>
            <Button className="h-11 px-4" onClick={() => deposit.show(Date.now())}>
              Deposit
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Total capital"
          value={position ? <Money amount={position.total_capital} /> : "—"}
          className="col-span-2"
        />
        <StatCard label="In cars" value={position ? <Money amount={position.in_cars} /> : "—"} />
        <StatCard
          label="Free balance"
          tone={position && position.free_balance < 0 ? "warning" : undefined}
          value={position ? <Money amount={position.free_balance} /> : "—"}
        />
        <StatCard label="Deposited" value={position ? <Money amount={position.deposited} /> : "—"} />
        <StatCard label="Withdrawn" value={position ? <Money amount={position.withdrawn} /> : "—"} />
        <StatCard
          label="Profit"
          tone="success"
          value={position ? <Money amount={position.profit} /> : "—"}
          badge={position && <PercentBadge value={position.profit} base={position.deposited} tone="success" />}
        />
        <StatCard
          label="Loss"
          tone="danger"
          value={position ? <Money amount={position.loss} /> : "—"}
          badge={position && <PercentBadge value={position.loss} base={position.deposited} tone="danger" />}
        />
        <StatCard label="Cash" value={position ? <Money amount={position.cash} /> : "—"} />
        <StatCard label="Bank" value={position ? <Money amount={position.bank} /> : "—"} />
        {position && Number(position.deposited) > 0 && (
          <StatCard
            label="Net return"
            tone={netReturn >= 0 ? "success" : "danger"}
            value={<Money amount={netReturn} sign />}
            badge={
              <PercentBadge
                value={netReturn}
                base={position.deposited}
                tone={netReturn >= 0 ? "success" : "danger"}
              />
            }
            className="col-span-2"
          />
        )}
      </div>

      <FilterBar filters={filters} filtered={filtered} onApply={(next) => go(href(next, 1))} />

      {loadError ? (
        <div className="flex flex-col items-start gap-3">
          <Alert tone="danger" title="Could not load company capital" className="w-full">
            {loadError}
          </Alert>
          <Button variant="outline" className="h-11 px-4" onClick={() => router.refresh()}>
            Try again
          </Button>
        </div>
      ) : (
        <div aria-busy={pending}>
          <DataTable
            label="Capital log"
            rows={rows}
            getRowKey={(row) => row.id}
            emptyMessage={
              page > 1
                ? "Nothing on this page."
                : filtered
                  ? "No entries match these filters."
                  : "No entries yet. Make a deposit to record your opening cash."
            }
            emptyAction={
              page > 1 ? (
                <Button variant="outline" className="h-11 px-4" onClick={() => go(href(filters, 1))}>
                  Go to page 1
                </Button>
              ) : undefined
            }
            columns={[
              { key: "date", header: "Date", mobile: "title", cell: (row) => formatDate(row.entry_date) },
              {
                key: "category",
                header: "Category",
                mobile: "badge",
                cell: (row) => (
                  <span className="flex flex-wrap justify-end gap-1 lg:justify-start">
                    <ToneBadge>{CAPITAL_CATEGORIES[row.category]}</ToneBadge>
                    {row.is_reversed && <ToneBadge tone="warning">Reversed</ToneBadge>}
                  </span>
                ),
              },
              {
                key: "source",
                header: "Source",
                mobile: "subtitle",
                className: "min-w-48 break-words whitespace-normal",
                cell: (row) => <Source row={row} />,
              },
              {
                key: "amount",
                header: "Amount",
                align: "right",
                mobile: "value",
                cell: (row) => (
                  <>
                    <span className="mr-1 text-xs text-muted-foreground">
                      {row.direction === "transfer" ? "Moved" : row.direction === "in" ? "In" : "Out"}
                    </span>
                    {row.direction === "transfer" ? (
                      <Money amount={Math.abs(Number(row.bank_amount))} />
                    ) : (
                      <Money amount={row.amount} sign />
                    )}
                  </>
                ),
              },
              {
                key: "split",
                header: "Cash / bank",
                align: "right",
                cell: (row) => (
                  <span className="inline-flex flex-col lg:items-end">
                    <span>
                      Cash <Money amount={row.cash_amount} sign />
                    </span>
                    <span>
                      Bank <Money amount={row.bank_amount} sign />
                    </span>
                  </span>
                ),
              },
              {
                key: "balance",
                header: "Balance after",
                align: "right",
                cell: (row) => (
                  <span className="inline-flex flex-col lg:items-end">
                    <Money amount={row.balance_after} />
                    <span className="text-xs text-muted-foreground">
                      Cash <Money amount={row.cash_after} />
                    </span>
                    <span className="text-xs text-muted-foreground">
                      Bank <Money amount={row.bank_after} />
                    </span>
                  </span>
                ),
              },
              { key: "recorded", header: "Recorded", cell: (row) => formatDateTime(row.created_at) },
            ]}
            rowActions={(row) =>
              ["deposit", "withdrawal", "transfer"].includes(row.category) &&
              !row.is_reversed && (
                <Button variant="outline" className="h-11 lg:h-8" onClick={() => reverse.show(row)}>
                  Reverse
                </Button>
              )
            }
          />
        </div>
      )}

      {!loadError && rows.length > 0 && (
        <div className="flex items-center justify-between gap-2">
          <Button
            variant="outline"
            className="h-11 px-4"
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
            className="h-11 px-4"
            disabled={page >= pages || pending}
            onClick={() => go(href(filters, page + 1))}
          >
            Next
          </Button>
        </div>
      )}

      <StatementPeriodDrawer
        key={`statement-${statement.item}`}
        open={statement.open}
        onOpenChange={statement.onOpenChange}
        title="Create statement"
        submitLabel="View statement"
        pendingLabel="Opening…"
        onSubmit={(period) => router.push(`/capital/statement?period=${period.value}`)}
      />
      <DepositDrawer
        key={`deposit-${deposit.item}`}
        open={deposit.open}
        onOpenChange={deposit.onOpenChange}
        onDone={() => done(deposit.close)}
      />
      <WithdrawDrawer
        key={`withdraw-${withdraw.item}`}
        open={withdraw.open}
        onOpenChange={withdraw.onOpenChange}
        onDone={() => done(withdraw.close)}
      />
      <TransferDrawer
        key={`transfer-${transfer.item}`}
        open={transfer.open}
        onOpenChange={transfer.onOpenChange}
        onDone={() => done(transfer.close)}
        write={recordCapitalTransfer}
      />
      {reverse.item && (
        <ReverseDrawer
          key={reverse.item.id}
          row={reverse.item}
          open={reverse.open}
          onOpenChange={reverse.onOpenChange}
          onDone={() => done(reverse.close)}
        />
      )}
    </div>
  );
}

function Source({ row }: { row: CapitalLogRow }) {
  return (
    <>
      {row.link_path && row.link_path !== "/capital" ? (
        <Link href={row.link_path} className="flex min-h-11 items-center text-foreground underline decoration-primary underline-offset-4 lg:block lg:min-h-0">
          {row.source_label}
        </Link>
      ) : (
        <span className="block">{row.source_label}</span>
      )}
      {row.counterparty && <span className="block text-xs text-muted-foreground">Counterparty: {row.counterparty}</span>}
      {row.note && <span className="block text-xs text-muted-foreground">Note: {row.note}</span>}
      {row.corrects_label && (
        <span className="block text-xs text-muted-foreground">Corrects: {row.corrects_label}</span>
      )}
    </>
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
  const [rangeError, setRangeError] = useState<string>();
  const [account, setAccount] = useState(filters.account || "all");
  const options = Object.entries({ all: "All categories", ...CAPITAL_CATEGORIES }).map(([value, label]) => ({
    value,
    label,
  }));

  return (
    <form
      className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap sm:items-start"
      onSubmit={(e) => {
        e.preventDefault();
        const reversed = Boolean(from && to && from > to);
        setRangeError(reversed ? "Must be on or after From." : undefined);
        if (reversed) return;
        onApply({
          category: category === "all" ? "" : category,
          from,
          to,
          account: account === "all" ? "" : account,
        });
      }}
    >
      <SelectField
        label="Category"
        className="col-span-2 sm:w-48"
        options={options}
        value={category}
        onValueChange={setCategory}
      />
      <SelectField
        label="Account"
        className="col-span-2 sm:w-40"
        options={Object.entries({ all: "Cash and bank", ...ACCOUNTS }).map(([value, label]) => ({ value, label }))}
        value={account}
        onValueChange={setAccount}
      />
      <DateField label="From" value={from} onChange={(e) => setFrom(e.target.value)} />
      <DateField label="To" value={to} error={rangeError} onChange={(e) => setTo(e.target.value)} />
      <Button type="submit" variant="outline" className="h-11 px-4 sm:mt-[1.375rem]">
        Apply
      </Button>
      {filtered && (
        <Button
          type="button"
          variant="ghost"
          className="h-11 px-4 sm:mt-[1.375rem]"
          onClick={() => onApply({ category: "", from: "", to: "", account: "" })}
        >
          Clear
        </Button>
      )}
    </form>
  );
}
