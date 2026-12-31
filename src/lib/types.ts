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
