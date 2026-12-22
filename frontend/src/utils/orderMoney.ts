// Who receives each part of an order. The server applies the same rule in delivery/deliveryMoney.ts:
// the customer pays the shipping to the driver at the door, also when the food was paid by transfer.

export interface PaymentSplit {
  toRestaurant: number;
  toDriver: number;
}

const toCents = (value?: number | null) => Math.round((value || 0) * 100);

export function getPaymentSplit(order: {
  type: string;
  total: number;
  shippingCost?: number | null;
  paymentMethodString?: string | null;
  // Missing or false on orders placed before 22 Dec 2026: the online payment included the shipping
  shippingPaidToDriver?: boolean | null;
}): PaymentSplit {
  const total = toCents(order.total);
  if (order.type !== "DELIVERY") return { toRestaurant: total / 100, toDriver: 0 };
  // In cash, the driver collects everything at the door
  if ((order.paymentMethodString || "CASH") === "CASH") return { toRestaurant: 0, toDriver: total / 100 };
  const shipping = order.shippingPaidToDriver ? toCents(order.shippingCost) : 0;
  return { toRestaurant: (total - shipping) / 100, toDriver: shipping / 100 };
}

// What the restaurant really received and has to give back
export function getRefundAmount(order: Parameters<typeof getPaymentSplit>[0]) {
  return (order.paymentMethodString || "CASH") === "CASH" ? order.total : getPaymentSplit(order).toRestaurant;
}

// The part of the server's breakdown the driver needs to see
export interface DriverMoney {
  prepaid: boolean;
  providerPay: number;
  collectFromCustomer: number;
  driverEarnings: number;
  // Missing if the server is older than the web
  takeCost?: number;
}

export function getDriverMoneyText(money: DriverMoney) {
  if (!money.prepaid) return "Paga la comida al retirar. El cliente te paga el total al recibir.";
  if (money.collectFromCustomer > 0) return "La comida ya está pagada. Cobra solo el envío al cliente.";
  return `Ya está pagado. No cobres nada al cliente; GoEats te suma $${money.driverEarnings.toFixed(2)} a tu saldo.`;
}

export function getShippingToDriverText(split: PaymentSplit) {
  return split.toDriver > 0 ? `Paga $${split.toDriver.toFixed(2)} de envío en efectivo al motorizado cuando recibas tu pedido.` : "";
}
