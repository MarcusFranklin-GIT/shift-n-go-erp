import {
  Money,
  PageHeader,
  PrintButton,
  Section,
  StatementFigure,
  StatementSheet,
  StatementTable,
  type DataTableColumn,
} from "@/components/app";
import { formatDate } from "@/lib/format";
import type {
  CommissionKind,
  CompanyStatement,
  CompanyStatementCapitalEntry,
  CompanyStatementCarBought,
  CompanyStatementCarExpense,
  CompanyStatementCarSold,
  CompanyStatementCommission,
  CompanyStatementMoney,
  CompanyStatementOfficeExpense,
  CompanyStatementParkSell,
  CompanyStatementStockCar,
} from "@/lib/types";
import { CAPITAL_CATEGORIES } from "../categories";

const COMMISSION_KINDS: Record<CommissionKind, string> = {
  car_deal_buyer: "Car deal (buyer)",
  car_deal_seller: "Car deal (seller)",
  loan: "Loan",
};

const REASONS: Record<NonNullable<CompanyStatementCapitalEntry["reason"]>, string> = {
  owner_funds: "Owner funds",
  bank_loan: "Bank loan",
  salary: "Salary",
  other: "Other",
};

const NONE = "None in this period.";

/** A signed result: a loss says so in words, not only in colour. */
function Result({ amount }: { amount: number }) {
  if (amount >= 0) return <Money amount={amount} />;
  return (
    <span className="text-destructive">
      Loss <Money amount={-amount} />
    </span>
  );
}

function Totals({ items }: { items: [string, React.ReactNode][] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map(([label, value]) => (
        <StatementFigure key={label} label={label} value={value} />
      ))}
    </div>
  );
}

function Block<T>({
  title,
  note,
  rows,
  getRowKey,
  columns,
  totals,
  emptyMessage = NONE,
}: {
  title: string;
  note?: string;
  rows: T[];
  getRowKey: (row: T) => string;
  columns: DataTableColumn<T>[];
  totals: [string, React.ReactNode][];
  emptyMessage?: string;
}) {
  return (
    <Section title={title} className={rows.length === 0 ? "print:break-inside-avoid" : undefined}>
      {note && <p className="text-sm text-muted-foreground print:break-after-avoid">{note}</p>}
      <StatementTable
        label={title}
        rows={rows}
        getRowKey={getRowKey}
        emptyMessage={emptyMessage}
        columns={columns}
      />
      {rows.length > 0 && <Totals items={totals} />}
    </Section>
  );
}

const money = <T,>(
  key: string,
  header: string,
  amount: (row: T) => number,
  mobile: DataTableColumn<T>["mobile"] = "meta",
): DataTableColumn<T> => ({
  key,
  header,
  mobile,
  align: "right",
  cell: (row) => <Money amount={amount(row)} />,
});

const result = <T,>(
  key: string,
  header: string,
  amount: (row: T) => number,
  mobile: DataTableColumn<T>["mobile"] = "meta",
): DataTableColumn<T> => ({
  key,
  header,
  mobile,
  align: "right",
  // The word sits above the amount, so seven columns fit on A4.
  cell: (row) =>
    amount(row) < 0 ? (
      <span className="inline-flex flex-col items-end text-destructive">
        <span className="text-xs">Loss</span>
        <Money amount={Math.abs(amount(row))} />
      </span>
    ) : (
      <Money amount={amount(row)} />
    ),
});

const car = <T extends { name: string; reg_no: string | null }>(): DataTableColumn<T> => ({
  key: "car",
  header: "Car",
  mobile: "title",
  className: "whitespace-normal",
  cell: (row) => (
    <>
      <span className="block">{row.name}</span>
      {row.reg_no && row.reg_no !== row.name && <span className="block font-mono text-xs text-muted-foreground">{row.reg_no}</span>}
    </>
  ),
});

