// Money of a sale, without the database. Amounts are added in whole cents

const toCents = (value: number | null | undefined) => Math.round((value || 0) * 100);

export interface SaleTotals {
  total: number;
  subtotal0: number;
  subtotalTax: number;
  taxValue: number;
}

export interface PaymentParts {
  cash: number;
  card: number;
  transfer: number;
}

// The sale is only the food: the shipping belongs to the driver. Menu prices already include the IVA.
// Returns null when the discount is bigger than the food
export function getSaleTotals(input: { orderTotal: number; shippingCost: number | null; discount: number; taxRate: number }): SaleTotals | null {
  const food = Math.max(0, toCents(input.orderTotal) - toCents(input.shippingCost));
  const total = food - toCents(input.discount);
  if (total < 0) return null;
  if (input.taxRate <= 0) return { total: total / 100, subtotal0: total / 100, subtotalTax: 0, taxValue: 0 };
  const base = Math.round(total / (1 + input.taxRate / 100));
  return { total: total / 100, subtotal0: 0, subtotalTax: base / 100, taxValue: (total - base) / 100 };
}

// How the total was paid, or null when the parts don't add up. One cent of rounding goes to the biggest part
export function splitPayment(parts: Partial<PaymentParts>, total: number): PaymentParts | null {
  const cents = { cash: toCents(parts.cash), card: toCents(parts.card), transfer: toCents(parts.transfer) };
  if (Object.values(cents).some((value) => value < 0)) return null;
  const difference = toCents(total) - (cents.cash + cents.card + cents.transfer);
  if (Math.abs(difference) > 1) return null;
  const biggest = (Object.keys(cents) as (keyof PaymentParts)[]).reduce((a, b) => (cents[b] > cents[a] ? b : a));
  cents[biggest] += difference;
  return { cash: cents.cash / 100, card: cents.card / 100, transfer: cents.transfer / 100 };
}

// SRI code of the main part: "01" without the financial system (cash), "20" with it
export function getSriPaymentMethod(parts: PaymentParts) {
  return parts.cash >= parts.card + parts.transfer ? "01" : "20";
}
