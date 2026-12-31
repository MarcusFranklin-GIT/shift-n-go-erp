"use client";

import {
  Money,
  PageHeader,
  PrintButton,
  Section,
  StatementFigure,
  StatementSheet,
  StatementTable,
  StatusChip,
  ToneBadge,
  type DataTableColumn,
} from "@/components/app";
import { formatDate } from "@/lib/format";
import type { CarStatement, CarStatementExpense, CarStatementParty } from "@/lib/types";

/** The word goes with the sign, so a loss never depends on colour alone. */
const resultWord = (amount: number) => (amount < 0 ? "Loss" : amount > 0 ? "Profit" : "No profit or loss");

const expenseColumns: DataTableColumn<CarStatementExpense>[] = [
  { key: "date", header: "Date", mobile: "subtitle", cell: (row) => formatDate(row.date) },
  { key: "category", header: "Category", mobile: "title", cell: (row) => row.category },
  { key: "paidBy", header: "Paid by", cell: (row) => row.paid_by },
  { key: "note", header: "Note", cell: (row) => row.note ?? "—" },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    mobile: "value",
    cell: (row) => <Money amount={row.amount} />,
  },
];

const partyColumns: DataTableColumn<CarStatementParty>[] = [
  { key: "party", header: "Party", cell: (row) => row.party_name },
  {
    key: "contributed",
    header: "Towards buying price",
    align: "right",
    cell: (row) => <Money amount={row.contributed} />,
  },
  {
    key: "expenses",
    header: "Expenses paid",
    align: "right",
    cell: (row) => <Money amount={row.expenses} />,
  },
  {
    key: "invested",
    header: "Total paid",
    align: "right",
    mobile: "value",
    cell: (row) => <Money amount={row.invested} />,
  },
];

const shareColumn: DataTableColumn<CarStatementParty> = {
  key: "share",
  header: "Share of profit or loss",
  align: "right",
  cell: ({ share }) =>
    share === null ? (
      "—"
    ) : (
      <>
        {share !== 0 && resultWord(share)} <Money amount={share} sign={share !== 0} />
      </>
    ),
};

export function CarStatementView({
  statement,
  asOf,
}: {
  statement: CarStatement;
  asOf: string;
}) {
  const { sale, holding_charge: charge } = statement;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Statement for ${statement.name}`}
        backHref={`/cars/${statement.car_id}`}
        backLabel="Car"
        className="pb-0 print:hidden"
        actions={<PrintButton />}
      />

      <StatementSheet
        title="Car statement"
        subject={statement.name}
        subtitle={statement.reg_no && statement.reg_no !== statement.name && <span className="font-mono">{statement.reg_no}</span>}
        details={
          <>
            {statement.status === "Sold" ? (
              <StatusChip status={statement.status} />
            ) : (
              <ToneBadge tone="success">In stock</ToneBadge>
            )}
            <p>As of {formatDate(asOf)}</p>
          </>
        }
      >
        <div className="grid grid-cols-2 gap-3">
          <StatementFigure label="Buying price" value={<Money amount={statement.purchase_price} />} />
          <StatementFigure label="Purchased on" value={formatDate(statement.purchased_on)} />
          <StatementFigure
            label="Paid towards buying price"
            value={<Money amount={statement.contributed_total} />}
          />
          <StatementFigure
            label="Total expenses"
            value={<Money amount={statement.expenses_total} />}
          />
          <StatementFigure
            label="Total cost"
            value={<Money amount={statement.total_cost} />}
            className="col-span-2"
          />
        </div>

        {charge && (
          <Section title="Holding charge" className="print:break-inside-avoid">
            <p className="text-sm">
              <Money amount={charge.amount} /> from {charge.counterparty}, included in the buying
              price.{" "}
              {charge.received_on
                ? `Received ${formatDate(charge.received_on)} by ${charge.received_by}.`
                : "Not received yet."}
            </p>
          </Section>
        )}

        {sale && (
          <Section title="Sale">
            <div className="grid grid-cols-2 gap-3">
              <StatementFigure label="Sale price" value={<Money amount={sale.sale_price} />} />
              <StatementFigure label="Sold on" value={formatDate(sale.sold_on)} />
              <StatementFigure label="Buyer" value={sale.buyer ?? "—"} />
              <StatementFigure
                label={resultWord(sale.result)}
                value={<Money amount={sale.result} sign={sale.result !== 0} />}
              />
            </div>
          </Section>
        )}

        <Section title="Who paid what">
          <StatementTable
            label="Who paid what"
            rows={statement.parties}
            getRowKey={(row) => row.party_id}
            emptyMessage="No money in this car yet."
            columns={sale ? [...partyColumns, shareColumn] : partyColumns}
          />
        </Section>

        <Section title="Expenses">
          <StatementTable
            label="Expenses"
            rows={statement.expenses}
            getRowKey={(row) => row.id}
            emptyMessage="No expenses on this car."
            columns={expenseColumns}
          />
        </Section>
      </StatementSheet>
    </div>
  );
}
