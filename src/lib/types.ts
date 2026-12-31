export type CommissionKind = "car_deal_buyer" | "car_deal_seller" | "loan";

export interface Commission {
  id: string;
  kind: CommissionKind;
  car_id: string | null;
  description: string | null;
  amount: number;
  cash_amount: number | null;
  bank_amount: number | null;
  received_on: string;
  created_at: string;
  deleted_at: string | null;
}

export interface OfficeExpenseTemplate {
  id: string;
  name: string;
  amount: number;
  day_of_month: number;
  active: boolean;
  created_at: string;
  deleted_at: string | null;
}

export interface OfficeExpense {
  id: string;
  template_id: string | null;
  /** The purpose of the expense. */
  name: string;
  paid_to: string | null;
  description: string | null;
  amount: number;
  due_on: string;
  paid: boolean;
  paid_on: string | null;
  cash_amount: number | null;
  bank_amount: number | null;
  created_at: string;
  deleted_at: string | null;
}

export type PsCarStatus = "Available" | "Reserved" | "Sold" | "Unavailable";

export interface PsCar {
  id: string;
  owner_name: string;
  owner_phone: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  reg_no: string | null;
  status: PsCarStatus;
  final_price: number | null;
  owner_paid: number | null;
  sold_on: string | null;
  created_at: string;
  deleted_at: string | null;
}

export type PartyKind = "company" | "investor";

export interface Party {
  id: string;
  kind: PartyKind;
  name: string;
  phone: string | null;
  notes: string | null;
  created_at: string;
  deleted_at: string | null;
}

export type CarKind = "company_owned" | "investor_funded";
export type CarStatus = "Available" | "Reserved" | "Sold";

export interface Car {
  id: string;
  kind: CarKind;
  reg_no: string | null;
  make: string | null;
  model: string | null;
  year: number | null;
  purchase_price: number;
  status: CarStatus;
  purchased_on: string;
  created_at: string;
  deleted_at: string | null;
}

export interface CarContribution {
  id: string;
  car_id: string;
  party_id: string;
  amount: number;
  cash_amount: number | null;
  bank_amount: number | null;
  date: string;
  created_at: string;
  deleted_at: string | null;
}

