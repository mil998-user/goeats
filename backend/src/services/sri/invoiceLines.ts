// Amounts of an invoice, without the database. Everything is added in whole cents, so the lines
// always sum exactly what was charged (spec 22 Dec 2026, section 6)
import { getSaleTotals } from "../../modules/sales/saleMoney";

const toCents = (value: number) => Math.round(value * 100);

export interface InvoiceLine {
  unitPrice: number; // Before IVA, up to 6 decimals
  discount: number;
  base: number;
  tax: number;
}

export interface InvoiceAmounts {
  total: number;
  base: number;
  tax: number;
  discount: number;
  lines: InvoiceLine[];
}

// Shares whole cents in proportion: each part is rounded down and the cents left go to the biggest remainders
function shareCents(total: number, weights: number[]) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const exact = weights.map((weight) => (sum > 0 ? (total * weight) / sum : 0));
  const parts = exact.map(Math.floor);
  const order = exact.map((_, i) => i).sort((a, b) => exact[b] - parts[b] - (exact[a] - parts[a]));
  let left = total - parts.reduce((a, b) => a + b, 0);
  for (const i of order) {
    if (left <= 0) break;
    parts[i]++;
    left--;
  }
  return parts;
}

// Prices already include the IVA. Returns null when the dishes minus the discount are not what was charged
export function getInvoiceAmounts(input: {
  items: { price: number; quantity: number }[];
  discount: number;
  total: number;
  taxRate: number;
}): InvoiceAmounts | null {
  const gross = input.items.map((item) => toCents(item.price * item.quantity));
  const discount = toCents(input.discount);
  const total = toCents(input.total);
  if (total <= 0 || discount < 0 || gross.reduce((a, b) => a + b, 0) - discount !== total) return null;

  // The same calculation as the sale
  const totals = getSaleTotals({ orderTotal: input.total, shippingCost: 0, discount: 0, taxRate: input.taxRate });
  if (!totals) return null;
  const base = toCents(totals.subtotal0 + totals.subtotalTax);

  const discounts = shareCents(discount, gross);
  const net = gross.map((value, i) => value - discounts[i]);
  const bases = shareCents(base, net);
  const factor = 1 + Math.max(0, input.taxRate) / 100;

  const lines = bases.map((lineBase, i) => {
    const fullBase = discount > 0 ? Math.max(lineBase, Math.round(gross[i] / factor)) : lineBase;
    return {
      unitPrice: Number((fullBase / 100 / input.items[i].quantity).toFixed(6)),
      discount: (fullBase - lineBase) / 100,
      base: lineBase / 100,
      tax: (net[i] - lineBase) / 100,
    };
  });
  return {
    total: total / 100,
    base: base / 100,
    tax: (total - base) / 100,
    discount: lines.reduce((sum, line) => sum + toCents(line.discount), 0) / 100,
    lines,
  };
}