export function CompanyStatementView({
  label,
  statement,
}: {
  label: string;
  statement: CompanyStatement;
}) {
  const {
    profit,
    cars_bought,
    cars_sold,
    car_expenses,
    commissions,
    park_sell,
    office_expenses,
    money: moved,
    stock,
  } = statement;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`Statement for ${label}`}
        backHref="/capital"
        backLabel="Company capital"
        className="pb-0 print:hidden"
        actions={<PrintButton />}
      />

      <StatementSheet
        title="Business statement"
        subject={label}
        details={
          <p>
            {formatDate(statement.period_from)} – {formatDate(statement.period_to)}
          </p>
        }
      >
        <Section title="Profit summary">
          <StatementFigure
            label={profit.total < 0 ? "Loss for the period" : "Profit for the period"}
            tone={profit.total < 0 ? "danger" : "success"}
            value={<Money amount={Math.abs(profit.total)} />}
          />
          <Totals
            items={[
              ["Company share from cars sold", <Result key="v" amount={profit.car_shares} />],
              ["Commissions", <Money key="v" amount={profit.commissions} />],
              ["Park & Sell income", <Result key="v" amount={profit.park_sell} />],
              ["Office expenses (subtracted)", <Money key="v" amount={profit.office_expenses} />],
            ]}
          />
        </Section>

        <Block
          title="Cars bought"
          rows={cars_bought.rows}
          getRowKey={(row) => row.car_id}
          columns={[
            car(),
            { key: "date", header: "Bought on", mobile: "subtitle", cell: (row) => formatDate(row.purchased_on) },
            money("company", "Company paid", (row: CompanyStatementCarBought) => row.company),
            money("investors", "Investors paid", (row: CompanyStatementCarBought) => row.investors),
            money("price", "Buying price", (row: CompanyStatementCarBought) => row.price, "value"),
          ]}
          totals={[
            ["Buying price", <Money key="v" amount={cars_bought.price} />],
            ["Company paid", <Money key="v" amount={cars_bought.company} />],
            ["Investors paid", <Money key="v" amount={cars_bought.investors} />],
          ]}
        />

        <Block
          title="Cars sold"
          rows={cars_sold.rows}
          getRowKey={(row) => row.car_id}
          columns={[
            car(),
            { key: "date", header: "Sold on", mobile: "subtitle", cell: (row) => formatDate(row.sold_on) },
            money("cost", "Total cost", (row: CompanyStatementCarSold) => row.cost),
            money("sale", "Sold price", (row: CompanyStatementCarSold) => row.sale_price),
            result("result", "Profit or loss", (row: CompanyStatementCarSold) => row.result, "value"),
            result("company", "Company share", (row: CompanyStatementCarSold) => row.company_share),
            result("investors", "Investor share", (row: CompanyStatementCarSold) => row.investor_share),
          ]}
          totals={[
            ["Total cost", <Money key="v" amount={cars_sold.cost} />],
            ["Sold price", <Money key="v" amount={cars_sold.sale_price} />],
            ["Profit or loss", <Result key="v" amount={cars_sold.result} />],
            ["Company share", <Result key="v" amount={cars_sold.company_share} />],
            ["Investor share", <Result key="v" amount={cars_sold.investor_share} />],
          ]}
        />

        <Block
          title="Car expenses"
          note="Already in each car's cost, so not subtracted again."
          rows={car_expenses.rows}
          getRowKey={(row) => row.id}
          columns={[
            car(),
            { key: "date", header: "Date", mobile: "subtitle", cell: (row) => formatDate(row.date) },
            {
              key: "category",
              header: "Expense",
              className: "whitespace-normal",
              cell: (row) => (row.note ? `${row.category} (${row.note})` : row.category),
            },
            { key: "payer", header: "Paid by", cell: (row) => row.paid_by },
            money("amount", "Amount", (row: CompanyStatementCarExpense) => row.amount, "value"),
          ]}
          totals={[["Total car expenses", <Money key="v" amount={car_expenses.total} />]]}
        />

        <Block
          title="Commissions"
          rows={commissions.rows}
          getRowKey={(row) => row.id}
          columns={[
            { key: "kind", header: "Type", cell: (row) => COMMISSION_KINDS[row.kind] },
            { key: "date", header: "Received on", mobile: "subtitle", cell: (row) => formatDate(row.received_on) },
            {
              key: "details",
              header: "Details",
              className: "whitespace-normal",
              cell: (row) => [row.description, row.reg_no].filter(Boolean).join(" · ") || "—",
            },
            money("amount", "Amount", (row: CompanyStatementCommission) => row.amount, "value"),
          ]}
          totals={[["Total commissions", <Money key="v" amount={commissions.total} />]]}
        />

        <Block
          title="Park & Sell"
          rows={park_sell.rows}
          getRowKey={(row) => row.id}
          columns={[
            { key: "owner", header: "Owner", cell: (row) => row.owner_name },
            { key: "date", header: "Sold on", mobile: "subtitle", cell: (row) => formatDate(row.sold_on) },
            money("price", "Sold price", (row: CompanyStatementParkSell) => row.final_price),
            money("paid", "Paid to owner", (row: CompanyStatementParkSell) => row.owner_paid),
            result("income", "Income", (row: CompanyStatementParkSell) => row.income, "value"),
          ]}
          totals={[
            ["Sold price", <Money key="v" amount={park_sell.final_price} />],
            ["Paid to owners", <Money key="v" amount={park_sell.owner_paid} />],
            ["Income", <Result key="v" amount={park_sell.income} />],
          ]}
        />

        <Block
          title="Office expenses"
          rows={office_expenses.rows}
          getRowKey={(row) => row.id}
          columns={[
            { key: "name", header: "Expense", className: "whitespace-normal", cell: (row) => row.name },
            { key: "date", header: "Paid on", mobile: "subtitle", cell: (row) => formatDate(row.paid_on) },
            money("amount", "Amount", (row: CompanyStatementOfficeExpense) => row.amount, "value"),
          ]}
          totals={[["Total office expenses", <Money key="v" amount={office_expenses.total} />]]}
        />

        <Block
          title="Money in and out"
          rows={moved.rows}
          getRowKey={(row) => row.category}
          columns={[
            { key: "category", header: "Category", cell: (row) => CAPITAL_CATEGORIES[row.category] },
            money("in", "Money in", (row: CompanyStatementMoney) => row.money_in),
            money("out", "Money out", (row: CompanyStatementMoney) => row.money_out),
          ]}
          totals={[
            ["Money in", <Money key="v" amount={moved.money_in} />],
            ["Money out", <Money key="v" amount={moved.money_out} />],
          ]}
        />

        <Section title="Deposits and withdrawals">
          <StatementTable
            label="Deposits and withdrawals"
            rows={moved.entries}
            getRowKey={(row) => row.id}
            emptyMessage={NONE}
            columns={[
              { key: "type", header: "Type", cell: (row) => CAPITAL_CATEGORIES[row.category] },
              { key: "date", header: "Date", mobile: "subtitle", cell: (row) => formatDate(row.entry_date) },
              { key: "reason", header: "Reason", cell: (row) => (row.reason ? REASONS[row.reason] : "—") },
              {
                key: "name",
                header: "From or to",
                className: "whitespace-normal",
                cell: (row) => row.name ?? "—",
              },
              // A negative row is the reversal of an earlier one.
              {
                key: "amount",
                header: "Amount",
                align: "right",
                mobile: "value",
                cell: (row) => (
                  <>
                    {row.amount < 0 && <span className="mr-1 text-xs text-muted-foreground">Reversed</span>}
                    <Money amount={row.amount} />
                  </>
                ),
              },
            ]}
          />
        </Section>

        <Block
          title="Cars in stock"
          note={`Unsold on ${formatDate(statement.period_to)}.`}
          emptyMessage="None at the end of this period."
          rows={stock.rows}
          getRowKey={(row) => row.car_id}
          columns={[
            car(),
            { key: "date", header: "Bought on", mobile: "subtitle", cell: (row) => formatDate(row.purchased_on) },
            money("price", "Buying price", (row: CompanyStatementStockCar) => row.price),
            money("cost", "Total cost", (row: CompanyStatementStockCar) => row.cost, "value"),
          ]}
          totals={[
            ["Buying price", <Money key="v" amount={stock.price} />],
            ["Total cost", <Money key="v" amount={stock.cost} />],
          ]}
        />
      </StatementSheet>
    </div>
  );
}
