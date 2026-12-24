/** Park & Sell sale form: sold price = owner's money + our share, previewed in whole paise. */
import { toRupeeString } from "./format";
import { AMOUNT_ERROR, fromPaise, rupeesToText, toPaise } from "./paise";

const ABOVE_SOLD = "The owner's money cannot be more than the sold price.";
const SHARE_ABOVE_SOLD = "Our share cannot be more than the sold price.";
const ZERO_OWNER = "The owner's money must be above zero.";

export type SaleSide = "owner" | "share";

export type SaleBalance = {
  owner: string;
  share: string;
  error?: string;
  values: { final_price: string; owner_paid: string; our_share: string } | null;
};

/**
 * The side typed last is held as typed; the other is always sold price - held side,
 * so changing the sold price moves the other side.
 */
export function balanceSale(sold: string, held: SaleSide | null, typed: string): SaleBalance {
  const sides = (other: string) =>
    held === "share" ? { owner: other, share: typed } : { owner: typed, share: other };
  const blocked = (other: string, error?: string): SaleBalance => ({
    ...sides(other),
    error,
    values: null,
  });

  if (held === null || typed.trim() === "") return { owner: "", share: "", values: null };

  const typedValue = toRupeeString(typed);
  if (typedValue === null) return blocked("", AMOUNT_ERROR);

  const soldValue = toRupeeString(sold);
  if (soldValue === null || toPaise(soldValue) === 0) {
    return blocked("", sold.trim() === "" ? undefined : AMOUNT_ERROR);
  }

  const otherPaise = toPaise(soldValue) - toPaise(typedValue);
  if (otherPaise < 0) return blocked("", held === "share" ? SHARE_ABOVE_SOLD : ABOVE_SOLD);

  const other = fromPaise(otherPaise);
  const heldText = rupeesToText(typedValue);
  const owner_paid = held === "owner" ? heldText : other;
  if (toPaise(owner_paid) === 0) return blocked(other, ZERO_OWNER);

  return {
    ...sides(other),
    values: {
      final_price: rupeesToText(soldValue),
      owner_paid,
      our_share: held === "share" ? heldText : other,
    },
  };
}
