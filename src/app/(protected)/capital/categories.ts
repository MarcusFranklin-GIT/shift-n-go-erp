import type { CapitalCategory } from "@/lib/types";

export const CAPITAL_CATEGORIES: Record<CapitalCategory, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  car_purchase: "Car purchase",
  car_expense: "Car expense",
  car_sale_return: "Car sale return",
  commission: "Commission",
  park_sell: "Park & sell",
  receivable: "Receivable",
  payable: "Payable",
  office_expense: "Office expense",
  transfer: "Transfer",
  reversal: "Reversal",
};