export interface CarExpense {
  id: string;
  car_id: string;
  paid_by_party_id: string;
  category: string;
  amount: number;
  cash_amount: number | null;
  bank_amount: number | null;
  date: string;
  note: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface CapitalSummaryRow {
  party_id: string;
  party_name: string;
  party_kind: string;
  contributions: number;
  expenses: number;
  total_capital: number;
}

export interface CarSale {
  id: string;
  car_id: string;
  sale_price: number;
  sold_on: string;
  buyer: string | null;
  return_cash: number | null;
  return_bank: number | null;
  /** Every investor with money in the car; signed, negative = paid. */
  investor_returns: { party_id: string; cash: number; bank: number }[];
  version: number;
  entry_date: string | null;
  created_at: string;
  deleted_at: string | null;
}

export type LedgerEntryType =
  | "capital_in"
  | "capital_return"
  | "profit_share"
  | "loss_share"
  | "loss_absorbed"
  | "payout"
  | "reinvest"
  | "confidential"
  | "deposit"
  | "withdrawal"
  | "transfer"
  | "holding_charge_return";

export interface LedgerEntry {
  id: string;
  party_id: string;
  car_id: string | null;
  type: LedgerEntryType;
  amount: number;
  /** Deposits, withdrawals, transfers and returned holding charges only; signed. */
  cash_amount: number | null;
  bank_amount: number | null;
  date: string;
  ref: string | null;
  created_at: string;
  deleted_at: string | null;
}

export interface CarSaleShare {
  id: string;
  sale_id: string;
  party_id: string;
  amount: number;
  version: number;
  created_at: string;
}

export interface SalePreview {
  cost: number;
  result: number;
  parties: SalePreviewParty[];
  errors: string[];
  warnings: string[];
  company_return: number;
  /** Signed, negative = the investor pays. */
  investor_returns: { party_id: string; party_name: string; amount: number }[];
}

export interface SalePreviewParty {
  party_id: string;
  party_name: string;
  party_kind: string;
  capital_in_car: number;
  share: number;
  new_total_capital: number | null;
  new_free_balance: number | null;
}

export interface ConfidentialProfit {
  id: string;
  car_id: string | null;
  amount: number;
  date: string;
  note: string | null;
  account: CapitalAccount;
  created_at: string;
  deleted_at: string | null;
}

export interface Statement {
  id: string;
  party_id: string;
  period_from: string;
  period_to: string;
  status: "draft" | "approved";
  file_path: string | null;
  approved_at: string | null;
  opening_total_capital: number | null;
  closing_total_capital: number | null;
  created_at: string;
  deleted_at: string | null;
}

export interface StatementLine {
  id: string;
  statement_id: string;
  date: string;
  type: string;
  car_id: string | null;
  description: string | null;
  amount: number;
  created_at: string;
}

export interface InvestorReport {
  party_name: string;
  period_from: string;
  period_to: string;
  opening_total_capital: number;
  deposited: number;
  withdrawn: number;
  profit: number;
  loss: number;
  closing_total_capital: number;
  in_cars: number;
  free_balance: number;
  car_results: { reg_no: string; make: string; model: string; type: string; amount: number }[];
}

export interface InvestorBalance {
  party_id: string;
  party_name: string;
  balance: number;
}

export interface InvestorPosition {
  party_id: string;
  party_name: string;
  deposited: number;
  withdrawn: number;
  profit: number;
  loss: number;
  /** Refunded holding charges: capital, never profit. */
  holding_charge_returned: number;
  total_capital: number;
  in_cars: number;
  free_balance: number;
  net_value: number;
  /** Cash + bank = free balance. */
  cash: number;
  bank: number;
}

/** Totals over all live investors. */
export interface InvestorTotals {
  deposited: number;
  profit: number;
  loss: number;
  net_return: number;
}

export interface InvestorFreeBalance {
  party_id: string;
  party_name: string;
  free_balance: number;
  cash: number;
  bank: number;
}

export interface DashboardSummary {
  cars_available: number;
  cars_reserved: number;
  cars_sold: number;
  money_in_stock: number;
  sold_this_month: number;
  ps_available: number;
  ps_sold: number;
  ps_income: number;
  commissions_total: number;
  expenses_unpaid: number;
  expenses_paid: number;
  receivables: number;
  payables: number;
  due_expenses: { id: string; name: string; amount: number; due_on: string }[];
}

export interface CompanyItemsSummary {
  commissions_total: number;
  ps_income: number;
  receivables_open: number;
  payables_open: number;
  expenses_unpaid: number;
  expenses_paid: number;
}

export type RPDirection = "receivable" | "payable";

export interface ReceivablePayable {
  id: string;
  direction: RPDirection;
  counterparty: string;
  description: string | null;
  amount: number;
  due_on: string | null;
  settled: boolean;
  settled_on: string | null;
  cash_amount: number | null;
  bank_amount: number | null;
  /** Set on a car's holding charge. */
  car_id: string | null;
  created_at: string;
  deleted_at: string | null;
}

/** A refundable charge inside a car's purchase price. */
export interface HoldingCharge {
  id: string;
  car_id: string;
  reg_no: string | null;
  amount: number;
  counterparty: string;
  sold_on: string | null;
  /** Null while pending. */
  received_on: string | null;
  /** Name of the company or the investor; null while pending. */
  received_by: string | null;
  /** The company's name, as a choice of receiver. */
  company: string;
  /** Investors with money in the car; empty unless it can be received now. */
  receivers: { party_id: string; party_name: string }[];
}

export type CapitalCategory =
  | "deposit"
  | "withdrawal"
  | "car_purchase"
  | "car_expense"
  | "car_sale_return"
  | "commission"
  | "park_sell"
  | "receivable"
  | "payable"
  | "office_expense"
  | "transfer"
  | "reversal";

export type CapitalAccount = "cash" | "bank";

export interface CompanyCapitalAccounts {
  cash: number;
  bank: number;
  total: number;
}

export interface CompanyCapitalPosition {
  deposited: number;
  withdrawn: number;
  profit: number;
  loss: number;
  total_capital: number;
  in_cars: number;
  free_balance: number;
  net_value: number;
  cash: number;
  bank: number;
}

export interface CapitalLogRow {
  id: string;
  seq: number;
  entry_date: string;
  created_at: string;
  direction: "in" | "out" | "transfer";
  category: CapitalCategory;
  reason: "owner_funds" | "bank_loan" | "salary" | "other" | null;
  amount: number;
  source_label: string;
  counterparty: string | null;
  link_path: string | null;
  note: string | null;
  corrects_entry_id: string | null;
  corrects_label: string | null;
  is_reversed: boolean;
  balance_after: number;
  cash_amount: number;
  bank_amount: number;
  cash_after: number;
  bank_after: number;
  total_count: number;
}

/** A car as a statement names it. */
export interface StatementCarRef {
  car_id: string;
  /** Make, model and year in one line. */
  name: string;
  reg_no: string | null;
}

/** `adjusted` = sold before the period, with a share changed inside it. */
export type InvestorStatementCarState = "sold" | "adjusted" | "in_stock";

export interface InvestorStatementCar extends StatementCarRef {
  state: InvestorStatementCarState;
  /** Null unless sold in or before the period (an in-stock car may be sold after it). */
  sold_on: string | null;
  /** The investor's money in the car, expenses included; null on an `adjusted` line. */
  invested: number | null;
  /**
   * Signed, negative = loss. Null: on a `sold` line the share was counted in an earlier period;
   * on an `in_stock` line there is no profit yet.
   */
  profit: number | null;
}

export interface InvestorStatementReport {
  cars: InvestorStatementCar[];
  /** Sum of the lines' `invested`. */
  invested: number;
  /** Invested plus profit of the `sold` lines, plus the adjustments. */
  returns: number;
  /** Signed net of every share dated in the period. */
  profit: number;
  opening: number;
  /** Money added. */
  deposited: number;
  /** Positive. */
  withdrawn: number;
  /** Returned capital, never profit; show only when not 0. */
  holding_returned: number;
  /** Also the total capital at period end. */
  closing: number;
  /** Money in cars still in stock at period end. */
  in_cars: number;
  /** `closing` - `in_cars`. */
  free_balance: number;
}

export interface CarStatementParty {
  party_id: string;
  party_name: string;
  party_kind: PartyKind;
  /** Towards the buying price. */
  contributed: number;
  /** Car expenses this party paid. */
  expenses: number;
  /** `contributed` + `expenses`. */
  invested: number;
  /** Signed share of the profit or loss; null while unsold. */
  share: number | null;
}

export interface CarStatementExpense {
  id: string;
  date: string;
  category: string;
  note: string | null;
  paid_by_party_id: string;
  paid_by: string;
  amount: number;
}

/** One car over its whole life. */
export interface CarStatement extends StatementCarRef {
  status: CarStatus;
  purchased_on: string;
  purchase_price: number;
  /** Already inside `purchase_price`; `received_on` is null while pending. */
  holding_charge: Pick<
    HoldingCharge,
    "amount" | "counterparty" | "received_on" | "received_by"
  > | null;
  /** Everyone with money in the car or a share of its result. */
  parties: CarStatementParty[];
  /** Sum of `parties[].contributed`. */
  contributed_total: number;
  expenses: CarStatementExpense[];
  expenses_total: number;
  /** Sum of `parties[].invested`. */
  total_cost: number;
  /** Null while unsold. `result` is signed, negative = loss. */
  sale: { sale_price: number; sold_on: string; buyer: string | null; result: number } | null;
}

export interface CompanyStatementCarBought extends StatementCarRef {
  purchased_on: string;
  price: number;
  /** Contributions to the price. */
  company: number;
  investors: number;
}

export interface CompanyStatementCarSold extends StatementCarRef {
  sold_on: string;
  cost: number;
  sale_price: number;
  /** Signed, negative = loss; so are the two shares. */
  result: number;
  company_share: number;
  investor_share: number;
}

export interface CompanyStatementCarExpense extends StatementCarRef {
  id: string;
  date: string;
  category: string;
  note: string | null;
  paid_by: string;
  amount: number;
}

export interface CompanyStatementCommission {
  id: string;
  received_on: string;
  kind: CommissionKind;
  description: string | null;
  /** Of the linked car, if any. */
  reg_no: string | null;
  amount: number;
}

export interface CompanyStatementParkSell {
  id: string;
  sold_on: string;
  owner_name: string;
  final_price: number;
  owner_paid: number;
  /** `final_price` - `owner_paid`. */
  income: number;
}

export interface CompanyStatementOfficeExpense {
  id: string;
  paid_on: string;
  name: string;
  amount: number;
}

/** Transfers are left out; a reversal counts under the category it corrects. */
export type CompanyStatementCategory = Exclude<CapitalCategory, "transfer" | "reversal">;

/** Net of one category: one of the two is 0. */
export interface CompanyStatementMoney {
  category: CompanyStatementCategory;
  money_in: number;
  money_out: number;
}

export interface CompanyStatementCapitalEntry {
  id: string;
  entry_date: string;
  category: "deposit" | "withdrawal";
  reason: CapitalLogRow["reason"];
  /** The counterparty; notes are never printed. */
  name: string | null;
  /** Negative on a reversal, so the rows add up to the category's net. */
  amount: number;
}

export interface CompanyStatementStockCar extends StatementCarRef {
  purchased_on: string;
  price: number;
  /** All money in the car dated on or before the period end. */
  cost: number;
}

/**
 * The owner's month or year. Every total is the sum of its printed rows. It has no balance
 * (capital, free, cash, bank, opening, closing or net money) on purpose: one beside these
 * rows would give away confidential profit.
 */
export interface CompanyStatement {
  period_from: string;
  period_to: string;
  cars_bought: {
    rows: CompanyStatementCarBought[];
    price: number;
    company: number;
    investors: number;
  };
  cars_sold: {
    rows: CompanyStatementCarSold[];
    cost: number;
    sale_price: number;
    result: number;
    company_share: number;
    investor_share: number;
  };
  /** Already inside each car's cost. */
  car_expenses: { rows: CompanyStatementCarExpense[]; total: number };
  commissions: { rows: CompanyStatementCommission[]; total: number };
  park_sell: {
    rows: CompanyStatementParkSell[];
    final_price: number;
    owner_paid: number;
    income: number;
  };
  office_expenses: { rows: CompanyStatementOfficeExpense[]; total: number };
  /** `total` = car_shares + commissions + park_sell - office_expenses; signed. */
  profit: {
    car_shares: number;
    commissions: number;
    park_sell: number;
    /** Positive; subtracted. */
    office_expenses: number;
    total: number;
  };
  money: {
    rows: CompanyStatementMoney[];
    money_in: number;
    money_out: number;
    /** The deposits and withdrawals, itemised. */
    entries: CompanyStatementCapitalEntry[];
  };
  /** Cars unsold on the period's last day. */
  stock: { rows: CompanyStatementStockCar[]; price: number; cost: number };
}
