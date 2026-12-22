import { calculateShippingCost, getShippingDistanceKm } from "../../utils/shipping";

// Money of a delivery, in one place and without the database (rule of 22 Dec 2026):
// the customer pays the shipping to the driver at the door, the restaurant gets 100 % of the food,
// and there are no commissions for the restaurant nor tips.

export interface DeliveryRateRule {
  basePrice: number;
  pricePerKm: number;
  plusDriverBonus: number;
  costPerOrder?: number;
}

export interface PayoutOrder {
  paymentMethodString?: string | null;
  total: number;
  shippingCost: number | null;
  // Only orders placed before this rule carry a tip
  tipAmount?: number | null;
  // False or missing: placed before this rule, so an online payment already included the shipping
  shippingPaidToDriver?: boolean | null;
  deliveryLat?: number | null;
  deliveryLng?: number | null;
  restaurant?: { mapLatitude?: number | null; mapLongitude?: number | null } | null;
}

export interface SettleOrder extends PayoutOrder {
  id: number;
  providerPayAmount: number | null;
  driverEarnings: number | null;
  isPlusOrder?: boolean | null;
  customer?: { isPlus?: boolean | null } | null;
}

export interface DeliveryPayout {
  prepaid: boolean;
  foodSubtotal: number;
  providerPay: number;
  collectFromCustomer: number;
  fare: number;
  bonus: number;
  driverEarnings: number;
}

export interface Settlement {
  amount: number;
  type: "CASH_COLLECTED_DEDUCTION" | "PLUS_BONUS" | "DELIVERY_EARNINGS";
  description: string;
}

const toCents = (value: number | null | undefined) => Math.round((value || 0) * 100);
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;

// Paid by card or transfer: the food money went straight to the restaurant
export function isPrepaidOrder(order: { paymentMethodString?: string | null }) {
  return !!order.paymentMethodString && order.paymentMethodString !== "CASH";
}

// What the customer was when ordering: Plus may start or end while the food is cooking.
// Orders placed before that was saved use the customer's current status, if they paid no shipping
export function isPlusDelivery(order: { isPlusOrder?: boolean | null; shippingCost: number | null; customer?: { isPlus?: boolean | null } | null }) {
  if (order.isPlusOrder != null) return order.isPlusOrder;
  return order.customer?.isPlus === true && !((order.shippingCost || 0) > 0);
}

export function getDeliveryPayout(order: PayoutOrder, rate: DeliveryRateRule, isPlusOrder: boolean): DeliveryPayout {
  const prepaid = isPrepaidOrder(order);
  const total = toCents(order.total);
  const shipping = toCents(order.shippingCost);
  const food = Math.max(0, total - shipping);
  const onlineShipping = order.shippingPaidToDriver ? shipping : 0;
  // On Plus the customer paid no shipping: GoEats pays the fare of the real distance and a bonus
  const fare = isPlusOrder
    ? toCents(
        calculateShippingCost(
          rate,
          getShippingDistanceKm(order.restaurant?.mapLatitude, order.restaurant?.mapLongitude, order.deliveryLat, order.deliveryLng)
        )
      )
    : shipping;
  const bonus = isPlusOrder ? toCents(rate.plusDriverBonus) : 0;
  return {
    prepaid,
    foodSubtotal: food / 100,
    providerPay: prepaid ? 0 : food / 100,
    collectFromCustomer: (prepaid ? onlineShipping : total) / 100,
    fare: fare / 100,
    bonus: bonus / 100,
    driverEarnings: (fare + bonus) / 100,
  };
}

// What the driver pays to take an order. Nobody pays for one that earns him nothing
export function getTakeCost(order: Parameters<typeof isPlusDelivery>[0], rate: DeliveryRateRule, driverEarnings: number) {
  return isPlusDelivery(order) || driverEarnings <= 0 ? 0 : rate.costPerOrder ?? 0;
}

// What the driver sees: the amounts fixed when he took the order, or the current ones if nobody took it yet
export function getFinancialBreakdown(order: SettleOrder, rate: DeliveryRateRule) {
  const payout = getDeliveryPayout(order, rate, isPlusDelivery(order));
  return {
    ...payout,
    providerPay: order.providerPayAmount ?? payout.providerPay,
    driverEarnings: order.driverEarnings ?? payout.driverEarnings,
    customerTotal: order.total,
    takeCost: getTakeCost(order, rate, order.driverEarnings ?? payout.driverEarnings),
    // Names read by driver screens left open since before 22 Dec 2026. Remove them in the next release
    providerPayAmount: order.providerPayAmount ?? payout.providerPay,
    appCommissionFromProvider: 0,
    commissionPct: 0,
    driverBonus: payout.bonus,
  };
}

// What a delivered order moves in the driver's wallet: what he should end up with, minus the cash he already has.
// One rule for the delivery and for the later review
export function getSettlement(order: SettleOrder, rate: DeliveryRateRule): Settlement {
  const isPlusOrder = isPlusDelivery(order);
  const payout = getDeliveryPayout(order, rate, isPlusOrder);
  // The amounts fixed when the driver took the order are kept
  const providerPay = toCents(order.providerPayAmount ?? payout.providerPay);
  const earnings = toCents(order.driverEarnings ?? payout.driverEarnings);
  const collected = toCents(payout.collectFromCustomer);
  const tip = payout.prepaid && !order.shippingPaidToDriver ? toCents(order.tipAmount) : 0;
  const amount = earnings + providerPay + tip - collected;

  if (amount < 0) {
    return {
      amount: amount / 100,
      type: "CASH_COLLECTED_DEDUCTION",
      description: `Comisión retenida (cobró ${money(collected)}, pagó ${money(providerPay)} en el local, ganancia ${money(earnings)}) de Pedido #${order.id}`,
    };
  }
  return {
    amount: amount / 100,
    type: isPlusOrder ? "PLUS_BONUS" : "DELIVERY_EARNINGS",
    description: `${isPlusOrder ? "Tarifa y bono GoEats Plus" : "Ganancia de la entrega"} de Pedido #${order.id}`,
  };
}
