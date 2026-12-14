"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/app/alert";
import { DataTable } from "@/components/app/data-table";
import { DateField } from "@/components/app/form-field";
import { Money } from "@/components/app/money";
import { PageHeader } from "@/components/app/page-header";
import { SelectField } from "@/components/app/select-field";
import { StatCard } from "@/components/app/stat-card";
import { ToneBadge } from "@/components/app/tone-badge";
import { useDialog } from "@/components/app/use-dialog";
import { Button } from "@/components/ui/button";
import { formatDate, formatDateTime } from "@/lib/format";
import type { CapitalLogRow } from "@/lib/types";
import { DepositDrawer, ReverseDrawer, WithdrawDrawer } from "./capital-forms";
import { CAPITAL_CATEGORIES } from "./categories";

interface Filters {
  category: string;
  from: string;
  to: string;
}

function href(filters: Filters, page: number): string {
  const params = new URLSearchParams();
  if (filters.category) params.set("category", filters.category);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/capital?${query}` : "/capital";
}

export function CapitalView({
  total,
  rows,
  loadError,
  page,
  pageSize,
  filters,
}: {
  total: number | null;
  rows: CapitalLogRow[];
  loadError: string | null;
  page: number;
  pageSize: number;
  filters: Filters;
}) {
  const router = useRouter();
  // The item is a fresh key per opening, so each form starts empty.
  const deposit = useDialog<number>();
  const withdraw = useDialog<number>();
  const reverse = useDialog<CapitalLogRow>();
  const [pending, startTransition] = useTransition();

  const count = Number(rows[0]?.total_count ?? 0);
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const filtered = Boolean(filters.category || filters.from || filters.to);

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
            <Button variant="outline" className="h-11 px-4" onClick={() => withdraw.show(Date.now())}>
              Withdraw
            </Button>
            <Button className="h-11 px-4" onClick={() => deposit.show(Date.now())}>
              Deposit
            </Button>
          </>
        }
      />

      <StatCard label="Total capital" value={total === null ? "—" : <Money amount={total} />} />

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
                    <span className="mr-1 text-xs text-muted-foreground">{row.direction === "in" ? "In" : "Out"}</span>
                    <Money amount={row.amount} sign />
                  </>
                ),
              },
              {
                key: "balance",
                header: "Balance after",
                align: "right",
                cell: (row) => <Money amount={row.balance_after} />,
              },
              { key: "recorded", header: "Recorded", cell: (row) => formatDateTime(row.created_at) },
            ]}
            rowActions={(row) =>
              (row.category === "deposit" || row.category === "withdrawal") &&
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
        <Link href={row.link_path} className="block text-primary underline underline-offset-4">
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
        if (!reversed) onApply({ category: category === "all" ? "" : category, from, to });
      }}
    >
      <SelectField
        label="Category"
        className="col-span-2 sm:w-48"
        options={options}
        value={category}
        onValueChange={setCategory}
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
          onClick={() => onApply({ category: "", from: "", to: "" })}
        >
          Clear
        </Button>
      )}
    </form>
  );
}
