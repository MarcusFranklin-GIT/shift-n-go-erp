"use client";

import type { StatementDetailRow } from "@/server/statements/service";
import { formatDate } from "@/lib/format";
import { ledgerLabel } from "@/lib/ledger";
import { fromPaise, toPaise } from "@/lib/paise";
import { Money, StatementFigure, StatementTable } from "@/components/app";

/** Statements approved before the per-car layout: their frozen transactions. */
export function OldLines({
  rows,
  opening,
  closing,
}: {
  rows: StatementDetailRow[];
  opening: number;
  closing: number;
}) {
  // Per-row running balance for display, in whole paise; both end totals come from the service.
  const running = rows.reduce<(StatementDetailRow & { balance: string })[]>((acc, row) => {
    const previous = toPaise(acc.at(-1)?.balance ?? opening);
    acc.push({ ...row, balance: fromPaise(previous + toPaise(row.amount)) });
    return acc;
  }, []);

  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <StatementFigure label="Opening balance" value={<Money amount={opening} />} />
        <StatementFigure label="Closing balance" value={<Money amount={closing} />} />
      </div>

      <StatementTable
        label="Transactions"
        rows={running}
        getRowKey={(row) => row.id}
        emptyMessage="No transactions in this period."
        columns={[
          { key: "date", header: "Date", cell: (row) => formatDate(row.date) },
          {
            key: "type",
            header: "Type",
            mobile: "subtitle",
            cell: (row) => ledgerLabel(row.type, row.amount),
          },
          { key: "note", header: "Car or note", cell: (row) => row.note ?? "—" },
          {
            key: "amount",
            header: "Amount",
            align: "right",
            mobile: "value",
            cell: (row) => <Money amount={row.amount} sign />,
          },
          {
            key: "balance",
            header: "Balance",
            align: "right",
            cell: (row) => <Money amount={row.balance} />,
          },
        ]}
      />
    </>
  );
}
