export const LEDGER_TYPE_LABELS: Record<string, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  profit_share: "Profit share",
  loss_share: "Loss share",
  loss_absorbed: "Loss absorbed",
  capital_in: "Capital in",
  capital_return: "Capital return",
  payout: "Payout",
  reinvest: "Reinvest",
  transfer: "Transfer",
  holding_charge_return: "Holding charge returned",
};

/**
 * A sale edit reverses the old share with an opposite-signed row; name it as such.
 * A transfer has amount 0, so its direction comes from `cash`, the cash it moved.
 */
export function ledgerLabel(
  type: string,
  amount: number | string,
  cash?: number | string | null,
): string {
  if (type === "transfer" && cash != null) {
    return Number(cash) < 0 ? "Transfer: cash to bank" : "Transfer: bank to cash";
  }
  const label = LEDGER_TYPE_LABELS[type] ?? type;
  const n = Number(amount);
  if (type === "holding_charge_return" && n < 0) return "Holding charge return reversed";
  const reversed =
    (type === "profit_share" && n < 0) ||
    ((type === "loss_share" || type === "loss_absorbed") && n > 0);
  return reversed ? `Adjustment (${label.toLowerCase()} reversed)` : label;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Readable text for a ledger ref or statement line description; hides ids and defaults. */
export function ledgerNote(ref: string | null | undefined): string | null {
  if (!ref || ref === "deposit" || ref === "withdrawal" || ref === "transfer") return null;
  if (UUID.test(ref)) return null;
  if (ref === "initial_deposit") return "Initial investment";
  if (ref === "manual_payout") return "Payout";
  return ref;
}
