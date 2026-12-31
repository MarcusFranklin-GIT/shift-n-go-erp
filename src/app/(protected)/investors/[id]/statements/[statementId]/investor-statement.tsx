"use client";

import type { InvestorStatementCar, InvestorStatementReport } from "@/lib/types";
import type { StatementPageData } from "@/server/statements/service";
import { formatDate } from "@/lib/format";
import { periodTitle } from "@/lib/statement-period";
import { cn } from "@/lib/utils";
import {
  Alert,
  Money,
  PageHeader,
  PrintButton,
  Section,
  StatementFigure,
  StatementSheet,
  StatementTable,
} from "@/components/app";
import { ApproveButton } from "../approve-button";
import { StatementStatus } from "../status-badge";
import { OldLines } from "./old-lines";

/** The word says profit or loss; the colour only repeats it. */
function ProfitOrLoss({ amount }: { amount: number }) {
  if (amount === 0) return <Money amount={0} />;
  const loss = amount < 0;
  return (
    <span
      className={cn(
        "inline-flex flex-col items-end font-semibold",
        loss ? "text-destructive" : "text-success",
      )}
    >
      <span className="text-xs">{loss ? "Loss" : "Profit"}</span>
      <Money amount={Math.abs(amount)} />
    </span>
  );
}

function carState(car: InvestorStatementCar): string {
  if (car.state === "in_stock") return "In stock";
  if (car.state === "adjusted") return "Changed after sale";
  return car.sold_on ? `Sold ${formatDate(car.sold_on)}` : "Sold";
}

function Report({ report }: { report: InvestorStatementReport }) {
  const lost = report.profit < 0;
  const inStock = report.cars.some((car) => car.state === "in_stock");

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatementFigure
          label="Amount invested"
          value={<Money amount={report.invested} />}
          sub={inStock ? "In the cars below, including cars still in stock" : "In the cars below"}
        />
        <StatementFigure
          label="Total returns"
          value={<Money amount={report.returns} />}
          sub="Money back from cars sold, with any later changes"
        />
        <StatementFigure
          label={lost ? "Total loss" : "Total profit"}
          tone={lost ? "danger" : report.profit > 0 ? "success" : undefined}
          value={<Money amount={Math.abs(report.profit)} />}
          sub="For this period"
        />
      </div>

      <Section title="Your cars">
        <StatementTable
          label="Your cars"
          rows={report.cars}
          getRowKey={(car) => car.car_id}
          emptyMessage="No cars in this period."
          columns={[
            {
              key: "car",
              header: "Car",
              cell: (car) => (
                <span className="inline-flex flex-col whitespace-normal">
                  <span className="font-medium">{car.name}</span>
                  {car.reg_no && car.reg_no !== car.name && (
                    <span className="font-mono text-xs text-muted-foreground">{car.reg_no}</span>
                  )}
                </span>
              ),
            },
            { key: "state", header: "Status", mobile: "subtitle", cell: carState },
            {
              key: "invested",
              header: "Invested",
              align: "right",
              cell: (car) => (car.invested === null ? "—" : <Money amount={car.invested} />),
            },
            {
              key: "profit",
              header: "Profit or loss",
              align: "right",
              mobile: "value",
              cell: (car) =>
                car.profit !== null ? (
                  <ProfitOrLoss amount={car.profit} />
                ) : (
                  <span className="text-muted-foreground">
                    {car.state === "in_stock" ? "In stock" : "Counted earlier"}
                  </span>
                ),
            },
          ]}
        />
      </Section>

      <Section title="Your money in this period">
        <StatementTable
          label="Your money in this period"
          rows={[
            { label: "Opening balance", amount: report.opening },
            { label: "Money added", amount: report.deposited },
            { label: "Money withdrawn", amount: report.withdrawn === 0 ? 0 : -report.withdrawn },
            { label: lost ? "Loss" : "Profit", amount: report.profit },
            ...(report.holding_returned !== 0
              ? [{ label: "Holding charges returned", amount: report.holding_returned }]
              : []),
            { label: "Closing balance", amount: report.closing },
          ]}
          getRowKey={(row) => row.label}
          emptyMessage="No money recorded."
          columns={[
            { key: "label", header: "Item", cell: (row) => row.label },
            {
              key: "amount",
              header: "Amount",
              align: "right",
              mobile: "value",
              cell: (row) => <Money amount={row.amount} />,
            },
          ]}
        />
      </Section>

      <Section title="At the end of this period">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatementFigure
            label="Total capital"
            value={<Money amount={report.closing} />}
            className="col-span-2 sm:col-span-1"
          />
          <StatementFigure label="In cars" value={<Money amount={report.in_cars} />} />
          <StatementFigure label="Free balance" value={<Money amount={report.free_balance} />} />
        </div>
      </Section>
    </>
  );
}

export function InvestorStatement({
  statement,
  party,
  rows,
  opening,
  closing,
  report,
}: StatementPageData) {
  const draft = statement.status === "draft";
  // An old statement may cover any dates; then the title is the dates, shown once.
  const title = periodTitle(statement.period_from, statement.period_to);
  const dates = `${formatDate(statement.period_from)} – ${formatDate(statement.period_to)}`;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Statement for ${party.name}`}
        backHref={`/investors/${party.id}`}
        backLabel={party.name}
        className="pb-0 print:hidden"
        actions={
          <>
            {draft && (
              <ApproveButton
                statementId={statement.id}
                investor={party.name}
                from={statement.period_from}
                to={statement.period_to}
                closing={closing}
              />
            )}
            <PrintButton />
          </>
        }
      />

      <StatementSheet
        title={draft ? "Investor statement (draft)" : "Investor statement"}
        subject={party.name}
        subtitle={party.phone}
        details={
          <>
            <StatementStatus status={statement.status} />
            {title !== dates && <p className="font-medium">{title}</p>}
            <p>{dates}</p>
            {statement.approved_at && (
              <p className="text-xs text-muted-foreground">
                Approved {formatDate(statement.approved_at)}
              </p>
            )}
          </>
        }
      >
        {draft && (
          <Alert tone="warning" title="Draft, not approved">
            These figures can still change.
          </Alert>
        )}
        {report ? (
          <Report report={report} />
        ) : (
          <OldLines rows={rows} opening={opening} closing={closing} />
        )}
      </StatementSheet>
    </div>
  );
}
